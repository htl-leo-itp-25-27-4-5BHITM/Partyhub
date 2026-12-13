/*
 * Language detection (internationalization spec, design D5). Pure: no DOM, storage or network,
 * so boot.js and the Node tests share it.
 *
 * resolveLocale({ explicit, account, guest, navigatorLanguages, registry })
 *   -> { locale, source, formatRegion }
 *
 * Order: explicit selection, account language, guest choice, each browser preference
 * (exact code, alias, base language), then the registry default. Only `complete` languages
 * match. Every input is canonicalized; invalid or unknown values are ignored as if absent.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.partyhubResolveLocale = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function canonical(tag) {
    if (typeof tag !== "string" || !tag || tag.length > 35) return null;
    try {
      return Intl.getCanonicalLocales(tag)[0] || null;
    } catch {
      return null;
    }
  }

  function parts(tag) {
    try {
      const locale = new Intl.Locale(tag);
      return { language: locale.language, region: locale.region || null };
    } catch {
      return { language: tag.split("-")[0].toLowerCase(), region: null };
    }
  }

  function index(registry) {
    const complete = (registry?.languages || []).filter((l) => l.status === "complete");
    const byCode = new Map();
    const byAlias = new Map();
    const byBase = new Map();
    for (const entry of complete) {
      byCode.set(entry.code.toLowerCase(), entry);
      for (const alias of entry.aliases || []) byAlias.set(alias.toLowerCase(), entry);
      const base = parts(entry.code).language;
      if (!byBase.has(base)) byBase.set(base, entry);
    }
    return { byCode, byAlias, byBase, complete };
  }

  /** A stored code (explicit, account, guest) must name a complete language exactly. */
  function matchStored(value, idx) {
    const tag = canonical(value);
    return tag ? idx.byCode.get(tag.toLowerCase()) || null : null;
  }

  /** A browser tag: exact code, alias, then its base language (code, alias or same base). */
  function matchBrowser(value, idx) {
    const tag = canonical(value);
    if (!tag) return null;
    const lower = tag.toLowerCase();
    const exact = idx.byCode.get(lower) || idx.byAlias.get(lower);
    if (exact) return exact;
    const base = parts(tag).language;
    return idx.byCode.get(base) || idx.byAlias.get(base) || idx.byBase.get(base) || null;
  }

  function resolveLocale({ explicit, account, guest, navigatorLanguages, registry } = {}) {
    const idx = index(registry);
    const browser = (Array.isArray(navigatorLanguages) ? navigatorLanguages : [navigatorLanguages])
      .map(canonical)
      .filter(Boolean);

    let entry = null;
    let source = null;
    for (const [name, value] of [["explicit", explicit], ["account", account], ["guest", guest]]) {
      entry = matchStored(value, idx);
      if (entry) { source = name; break; }
    }
    if (!entry) {
      for (const tag of browser) {
        entry = matchBrowser(tag, idx);
        if (entry) { source = "browser"; break; }
      }
    }
    if (!entry) {
      entry = idx.byCode.get(String(registry?.defaultLocale || "en").toLowerCase()) || idx.complete[0] || null;
      source = "default";
    }
    const locale = entry ? entry.code : "en";

    // The browser region formats dates and numbers when its language matches the app language
    // (de-AT browser -> German texts, Austrian formats).
    const language = parts(locale).language;
    const regional = browser.find((tag) => {
      const p = parts(tag);
      return p.region && (p.language === language || matchBrowser(tag, idx) === entry);
    });
    return { locale, source, formatRegion: regional ? parts(regional).region : null, dir: entry?.dir || "ltr" };
  }

  return { resolveLocale, canonical };
});
