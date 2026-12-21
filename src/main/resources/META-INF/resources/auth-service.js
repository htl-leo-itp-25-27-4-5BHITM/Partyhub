(function () {
  // Default issuer should prefer the same origin as the frontend when
  // running in production. Using a localhost literal causes the browser to
  // attempt token requests against localhost when /api/config/public fails
  // (which results in CORS/network errors in the cloud). Build a sensible
  // default from window.location.origin so deployments that serve the
  // frontend and Keycloak under the same host work out of the box.
  const DEFAULT_ISSUER = `${window.location.origin}/keycloak/realms/partyhub`;
  const ADMIN_ROLE = "admin";
  const ADMIN_AREA = "/admin/";
  const ADMIN_HOME = "/admin/admin.html";
  const SUSPENDED_PAGE = "/suspended/suspended.html";
  let suspensionDetected = false;

  const config = {
    realm: "partyhub",
    clientId: "frontend",
    issuer: DEFAULT_ISSUER,
    redirectUri: `${window.location.origin}/auth/callback.html`,
    postLogoutRedirectUri: `${window.location.origin}/index.html`,
  };

  function buildEndpoints() {
    config.authorizationEndpoint = `${config.issuer}/protocol/openid-connect/auth`;
    config.tokenEndpoint = `${config.issuer}/protocol/openid-connect/token`;
    config.logoutEndpoint = `${config.issuer}/protocol/openid-connect/logout`;
  }

  async function fetchKeycloakConfig() {
    try {
      const response = await fetch("/api/config/public");
      if (response.ok) {
        const data = await response.json();
        if (data.keycloakIssuer) {
          config.issuer = data.keycloakIssuer;
        }
      }
    } catch (err) {
      // Keep DEFAULT_ISSUER but surface the error to aid debugging.
      // This used to be silently ignored which caused the frontend to
      // fall back to a hardcoded localhost URL in cloud deployments.
      // eslint-disable-next-line no-console
      console.warn("Could not fetch /api/config/public, using default issuer:", err);
    }
    buildEndpoints();
  }

  buildEndpoints();

  const TOKEN_SESSION_KEY = "partyhub_keycloak_session";
  const LOGIN_TRANSACTION_KEY = "partyhub_oidc_transaction";
  const CURRENT_USER_KEY = "partyhub_current_user";

  let tokenSession = readJson(TOKEN_SESSION_KEY);
  let currentUser = readJson(CURRENT_USER_KEY);
  let initPromise = null;
  let refreshPromise = null;
  let sessionRevision = 0;
  let authNavigationStarted = false;

  function readJson(key) {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      console.warn(`Could not read ${key}`, error);
      return null;
    }
  }

  function writeJson(key, value) {
    sessionStorage.setItem(key, JSON.stringify(value));
  }

  function removeLegacyLocalAuth() {
    try {
      localStorage.removeItem("partyhub_user_id");
      localStorage.removeItem("partyhub_user_info");
      localStorage.removeItem("loggedInUserId");
    } catch (error) {
      console.warn("Could not clear legacy auth storage", error);
    }
  }

  function clearAuthState() {
    sessionRevision++;
    tokenSession = null;
    currentUser = null;
    initPromise = null;
    sessionStorage.removeItem(TOKEN_SESSION_KEY);
    sessionStorage.removeItem(LOGIN_TRANSACTION_KEY);
    sessionStorage.removeItem(CURRENT_USER_KEY);
    sessionStorage.removeItem("loggedInUserId");
    sessionStorage.removeItem("partyhub:onboarding:active");
    removeLegacyLocalAuth();
  }

  function base64UrlEncode(bytes) {
    const binary = String.fromCharCode(...new Uint8Array(bytes));
    return btoa(binary)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  }

  function randomBase64Url(byteLength = 32) {
    const bytes = new Uint8Array(byteLength);
    crypto.getRandomValues(bytes);
    return base64UrlEncode(bytes);
  }

  async function sha256Base64Url(value) {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return base64UrlEncode(digest);
  }

  function decodeJwtPayload(token) {
    if (!token || !token.includes(".")) {
      return null;
    }

    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload.padEnd(payload.length + ((4 - payload.length % 4) % 4), "=");
    try {
      return JSON.parse(atob(padded));
    } catch (error) {
      console.warn("Could not decode JWT payload", error);
      return null;
    }
  }

  function storeTokenResponse(tokenResponse) {
    const now = Math.floor(Date.now() / 1000);
    const nextSession = {
      accessToken: tokenResponse.access_token,
      refreshToken: tokenResponse.refresh_token || null,
      idToken: tokenResponse.id_token || null,
      tokenType: tokenResponse.token_type || "Bearer",
      expiresAt: now + Number(tokenResponse.expires_in || 0),
      refreshExpiresAt: tokenResponse.refresh_expires_in
        ? now + Number(tokenResponse.refresh_expires_in)
        : null,
    };

    tokenSession = nextSession;
    writeJson(TOKEN_SESSION_KEY, nextSession);
    removeLegacyLocalAuth();
  }

  function safeReturnPath(value) {
    if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(value)) return "/index.html";
    try {
      const target = new URL(value, window.location.origin);
      return target.origin === window.location.origin ? `${target.pathname}${target.search}${target.hash}` : "/index.html";
    } catch { return "/index.html"; }
  }

  function getIntendedPath() {
    return `${window.location.pathname}${window.location.search}${window.location.hash}`;
  }

  /**
   * Keycloak code of the active app language (registry `keycloak`, e.g. `no` for `nb`) for
   * `ui_locales`, so the login pages start in the app language. Null when unknown.
   */
  function uiLocale() {
    const registry = window.PARTYHUB_LOCALE_REGISTRY;
    const code = window.partyhubI18n?.language?.() || window.partyhubI18nBoot?.locale;
    const entry = registry?.languages?.find((l) => l.code === code && l.status === "complete");
    return entry ? entry.keycloak || entry.code : null;
  }

  function readGuestLocale() {
    try {
      const value = JSON.parse(localStorage.getItem("partyhub_locale_guest") || "null");
      return typeof value?.locale === "string" ? value.locale : null;
    } catch {
      return null;
    }
  }

  /**
   * Post-login reconciliation (locale-sync spec): the backend keeps the account language, or adopts
   * the Keycloak or guest choice when the account has none. The result becomes this account's
   * language cache, so the page after the redirect starts in it. Failures keep detection.
   */
  async function syncLanguage() {
    if (currentUser?.id == null) return;
    try {
      const response = await apiCall("/api/me/settings/language-region/sync", {
        method: "POST",
        body: JSON.stringify({ guestLocale: readGuestLocale() }),
      });
      if (!response.ok) return;
      const settings = await response.json();
      const prefs = {};
      for (const key of ["formatRegion", "dateFormat", "timeFormat", "numberRegion", "weekStart"]) {
        if (typeof settings?.[key] === "string") prefs[key] = settings[key];
      }
      const locale = typeof settings?.locale === "string" ? settings.locale : null;
      localStorage.setItem("partyhub_locale_cache", JSON.stringify({ userId: currentUser.id, locale, prefs }));
    } catch {
      // The next page load reads the account setting again.
    }
  }

  async function login(options = {}) {
    if (authNavigationStarted) return;
    authNavigationStarted = true;
    await fetchKeycloakConfig();
    const codeVerifier = randomBase64Url(64);
    const codeChallenge = await sha256Base64Url(codeVerifier);
    const state = randomBase64Url(32);
    const nonce = randomBase64Url(32);
    const redirectTo = safeReturnPath(options.redirectTo || getIntendedPath());

    writeJson(LOGIN_TRANSACTION_KEY, {
      state,
      nonce,
      codeVerifier,
      redirectTo,
      createdAt: Date.now(),
      expiredRetry: Boolean(options.expiredRetry),
      prompt: options.prompt,
      maxAge: options.maxAge,
      reauthenticateGoogle: options.reauthenticateGoogle === true,
    });

    const kcAction = options.kcAction || "";

    try {
      const authUrl = new URL(config.authorizationEndpoint);
      authUrl.searchParams.set("client_id", config.clientId);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("scope", "openid profile email");
      authUrl.searchParams.set("redirect_uri", config.redirectUri);
      authUrl.searchParams.set("state", state);
      authUrl.searchParams.set("nonce", nonce);
      authUrl.searchParams.set("code_challenge", codeChallenge);
      authUrl.searchParams.set("code_challenge_method", "S256");

      if (kcAction) {
        authUrl.searchParams.set("kc_action", kcAction);
      }
      // prompt=login + max_age=0 make Keycloak ask for the password again (fresh auth_time),
      // which the e-mail change requires.
      if (options.reauthenticateGoogle === true) authUrl.searchParams.set("kc_idp_hint", "google");
      if (options.prompt) {
        authUrl.searchParams.set("prompt", options.prompt);
      }
      if (options.maxAge !== undefined) {
        authUrl.searchParams.set("max_age", String(options.maxAge));
      }
      if (uiLocale()) {
        authUrl.searchParams.set("ui_locales", uiLocale());
      }

      window.location.replace(authUrl.toString());
    } catch (err) {
      const params = new URLSearchParams({
        client_id: config.clientId,
        response_type: "code",
        scope: "openid profile email",
        redirect_uri: config.redirectUri,
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
      });
      if (kcAction) {
        params.set("kc_action", kcAction);
      }
      if (options.reauthenticateGoogle === true) params.set("kc_idp_hint", "google");
      if (options.prompt) {
        params.set("prompt", options.prompt);
      }
      if (options.maxAge !== undefined) {
        params.set("max_age", String(options.maxAge));
      }
      if (uiLocale()) {
        params.set("ui_locales", uiLocale());
      }
      window.location.replace(`${config.authorizationEndpoint}?${params.toString()}`);
    }
  }

  async function register(options = {}) {
    if (authNavigationStarted) return;
    authNavigationStarted = true;
    await fetchKeycloakConfig();
    const codeVerifier = randomBase64Url(64);
    const codeChallenge = await sha256Base64Url(codeVerifier);
    const state = randomBase64Url(32);
    const nonce = randomBase64Url(32);
    const redirectTo = safeReturnPath(options.redirectTo || getIntendedPath());

    writeJson(LOGIN_TRANSACTION_KEY, {
      state,
      nonce,
      codeVerifier,
      redirectTo,
      createdAt: Date.now(),
    });

    sessionStorage.setItem("partyhub_post_registration", "true");

    const registrationRedirect = config.redirectUri;
    const registrationEndpoint = `${config.issuer}/protocol/openid-connect/registrations`;

    try {
      const url = new URL(registrationEndpoint);
      url.searchParams.set("client_id", config.clientId);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", "openid profile email");
      url.searchParams.set("redirect_uri", registrationRedirect);
      url.searchParams.set("state", state);
      url.searchParams.set("nonce", nonce);
      url.searchParams.set("code_challenge", codeChallenge);
      url.searchParams.set("code_challenge_method", "S256");
      if (uiLocale()) {
        url.searchParams.set("ui_locales", uiLocale());
      }
      window.location.replace(url.toString());
    } catch (err) {
      const params = new URLSearchParams({
        client_id: config.clientId,
        response_type: "code",
        scope: "openid profile email",
        redirect_uri: registrationRedirect,
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
      });
      if (uiLocale()) {
        params.set("ui_locales", uiLocale());
      }
      window.location.replace(`${registrationEndpoint}?${params.toString()}`);
    }
  }

  async function handleCallback() {
    // Ensure we have up-to-date Keycloak issuer configuration before
    // attempting the token exchange. Without this, the code may use the
    // DEFAULT_ISSUER (localhost) which causes the token POST to go to the
    // wrong origin when the app is hosted elsewhere.
    await fetchKeycloakConfig();

    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    if (error === "temporarily_unavailable" && params.get("error_description") === "authentication_expired") {
      // Another tab finished signing in first, which expires this tab's
      // Keycloak login session. The SSO session exists now, so a fresh
      // authorization request completes without asking for credentials.
      const expiredTransaction = readJson(LOGIN_TRANSACTION_KEY);
      if (!expiredTransaction?.expiredRetry) {
        // Preserve the fresh authentication request across a Keycloak session retry.
        await login({
          redirectTo: expiredTransaction?.redirectTo || "/index.html",
          expiredRetry: true,
          prompt: expiredTransaction?.prompt,
          maxAge: expiredTransaction?.maxAge,
          reauthenticateGoogle: expiredTransaction?.reauthenticateGoogle
        });
        return;
      }
    }
    if (error) {
      clearAuthState();
      throw new Error(params.get("error_description") || error);
    }

    const code = params.get("code");
    const state = params.get("state");
    const transaction = readJson(LOGIN_TRANSACTION_KEY);

    if (!code || !state) {
      clearAuthState();
      throw new Error("Invalid Keycloak login callback: missing code or state");
    }

    if (!transaction || transaction.state !== state || Date.now() - transaction.createdAt > 600000) {
      // OIDC transaction not found — likely the email verification link
      // opened in a different tab/window where sessionStorage is separate.
      // Keycloak already processed the action (email verified), so redirect
      // to login for a fresh flow instead of showing "Sign-in failed".
      clearAuthState();

      window.location.replace("/register_login/login/login.html");
      return;
    }

    const body = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: config.clientId,
      code,
      redirect_uri: config.redirectUri,
      code_verifier: transaction.codeVerifier,
    });

    const response = await fetch(config.tokenEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    if (!response.ok) {
      clearAuthState();
      throw new Error(`Token exchange failed: ${response.status}`);
    }

    const tokenResponse = await response.json();
    const idClaims = decodeJwtPayload(tokenResponse.id_token);
    if (!idClaims?.nonce || idClaims.nonce !== transaction.nonce) {
      clearAuthState();
      throw new Error("Invalid Keycloak login callback nonce");
    }

    storeTokenResponse(tokenResponse);
    sessionStorage.removeItem(LOGIN_TRANSACTION_KEY);
    if (isAdmin()) {
      // Admin accounts are not party users: they go straight to the admin area.
      const target = safeReturnPath(transaction.redirectTo);
      window.location.replace(target.startsWith(ADMIN_AREA) ? withActionStatus(target, params.get("kc_action_status")) : ADMIN_HOME);
      return;
    }
    await loadCurrentUser({ redirect: false });
    if (suspensionDetected) {
      window.location.replace(SUSPENDED_PAGE);
      return;
    }
    await syncLanguage();
    // A pending Google profile must still be able to finish the deletion review.
    const target = safeReturnPath(transaction.redirectTo);
    if (needsProfileConfirmation() && target !== "/settings/delete-account.html?confirm=1") {
      window.location.replace("/settings/confirm-name.html");
      return;
    }
    window.location.replace(withActionStatus(target, params.get("kc_action_status")));
  }

  /** Hands Keycloak's application-initiated action result (success/cancelled/error) to the target page. */
  function withActionStatus(target, status) {
    if (!status) return target;
    const url = new URL(target, window.location.origin);
    url.searchParams.set("kc_action_status", status);
    return `${url.pathname}${url.search}${url.hash}`;
  }

  function hasUsableAccessToken(minValiditySeconds = 0) {
    return Boolean(
      tokenSession?.accessToken &&
      tokenSession.expiresAt &&
      tokenSession.expiresAt - Math.floor(Date.now() / 1000) > minValiditySeconds
    );
  }

  async function updateToken(minValiditySeconds = 30) {
    if (hasUsableAccessToken(minValiditySeconds)) return true;
    if (!refreshPromise) {
      refreshPromise = refreshToken().catch(error => {
        console.warn("Token refresh failed", error);
        clearAuthState();
        return false;
      }).finally(() => { refreshPromise = null; });
    }
    return refreshPromise;
  }

  async function refreshToken() {
    const revision = sessionRevision;
    if (!tokenSession?.refreshToken) {
      clearAuthState();
      return false;
    }

    const body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: config.clientId,
      refresh_token: tokenSession.refreshToken,
    });

    const response = await fetch(config.tokenEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    if (!response.ok) {
      clearAuthState();
      return false;
    }

    const renewedSession = await response.json();
    if (revision !== sessionRevision) return false;
    storeTokenResponse(renewedSession);
    return true;
  }

  async function init(options = {}) {
    if (!initPromise) {
      initPromise = (async () => {
        await fetchKeycloakConfig();
        removeLegacyLocalAuth();
        tokenSession = readJson(TOKEN_SESSION_KEY);
        currentUser = readJson(CURRENT_USER_KEY);

        if (tokenSession && !(await updateToken(10))) {
          return false;
        }

        if (tokenSession && !currentUser) {
          await loadCurrentUser({ redirect: false });
        }

        return isLoggedIn();
      })();
    }

    try { await initPromise; } finally { initPromise = null; }
    if (isLoggedIn() && isAdmin() && !window.location.pathname.startsWith(ADMIN_AREA)
        && !window.location.pathname.startsWith("/auth/")) {
      // The party app is not for admin accounts; the backend refuses them there anyway.
      window.location.replace(ADMIN_HOME);
      return false;
    }
    if (isLoggedIn() && needsProfileConfirmation() && !window.location.pathname.startsWith("/settings/")) {
      window.location.replace("/settings/confirm-name.html");
      return false;
    }
    if (options.requireLogin && !isLoggedIn()) {
      await login({ redirectTo: options.redirectTo });
      return false;
    }

    return isLoggedIn();
  }

  function isLoggedIn() {
    return hasUsableAccessToken(0);
  }

  function getAccessToken() {
    return tokenSession?.accessToken || null;
  }

  /**
   * Realm roles of the signed-in account, read from the access token. Only used to choose what to show:
   * the backend checks the role on every admin request.
   */
  function hasRealmRole(role) {
    const roles = decodeJwtPayload(getAccessToken())?.realm_access?.roles;
    return Array.isArray(roles) && roles.includes(role);
  }

  function isAdmin() {
    return isLoggedIn() && hasRealmRole(ADMIN_ROLE);
  }

  function getUserInfo() {
    return currentUser;
  }

  function getCurrentUserId() {
    return currentUser?.id ?? null;
  }

  function needsProfileConfirmation() {
    return currentUser?.profileConfirmationPending && !sessionStorage.getItem(`partyhub-name-deferred-${currentUser.id}`);
  }

  async function loadCurrentUser({ redirect = true } = {}) {
    if (!tokenSession?.accessToken || isAdmin()) {
      // Admins have no PartyHub profile; asking for one would be refused and end the session.
      currentUser = null;
      sessionStorage.removeItem(CURRENT_USER_KEY);
      return null;
    }

    const response = await apiCall("/api/users/me", { authRequired: true });
    if (!response.ok) {
      // A suspended account keeps its session for the suspension page; any other refusal signs out.
      if ((response.status === 401 || response.status === 403) && !suspensionDetected) {
        clearAuthState();
      }
      return null;
    }

    currentUser = await response.json();
    if (redirect && needsProfileConfirmation() && !window.location.pathname.startsWith("/settings/")) {
      window.location.replace("/settings/confirm-name.html");
    }
    writeJson(CURRENT_USER_KEY, currentUser);
    sessionStorage.setItem("loggedInUserId", String(currentUser.id));
    return currentUser;
  }

  async function getCurrentUser() {
    if (currentUser) {
      return currentUser;
    }
    return loadCurrentUser();
  }

  async function apiCall(url, options = {}) {
    const { authRequired = true, headers: optionHeaders, ...fetchOptions } = options;
    const headers = { ...(optionHeaders || {}) };

    if (!(fetchOptions.body instanceof FormData) && !headers["Content-Type"] && !headers["content-type"]) {
      headers["Content-Type"] = "application/json";
    }

    if (tokenSession?.accessToken) {
      const refreshed = await updateToken(30);
      if (refreshed && tokenSession?.accessToken) {
        headers.Authorization = `Bearer ${tokenSession.accessToken}`;
      }
    } else if (authRequired) {
      await login({ redirectTo: getIntendedPath() });
      return new Response(null, { status: 401 });
    }

    if (authRequired && !headers.Authorization) {
      await login({ redirectTo: getIntendedPath() });
      return new Response(null, { status: 401 });
    }

    const response = await fetch(url, {
      ...fetchOptions,
      headers,
    });
    if (response.status === 403 && (await isSuspensionResponse(response))) {
      // A suspended account can only see the suspension page; the session stays so it can show the details.
      suspensionDetected = true;
      if (window.location.pathname !== SUSPENDED_PAGE) window.location.replace(SUSPENDED_PAGE);
    }
    return response;
  }

  async function isSuspensionResponse(response) {
    try {
      const body = await response.clone().json();
      return body?.error === "ACCOUNT_SUSPENDED";
    } catch (error) {
      return false;
    }
  }

  function logout() {
    const idToken = tokenSession?.idToken;
    clearAuthState();

    // Use URL API to avoid duplicated parameters if logoutEndpoint already
    // contains query parameters.
    try {
      const logoutUrl = new URL(config.logoutEndpoint);
      logoutUrl.searchParams.set("client_id", config.clientId);
      logoutUrl.searchParams.set("post_logout_redirect_uri", config.postLogoutRedirectUri);
      if (idToken) {
        logoutUrl.searchParams.set("id_token_hint", idToken);
      }
      window.location.replace(logoutUrl.toString());
    } catch (err) {
      const params = new URLSearchParams({
        client_id: config.clientId,
        post_logout_redirect_uri: config.postLogoutRedirectUri,
      });
      if (idToken) {
        params.set("id_token_hint", idToken);
      }
      window.location.replace(`${config.logoutEndpoint}?${params.toString()}`);
    }
  }

  function storeUser(_userId, userInfo) {
    currentUser = userInfo || null;
    if (currentUser) {
      writeJson(CURRENT_USER_KEY, currentUser);
      sessionStorage.setItem("loggedInUserId", String(currentUser.id));
    }
  }

  window.authService = {
    config,
    init,
    login,
    register,
    handleCallback,
    logout,
    isLoggedIn,
    getAccessToken,
    hasRealmRole,
    isAdmin,
    getUserInfo,
    getCurrentUser,
    getCurrentUserId,
    updateToken,
    apiCall,
    storeUser,
    clearAuth: clearAuthState,
  };

  // A page restored from the back/forward cache may have started a login
  // before it was left; allow it to start a new one.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) authNavigationStarted = false;
  });

  init({ requireLogin: false }).catch((error) => {
    console.error("Auth initialization failed", error);
  });
})();
