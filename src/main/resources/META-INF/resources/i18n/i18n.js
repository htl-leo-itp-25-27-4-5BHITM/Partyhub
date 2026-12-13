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
  const TEXT_ATTRIBUTES = new Set(["aria-label", "aria-description", "title", "alt", "placeholder", "content"]);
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

  /** Translated text for text sinks. Interpolated values are inserted raw because the sink is text. */
  function t(key, options) {
    if (!i18next?.isInitialized) return String(key);
    const text = i18next.t(key, { ...options, interpolation: { ...(options?.interpolation), escapeValue: false } });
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
    notify();
    return true;
  }

  /** Updates the format preferences (and the region they imply) without changing the language. */
  function setPreferences(prefs) {
    state = { ...state, prefs: prefs || {}, formatRegion: prefs?.formatRegion || regionFor(current) };
    notify();
  }

  // Other tabs: follow a guest choice or this account's cached language.
  window.addEventListener("storage", (event) => {
    if (event.key !== boot.storageKeys.guest && event.key !== boot.storageKeys.cache) return;
    let value = null;
    try { value = JSON.parse(event.newValue || "null"); } catch { return; }
    if (!value || typeof value.locale !== "string") return;
    if (event.key === boot.storageKeys.cache) {
      const userId = window.authService?.getCurrentUserId?.();
      if (userId == null || String(value.userId) !== String(userId)) return;
    }
    if (value.locale !== current && entryFor(value.locale)) setLanguage(value.locale, { prefs: value.prefs || {} });
    else if (value.locale === current && value.prefs) setPreferences(value.prefs);
  });

  window.partyhubI18n = {
    t,
    exists,
    translate,
    ready: () => ready,
    setLanguage,
    setPreferences,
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
