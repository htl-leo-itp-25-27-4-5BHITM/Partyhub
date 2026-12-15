/*
 * PartyHub i18n runtime (design D3). Loaded with `defer` after /vendor/i18next/i18next.min.js.
 * Takes the language and catalog requests started by boot.generated.js, initializes i18next,
 * translates the DOM and reveals the page.
 *
 *   await partyhubI18n.ready();
 *   el.textContent = partyhubI18n.t("party.card.guestCount", { count: 3 });
 *
 * HTML binding: data-i18n="key" sets textContent; data-i18n-attr="aria-label:key;placeholder:key"
 * sets whitelisted attributes; data-i18n-options='{"count":3}' supplies interpolation values.
 * Scripts bind text that stays on the page with partyhubI18n.bind(el, key, options), so it
 * follows language switches without re-rendering.
 * Translations are only ever written as text: t() is for textContent, .value and setAttribute,
 * never for innerHTML.
 */
(function () {
  "use strict";
  const boot = window.partyhubI18nBoot;
  const registry = window.PARTYHUB_LOCALE_REGISTRY;
  const i18next = window.i18next;
  const root = document.documentElement;
  const FALLBACK = registry.defaultLocale || "en";
  const TEXT_ATTRIBUTES = new Set(["aria-label", "aria-description", "title", "alt", "placeholder", "content",
    "data-label", "data-empty-label"]);
  const isDev = ["localhost", "127.0.0.1"].includes(window.location?.hostname);
  const listeners = new Set();

  let current = boot.locale;
  let state = { dir: boot.dir, formatRegion: boot.formatRegion, prefs: boot.prefs || {} };

  function warn(...args) {
    if (isDev) console.warn("[i18n]", ...args);
  }

  function entryFor(code) {
    return registry.languages.find((l) => l.code === code && l.status === "complete") || null;
  }

  function addCatalogs(code, catalogs) {
    for (const [namespace, data] of Object.entries(catalogs || {})) {
      i18next.addResourceBundle(code, namespace, data, true, true);
    }
  }

  // i18next option names that are not interpolation values.
  const RESERVED_OPTIONS = new Set(["context", "defaultValue", "lng", "lngs", "ns", "fallbackLng", "keySeparator", "nsSeparator", "postProcess", "joinArrays", "replace"]);

  /** Wraps string values in FSI…PDI so a name or number in another script keeps its own direction inside the sentence. */
  function isolateValues(options) {
    if (!options) return options;
    const result = { ...options };
    for (const [name, value] of Object.entries(options)) {
      if (typeof value === "string" && value && !RESERVED_OPTIONS.has(name)) result[name] = `\u2068${value}\u2069`;
    }
    return result;
  }

  /** Translated text for text sinks. Interpolated values are inserted raw because the sink is text. */
  function t(key, options) {
    if (!i18next?.isInitialized) return String(key);
    const text = i18next.t(key, { ...isolateValues(options), interpolation: { ...(options?.interpolation), escapeValue: false } });
    if (isDev && !i18next.exists(key, { ...options, lngs: [current] })) {
      warn(`missing key "${key}" for ${current} (namespaces ${boot.namespaces.join(", ")})`);
    }
    return text;
  }

  function exists(key, options) {
    return Boolean(i18next?.isInitialized && i18next.exists(key, options));
  }

  function optionsOf(el) {
    const raw = el.getAttribute("data-i18n-options");
    if (!raw) return undefined;
    try {
      const value = JSON.parse(raw);
      return value && typeof value === "object" ? value : undefined;
    } catch {
      warn("invalid data-i18n-options", raw);
      return undefined;
    }
  }

  /** Applies data-i18n / data-i18n-attr bindings in `scope` (default: the whole document). */
  function translate(scope = document) {
    const elements = [];
    if (scope.matches?.("[data-i18n],[data-i18n-attr]")) elements.push(scope);
    elements.push(...scope.querySelectorAll("[data-i18n],[data-i18n-attr]"));
    for (const el of elements) {
      const options = optionsOf(el);
      const key = el.getAttribute("data-i18n");
      if (key) el.textContent = t(key, options);
      const attrs = el.getAttribute("data-i18n-attr");
      if (!attrs) continue;
      for (const pair of attrs.split(";")) {
        const separator = pair.indexOf(":");
        if (separator < 0) continue;
        const name = pair.slice(0, separator).trim().toLowerCase();
        const attrKey = pair.slice(separator + 1).trim();
        if (!TEXT_ATTRIBUTES.has(name)) { warn(`attribute "${name}" is not translatable`); continue; }
        if (attrKey) el.setAttribute(name, t(attrKey, options));
      }
    }
  }

  /**
   * Binds an element's text to a key (with interpolation values) and translates it now when the
   * catalogs are loaded, otherwise at init. Bound text follows later language switches by itself,
   * so scripts use this for text that stays on the page. Safe to call before ready().
   */
  function bind(el, key, options) {
    if (!el) return el;
    el.setAttribute("data-i18n", key);
    if (options) el.setAttribute("data-i18n-options", JSON.stringify(options));
    else el.removeAttribute("data-i18n-options");
    if (i18next?.isInitialized) el.textContent = t(key, options);
    return el;
  }

  /** Empties an element's text and removes its text binding, so a language switch keeps it empty. */
  function clear(el) {
    if (!el) return el;
    el.removeAttribute("data-i18n");
    el.removeAttribute("data-i18n-options");
    el.textContent = "";
    return el;
  }

  /** Like bind() for one whitelisted text attribute; other attribute bindings stay. */
  function bindAttr(el, name, key, options) {
    if (!el) return el;
    const attribute = String(name).toLowerCase();
    if (!TEXT_ATTRIBUTES.has(attribute)) { warn(`attribute "${attribute}" is not translatable`); return el; }
    const pairs = (el.getAttribute("data-i18n-attr") || "").split(";").filter((p) => p && p.split(":")[0].trim() !== attribute);
    el.setAttribute("data-i18n-attr", [...pairs, `${attribute}:${key}`].join(";"));
    if (options) el.setAttribute("data-i18n-options", JSON.stringify(options));
    if (i18next?.isInitialized) el.setAttribute(attribute, t(key, options));
    return el;
  }

  /**
   * Translated text for an API error: a response body ({code}), or an Error carrying `code` or
   * `body.code`. Unknown or missing codes give `fallbackKey` (default: the generic error).
   */
  function errorText(source, fallbackKey = "error.generic") {
    const code = source?.code ?? source?.body?.code;
    if (typeof code === "string" && /^[A-Za-z0-9_]{1,64}$/.test(code) && exists(`error.${code}`)) return t(`error.${code}`);
    return t(fallbackKey);
  }

  /** Translated text for a validation field code from `fields: [{field, code}]`. */
  function fieldErrorText(code) {
    if (typeof code === "string" && /^[a-z0-9_]{1,64}$/.test(code) && exists(`error.field.${code}`)) return t(`error.field.${code}`);
    return t("error.field.invalid");
  }

  function regionFor(code) {
    const languages = navigator.languages?.length ? Array.from(navigator.languages) : [navigator.language];
    return window.partyhubResolveLocale.resolveLocale({ explicit: code, navigatorLanguages: languages, registry }).formatRegion;
  }

  function notify() {
    const detail = { locale: current, dir: state.dir, formatRegion: state.formatRegion, prefs: state.prefs };
    window.dispatchEvent(new CustomEvent("partyhub:languagechange", { detail }));
    for (const fn of listeners) {
      try { fn(detail); } catch (error) { console.error(error); }
    }
  }

  const ready = boot.catalogs
    .then(async (catalogs) => {
      if (!i18next) throw new Error("i18next did not load");
      await i18next.init({
        lng: current,
        fallbackLng: FALLBACK,
        supportedLngs: registry.languages.map((l) => l.code),
        ns: boot.namespaces,
        defaultNS: "common",
        fallbackNS: boot.namespaces.filter((ns) => ns !== "common"),
        nsSeparator: false,
        resources: {},
        partialBundledLanguages: true,
        interpolation: { escapeValue: true },
        returnNull: false,
        returnEmptyString: false,
        initAsync: false,
      });
      for (const [code, data] of Object.entries(catalogs)) addCatalogs(code, data);
      translate();
      bindLanguageLinks();
    })
    .catch((error) => console.error("[i18n]", error))
    .finally(() => boot.reveal());

  /**
   * Switches the language on this page without a reload. Returns false for languages that are
   * not complete. Persisting the choice is up to the caller (settings, sync).
   */
  async function setLanguage(code, { prefs } = {}) {
    const entry = entryFor(code);
    if (!entry) return false;
    await ready;
    const missing = boot.namespaces.filter((ns) => !i18next.hasResourceBundle(code, ns));
    if (missing.length) addCatalogs(code, await boot.loadCatalogs(code, missing));
    await i18next.changeLanguage(code);
    current = code;
    state = {
      dir: entry.dir,
      formatRegion: prefs?.formatRegion || regionFor(code),
      prefs: prefs || state.prefs,
    };
    root.lang = code;
    root.dir = entry.dir;
    translate();
    bindLanguageLinks();
    notify();
    return true;
  }

  /**
   * Links to the Language & Region page (<a data-language-link> with a [data-language-name] child)
   * show the current language's own name and return to this page.
   */
  function bindLanguageLinks(scope = document) {
    const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    for (const link of scope.querySelectorAll?.("a[data-language-link]") || []) {
      link.setAttribute("href", `/settings/language.html?return=${encodeURIComponent(here)}`);
      const name = link.querySelector("[data-language-name]");
      if (!name) continue;
      name.textContent = entryFor(current)?.endonym || current;
      name.setAttribute("lang", current);
    }
  }

  /** Updates the format preferences (and the region they imply) without changing the language. */
  function setPreferences(prefs) {
    state = { ...state, prefs: prefs || {}, formatRegion: prefs?.formatRegion || regionFor(current) };
    notify();
  }

  // --- Stored setting: guest choice or the signed-in account (user-settings, locale-sync specs) ---
  const SETTINGS_URL = "/api/me/settings/language-region";
  const PREF_KEYS = ["formatRegion", "dateFormat", "timeFormat", "numberRegion", "weekStart"];

  /** Known preference fields with a value; an absent field means Automatic. */
  function cleanPrefs(prefs) {
    const result = {};
    for (const key of PREF_KEYS) {
      const value = prefs?.[key];
      if (typeof value === "string" && /^[A-Z0-9]{2,3}$/.test(value)) result[key] = value;
    }
    return result;
  }

  /** { locale: complete code or null (Automatic), prefs } from a stored value or an API body. */
  function toSetting(value) {
    return { locale: entryFor(value?.locale)?.code ?? null, prefs: cleanPrefs(value?.prefs ?? value) };
  }

  function readStored(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      return value && typeof value === "object" ? value : null;
    } catch {
      return null;
    }
  }

  function writeStored(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Private mode or blocked storage: the choice still applies to this page.
    }
  }

  function signedInUserId() {
    const auth = window.authService;
    return auth?.isLoggedIn?.() ? auth.getCurrentUserId?.() ?? null : null;
  }

  /** The setting the settings page edits: the account's when signed in, otherwise the guest's. */
  function selection() {
    const userId = signedInUserId();
    if (userId != null) {
      const cache = readStored(boot.storageKeys.cache);
      const own = cache && String(cache.userId) === String(userId) ? cache : null;
      return { scope: "account", ...toSetting(own) };
    }
    return { scope: "guest", ...toSetting(readStored(boot.storageKeys.guest)) };
  }

  /** Applies a setting to this page; Automatic falls back to detection (browser, then English). */
  async function applySetting(setting) {
    const { locale, prefs } = toSetting(setting);
    const target = window.partyhubResolveLocale.resolveLocale({
      explicit: locale,
      navigatorLanguages: navigator.languages?.length ? Array.from(navigator.languages) : [navigator.language],
      registry,
    }).locale;
    if (target !== current) await setLanguage(target, { prefs });
    else setPreferences(prefs);
  }

  function cacheAccount(userId, setting) {
    writeStored(boot.storageKeys.cache, { userId, locale: setting.locale, prefs: setting.prefs });
  }

  /** Body for PUT and the cache: every field, null for Automatic. */
  function toBody({ locale, prefs }) {
    return { locale, ...Object.fromEntries(PREF_KEYS.map((key) => [key, prefs[key] ?? null])) };
  }

  let accountSync = null;
  /**
   * Loads the signed-in account's stored setting once per page, replaces the per-account cache
   * with it and applies it. Resolves null for guests, admins and on errors.
   */
  function syncFromServer() {
    accountSync ??= (async () => {
      const auth = window.authService;
      if (!auth) return null;
      try {
        await auth.init();
        if (!auth.isLoggedIn()) return null;
        const userId = (await auth.getCurrentUser())?.id;
        if (userId == null) return null;
        const response = await auth.apiCall(SETTINGS_URL, { authRequired: false });
        if (!response.ok) return null;
        const setting = toSetting(await response.json());
        cacheAccount(userId, setting);
        await applySetting(setting);
        return setting;
      } catch {
        return null;
      }
    })();
    return accountSync;
  }

  /**
   * Saves an explicit choice and applies it immediately: to the account when signed in, otherwise
   * to this browser (all Automatic removes the guest entry). A failed account save restores the
   * previous language and formats and rethrows.
   */
  async function save(setting) {
    const next = toSetting(setting);
    const scope = selection().scope;
    const previous = { locale: current, prefs: state.prefs };
    await applySetting(next);
    if (scope === "guest") {
      writeStored(boot.storageKeys.guest, next.locale || Object.keys(next.prefs).length ? next : null);
      return next;
    }
    try {
      const response = await window.authService.apiCall(SETTINGS_URL, { method: "PUT", body: JSON.stringify(toBody(next)) });
      if (!response.ok) throw new Error(`Saving the language failed (${response.status})`);
      const saved = toSetting(await response.json());
      cacheAccount(window.authService.getCurrentUserId(), saved);
      return saved;
    } catch (error) {
      if (previous.locale !== current) await setLanguage(previous.locale, { prefs: previous.prefs });
      else setPreferences(previous.prefs);
      throw error;
    }
  }

  // Other tabs: follow a guest choice, or this account's cached setting.
  window.addEventListener("storage", (event) => {
    const { guest, cache } = boot.storageKeys;
    if (event.key !== guest && event.key !== cache) return;
    let value = null;
    try { value = JSON.parse(event.newValue || "null"); } catch { return; }
    const scope = selection().scope;
    if (event.key === cache) {
      if (scope !== "account" || !value || String(value.userId) !== String(signedInUserId())) return;
    } else if (scope !== "guest") {
      return;
    }
    applySetting(value);
  });

  // The callback page reconciles itself (auth-service.js) before it redirects.
  if (!window.location?.pathname?.startsWith("/auth/")) {
    window.addEventListener("DOMContentLoaded", () => { syncFromServer(); });
  }

  window.partyhubI18n = {
    t,
    exists,
    translate,
    bind,
    bindAttr,
    clear,
    errorText,
    fieldErrorText,
    ready: () => ready,
    setLanguage,
    setPreferences,
    selection,
    save,
    syncFromServer,
    language: () => current,
    dir: () => state.dir,
    formatRegion: () => state.formatRegion,
    prefs: () => state.prefs,
    languages: () => registry.languages.filter((l) => l.status === "complete"),
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
})();
