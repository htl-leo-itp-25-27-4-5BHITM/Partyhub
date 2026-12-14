/*
 * Language boot (design D3/D5). Pages do not load this file directly: the generator bundles the
 * registry, resolve.js and this file into i18n/boot.generated.js, which every page loads
 * synchronously right after theme-boot.js. It resolves the language before the first paint,
 * sets <html lang dir>, hides the body until the catalogs are in, and starts fetching them.
 *
 * Pages name their catalog namespaces on the root element: <html data-i18n-ns="settings">.
 * "common" is always loaded, English always as fallback.
 */
(function () {
  "use strict";
  const GUEST_KEY = "partyhub_locale_guest";
  const CACHE_KEY = "partyhub_locale_cache";
  const CURRENT_USER_KEY = "partyhub_current_user";
  const REVEAL_TIMEOUT_MS = 2500;
  const registry = window.PARTYHUB_LOCALE_REGISTRY;
  const root = document.documentElement;

  function read(storage, key) {
    try {
      const value = JSON.parse(storage.getItem(key) || "null");
      return value && typeof value === "object" ? value : null;
    } catch {
      return null;
    }
  }

  function sessionUserId() {
    try {
      return read(sessionStorage, CURRENT_USER_KEY)?.id ?? null;
    } catch {
      return null;
    }
  }

  let storedGuest = null;
  let storedCache = null;
  try { storedGuest = read(localStorage, GUEST_KEY); } catch { /* blocked storage */ }
  try { storedCache = read(localStorage, CACHE_KEY); } catch { /* blocked storage */ }

  // The account cache only applies to the account that wrote it (two accounts on one browser).
  const userId = sessionUserId();
  const account = userId != null && storedCache && String(storedCache.userId) === String(userId) ? storedCache : null;

  const navigatorLanguages = navigator.languages && navigator.languages.length
    ? Array.from(navigator.languages)
    : [navigator.language];
  // A signed-in account with a known (possibly Automatic) setting ignores the guest choice.
  const result = window.partyhubResolveLocale.resolveLocale({
    account: account?.locale,
    guest: account ? null : storedGuest?.locale,
    navigatorLanguages,
    registry,
  });
  const prefs = (account ? account.prefs : storedGuest?.prefs) || {};

  root.lang = result.locale;
  root.dir = result.dir;
  root.classList.add("i18n-pending");
  // The hide rule ships with the boot script, so pages without global.css are covered too.
  if (document.head && !document.getElementById("partyhub-i18n-pending")) {
    const style = document.createElement("style");
    style.id = "partyhub-i18n-pending";
    style.textContent = "html.i18n-pending body{visibility:hidden}";
    document.head.appendChild(style);
  }

  const requested = ["common", ...String(root.dataset.i18nNs || "").split(/[\s,]+/).filter(Boolean)];
  const fallback = registry.defaultLocale || "en";

  /** Catalog URLs come only from the generated registry table; anything else makes no request. */
  function catalogUrl(code, namespace) {
    const catalog = Object.prototype.hasOwnProperty.call(registry.catalogs, code) ? registry.catalogs[code] : null;
    if (!catalog || !catalog.namespaces.includes(namespace)) return null;
    return `/i18n/locales/${encodeURIComponent(code)}/${encodeURIComponent(namespace)}.json?v=${catalog.version}`;
  }

  /** Fetches the given namespaces of one language: { namespace: catalog }; failures are skipped. */
  function loadCatalogs(code, namespaces) {
    return Promise.all(namespaces.map((namespace) => {
      const url = catalogUrl(code, namespace);
      if (!url) return null;
      return fetch(url, { credentials: "same-origin" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => (data ? [namespace, data] : null))
        .catch(() => null);
    })).then((entries) => Object.fromEntries(entries.filter(Boolean)));
  }

  const languages = result.locale === fallback ? [fallback] : [result.locale, fallback];
  const catalogs = Promise.all(languages.map((code) => loadCatalogs(code, requested)))
    .then((loaded) => Object.fromEntries(languages.map((code, i) => [code, loaded[i]])));

  function reveal() {
    root.classList.remove("i18n-pending");
  }
  // Safety net: never keep the page hidden if the runtime or catalogs do not arrive.
  const revealTimer = setTimeout(reveal, REVEAL_TIMEOUT_MS);

  window.partyhubI18nBoot = {
    locale: result.locale,
    source: result.source,
    dir: result.dir,
    formatRegion: result.formatRegion,
    prefs,
    namespaces: requested,
    catalogs,
    loadCatalogs,
    reveal() {
      clearTimeout(revealTimer);
      reveal();
    },
    storageKeys: { guest: GUEST_KEY, cache: CACHE_KEY },
  };
})();
