/*
 * Central formatting (regional-formatting spec, design D4). The only place in the app that
 * constructs Intl formatters; everything else calls window.partyhubFormat.
 *
 * The formatting locale is the app language plus the region and preferences from
 * window.partyhubI18n: formatRegion, and prefs { dateFormat: AUTO|DMY|MDY|ISO,
 * timeFormat: AUTO|H12|H24, numberRegion, weekStart: AUTO|MON|SAT|SUN }.
 * Currency always comes from the data (currency(amount, code)), never from the language.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.partyhubFormat = api.createFormatter(() => {
    const i18n = root.partyhubI18n;
    const boot = root.partyhubI18nBoot;
    return {
      language: i18n?.language() || boot?.locale || "en",
      region: i18n?.formatRegion() || boot?.formatRegion || null,
      prefs: i18n?.prefs() || boot?.prefs || {},
    };
  });
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const WEEK_DAYS = { MON: "mon", SAT: "sat", SUN: "sun" };
  const WEEK_NUMBERS = { MON: 1, SAT: 6, SUN: 7 };
  const REGION = /^[A-Z]{2}$/;

  function createFormatter(getState) {
    const cache = new Map();

    function cached(Kind, locale, options) {
      const key = `${Kind.name}|${locale}|${JSON.stringify(options || {})}`;
      let formatter = cache.get(key);
      if (!formatter) {
        formatter = new Kind(locale, options);
        cache.set(key, formatter);
      }
      return formatter;
    }

    /** BCP-47 tag for the current state; `numbers` uses the number-format region. */
    function localeTag({ numbers = false } = {}) {
      const { language, region, prefs = {} } = getState();
      const regionCode = numbers && REGION.test(prefs.numberRegion || "") ? prefs.numberRegion
        : REGION.test(prefs.formatRegion || "") ? prefs.formatRegion
          : REGION.test(region || "") ? region : undefined;
      const options = {};
      if (regionCode) options.region = regionCode;
      if (prefs.timeFormat === "H12") options.hourCycle = "h12";
      if (prefs.timeFormat === "H24") options.hourCycle = "h23";
      let tag;
      try {
        tag = new Intl.Locale(language, options).toString();
      } catch {
        tag = "en";
      }
      if (WEEK_DAYS[prefs.weekStart]) tag += `${tag.includes("-u-") ? "" : "-u"}-fw-${WEEK_DAYS[prefs.weekStart]}`;
      return tag;
    }

    const toDate = (value) => (value instanceof Date ? value : new Date(value));
    const valid = (date) => !Number.isNaN(date.getTime());

    function dateTimeFormat(value, options) {
      const date = toDate(value);
      if (!valid(date)) return "";
      return cached(Intl.DateTimeFormat, localeTag(), options).format(date);
    }

    /** Spelled-out date; always follows the locale, whatever the numeric date preference. */
    const date = (value, options = { dateStyle: "medium" }) => dateTimeFormat(value, options);
    const time = (value, options = { hour: "numeric", minute: "2-digit" }) => dateTimeFormat(value, options);
    const dateTime = (value, options = { dateStyle: "medium", timeStyle: "short" }) => dateTimeFormat(value, options);

    /** Numeric date honouring the date-format preference (DMY, MDY, ISO or the locale). */
    function numericDate(value) {
      const d = toDate(value);
      if (!valid(d)) return "";
      const style = getState().prefs?.dateFormat;
      const options = { year: "numeric", month: "2-digit", day: "2-digit" };
      if (!["DMY", "MDY", "ISO"].includes(style)) return cached(Intl.DateTimeFormat, localeTag(), options).format(d);
      const tag = style === "ISO" ? "en-US-u-nu-latn" : localeTag();
      const parts = Object.fromEntries(cached(Intl.DateTimeFormat, tag, options).formatToParts(d)
        .filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
      if (style === "ISO") return `${parts.year}-${parts.month}-${parts.day}`;
      if (style === "MDY") return `${parts.month}/${parts.day}/${parts.year}`;
      return `${parts.day}.${parts.month}.${parts.year}`;
    }

    const number = (value, options) => cached(Intl.NumberFormat, localeTag({ numbers: true }), options).format(value);
    const percent = (value, options) => number(value, { style: "percent", ...options });

    /** Amount in the currency the data supplies; the locale decides symbol position and separators. */
    function currency(amount, currencyCode, options) {
      const code = currencyCode == null || currencyCode === "" ? "EUR" : String(currencyCode).toUpperCase();
      try {
        return number(amount, { style: "currency", currency: code, ...options });
      } catch {
        return `${number(amount, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${code}`;
      }
    }

    const RELATIVE_UNITS = [
      ["year", 365 * 24 * 3600], ["month", 30 * 24 * 3600], ["week", 7 * 24 * 3600],
      ["day", 24 * 3600], ["hour", 3600], ["minute", 60], ["second", 1],
    ];

    /**
     * relative(3, "day") -> "in 3 days"; relative(date) picks the unit from the distance to now.
     */
    function relative(value, unit, options = { numeric: "auto" }) {
      const formatter = cached(Intl.RelativeTimeFormat, localeTag(), options);
      if (unit) return formatter.format(value, unit);
      const date = toDate(value);
      if (!valid(date)) return "";
      const seconds = Math.round((date.getTime() - Date.now()) / 1000);
      const [name, size] = RELATIVE_UNITS.find(([, s]) => Math.abs(seconds) >= s) || RELATIVE_UNITS.at(-1);
      return formatter.format(Math.round(seconds / size), name);
    }

    const list = (items, options = { type: "conjunction" }) =>
      cached(Intl.ListFormat, localeTag(), options).format(Array.from(items, String));

    const plural = (count, options) => cached(Intl.PluralRules, localeTag(), options).select(count);

    /** First day of week, 1 = Monday ... 7 = Sunday (for calendars and date pickers). */
    function weekStart() {
      const pref = getState().prefs?.weekStart;
      if (WEEK_NUMBERS[pref]) return WEEK_NUMBERS[pref];
      try {
        const locale = new Intl.Locale(localeTag());
        const info = typeof locale.getWeekInfo === "function" ? locale.getWeekInfo() : locale.weekInfo;
        return info?.firstDay || 1;
      } catch {
        return 1;
      }
    }

    /** True when times use a 12-hour clock (locale default or the time-format preference). */
    function hour12() {
      const cycle = cached(Intl.DateTimeFormat, localeTag(), { hour: "numeric" }).resolvedOptions().hourCycle;
      return cycle === "h11" || cycle === "h12";
    }

    /**
     * Names for date pickers: months and weekdays (from Sunday) in long and short form, and the
     * two day periods (am/pm) of a 12-hour clock.
     */
    function calendarNames() {
      const tag = localeTag();
      const utc = (options) => cached(Intl.DateTimeFormat, tag, { ...options, timeZone: "UTC" });
      const months = (month) => Array.from({ length: 12 }, (_, m) => utc({ month }).format(Date.UTC(2021, m, 1)));
      // 3 Jan 2021 was a Sunday.
      const weekdays = (weekday) => Array.from({ length: 7 }, (_, d) => utc({ weekday }).format(Date.UTC(2021, 0, 3 + d)));
      const period = (hour) => utc({ hour: "numeric", hourCycle: "h12" }).formatToParts(Date.UTC(2021, 0, 1, hour))
        .find((part) => part.type === "dayPeriod")?.value || (hour < 12 ? "AM" : "PM");
      return {
        months: { longhand: months("long"), shorthand: months("short") },
        weekdays: { longhand: weekdays("long"), shorthand: weekdays("short") },
        amPM: [period(1), period(13)],
      };
    }

    /** Localized display names, e.g. displayName("CHF", "currency"). */
    function displayName(code, type) {
      try {
        return cached(Intl.DisplayNames, localeTag(), { type }).of(code) || code;
      } catch {
        return code;
      }
    }

    /** Decimal places of a currency (0 for JPY, 2 for EUR, 3 for KWD). */
    function fractionDigits(currencyCode) {
      try {
        return cached(Intl.NumberFormat, "en", { style: "currency", currency: currencyCode })
          .resolvedOptions().maximumFractionDigits;
      } catch {
        return 2;
      }
    }

    /**
     * Currencies for a selector: `pinned` first in the given order, then every other currency the
     * browser knows, sorted by its name in the current language. [{ code, name }]
     */
    function currencies(pinned = []) {
      let all = [];
      try {
        all = Intl.supportedValuesOf("currency");
      } catch {
        all = [];
      }
      const pinnedSet = new Set(pinned);
      const collator = cached(Intl.Collator, localeTag(), { sensitivity: "base" });
      const named = (code) => ({ code, name: displayName(code, "currency") });
      const rest = all.filter((code) => !pinnedSet.has(code)).map(named)
        .sort((a, b) => collator.compare(a.name, b.name));
      return [...pinned.map(named), ...rest];
    }

    /** Regions for a selector, sorted by their name in the current language. [{ code, name }] */
    function regions(codes) {
      const collator = cached(Intl.Collator, localeTag(), { sensitivity: "base" });
      return codes.filter((code) => REGION.test(code))
        .map((code) => ({ code, name: displayName(code, "region") }))
        .sort((a, b) => collator.compare(a.name, b.name));
    }

    /** A number with the separators of `region` in the current language (number-format preview). */
    function regionNumber(value, region, options) {
      let tag;
      try {
        tag = new Intl.Locale(getState().language, REGION.test(region || "") ? { region } : {}).toString();
      } catch {
        tag = "en";
      }
      return cached(Intl.NumberFormat, tag, options).format(value);
    }

    return {
      date, time, dateTime, numericDate, number, percent, currency, relative, list, plural,
      weekStart, hour12, calendarNames, displayName, fractionDigits, currencies, regions, regionNumber,
      locale: localeTag, cacheSize: () => cache.size,
    };
  }

  return { createFormatter };
});
