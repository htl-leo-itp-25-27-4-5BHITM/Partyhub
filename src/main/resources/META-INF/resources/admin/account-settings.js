// "Settings" tab of the admin area: sessions, authenticator devices and password of the signed-in admin account.
// Keycloak owns all of it; names and browser data are inserted as text only.
(function () {
  const SETTINGS = "/admin/admin.html?tab=settings";
  const ACTION_KEY = "partyhub_admin_account_action";
  const $ = (id) => document.getElementById(id);
  const t = (key, options) => window.partyhubI18n.t(key, options);
  let request = 0;

  /** helpers: el, button, formatDateTime, setStatus, failureText, requestError from admin.js */
  window.createAdminAccountSettings = function ({ el, button, formatDateTime, setStatus, failureText, requestError }) {
    async function call(method, path) {
      const response = await window.authService.apiCall(`/api/admin/account/${path}`, { method, authRequired: true });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw requestError(response.status, data);
      return data;
    }

    function failure(error) {
      return error?.body?.code ? window.partyhubI18n.errorText(error.body) : failureText(error);
    }

    async function load(message) {
      const current = ++request;
      setStatus(t("admin.account.loading"));
      try {
        const data = await call("GET", "security");
        if (current !== request) return;
        render(data);
        setStatus(message ?? null);
      } catch (error) {
        if (current === request) setStatus(failure(error));
      }
    }

    async function change(path, message) {
      try {
        await call("DELETE", path);
        await load(message);
      } catch (error) {
        if (error?.body?.code === "reauth_required") {
          if (window.confirm(t("admin.account.confirmReauth"))) await toKeycloak("reauth", { prompt: "login", maxAge: 0 });
          return;
        }
        await load(failure(error));
      }
    }

    /** Remembers what was started, since Keycloak only reports success, cancelled or error. */
    async function toKeycloak(action, options) {
      sessionStorage.setItem(ACTION_KEY, action);
      await window.authService.login({ ...options, redirectTo: SETTINGS });
    }

    function render(data) {
      $("accountName").textContent = t("admin.account.signedInAs", { username: data.username });
      const others = data.sessions.filter((s) => !s.current).length;
      $("accountSessions").replaceChildren(...data.sessions.map(sessionItem));
      $("accountSessionActions").replaceChildren(...(others ? [button(t("admin.account.signOutOthers"), false, async () => {
        if (window.confirm(t("admin.account.confirmSignOutOthers"))) await change("sessions", t("admin.account.othersSignedOut"));
      })] : []));
      const only = data.authenticators.length === 1;
      $("accountAuthenticators").replaceChildren(...(data.authenticators.length
        ? data.authenticators.map((a) => authenticatorItem(a, only))
        : [el("li", "admin-report-item", t("admin.account.noAuthenticator"))]));
    }

    function sessionItem(s) {
      const item = el("li", "admin-report-item admin-account-item");
      const text = el("div");
      const name = [s.device, s.os !== s.device ? s.os : null, s.browser?.replace("/", " ")].filter(Boolean).join(" · ");
      text.append(el("strong", null, name || t("admin.account.unknownDevice")));
      if (s.current) text.append(" ", el("span", "admin-chip", t("admin.account.thisDevice")));
      text.append(el("p", "admin-meta", t("admin.account.sessionMeta", {
        ip: s.ipAddress ?? "–", started: formatDateTime(s.startedAt), active: formatDateTime(s.lastAccessAt) })));
      item.append(text);
      if (!s.current) {
        const signOut = button(t("admin.account.signOut"), false, async () => {
          if (window.confirm(t("admin.account.confirmSignOut", { device: name || t("admin.account.unknownDevice") }))) {
            await change(`sessions/${encodeURIComponent(s.id)}`, t("admin.account.signedOut"));
          }
        });
        signOut.setAttribute("aria-label", t("admin.account.signOutDevice", { device: name || t("admin.account.unknownDevice") }));
        item.append(signOut);
      }
      return item;
    }

    function authenticatorItem(a, only) {
      const item = el("li", "admin-report-item admin-account-item");
      const name = a.name || t("admin.account.unnamed");
      const text = el("div");
      text.append(el("strong", null, name), el("p", "admin-meta", t("admin.account.addedOn", { date: formatDateTime(a.createdAt) })));
      item.append(text);
      if (only) {
        text.append(el("p", "admin-meta", t("admin.account.lastDevice")));
        return item;
      }
      const remove = button(t("admin.account.remove"), false, async () => {
        if (window.confirm(t("admin.account.confirmRemove", { device: name }))) {
          await change(`authenticators/${encodeURIComponent(a.id)}`, t("admin.account.removed"));
        }
      });
      remove.setAttribute("aria-label", t("admin.account.removeDevice", { device: name }));
      item.append(remove);
      return item;
    }

    $("addAuthenticator").addEventListener("click", () => toKeycloak("add", { kcAction: "CONFIGURE_TOTP", prompt: "login", maxAge: 0 }));
    $("changeAdminPassword").addEventListener("click", () => toKeycloak("password", { kcAction: "UPDATE_PASSWORD" }));

    /** The result of a Keycloak round trip, once; null when the page was opened normally. */
    function takeResult() {
      const action = sessionStorage.getItem(ACTION_KEY);
      sessionStorage.removeItem(ACTION_KEY);
      const status = new URLSearchParams(window.location.search).get("kc_action_status");
      if (status) window.history.replaceState(null, "", SETTINGS);
      if (action === "reauth") return t("admin.account.result.reauth");
      if (!["add", "password"].includes(action) || !["success", "cancelled", "error"].includes(status)) return null;
      return t(`admin.account.result.${status === "success" ? action : status}`);
    }

    return { load, takeResult };
  };
})();
