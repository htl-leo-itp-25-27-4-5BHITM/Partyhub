/*
 * Language & Region (user-settings and regional-formatting specs). App language and regional
 * formats apply at once and are saved to the account, or to this browser for guests. This is the
 * only settings page reachable without login.
 */
document.addEventListener("DOMContentLoaded", async () => {
  const i18n = window.partyhubI18n;
  const format = window.partyhubFormat;
  const registry = window.PARTYHUB_LOCALE_REGISTRY;
  const t = (key, options) => i18n.t(`settings.language.${key}`, options);

  const REGIONS = ["AE", "AR", "AT", "AU", "BE", "BG", "BR", "CA", "CH", "CL", "CN", "CO", "CY", "CZ", "DE",
    "DK", "EE", "EG", "ES", "FI", "FR", "GB", "GR", "HK", "HR", "HU", "ID", "IE", "IL", "IN", "IS", "IT", "JP",
    "KR", "LT", "LU", "LV", "MA", "MT", "MX", "MY", "NG", "NL", "NO", "NZ", "PE", "PH", "PK", "PL", "PT", "RO",
    "RS", "RU", "SA", "SE", "SG", "SI", "SK", "TH", "TR", "TW", "UA", "US", "VN", "ZA"];
  // 5 March 2027, 20:00 is the reference moment of the regional-formatting spec.
  const SAMPLE = new Date(2027, 2, 5, 20, 0);
  const WEEKDAYS = { MON: new Date(2027, 2, 1, 12), SAT: new Date(2027, 2, 6, 12), SUN: new Date(2027, 2, 7, 12) };

  const list = document.getElementById("language-list");
  const search = document.getElementById("language-search");
  const count = document.getElementById("language-count");
  const empty = document.getElementById("language-empty");
  const note = document.getElementById("language-note");
  const preview = document.getElementById("format-preview");
  const selects = [...document.querySelectorAll("select[data-pref]")];

  await i18n.ready();
  let signedIn = false;
  try {
    signedIn = Boolean(await window.authService?.init());
  } catch {
    signedIn = false;
  }
  if (signedIn) await i18n.syncFromServer();
  let setting = i18n.selection();

  setupBack(signedIn);

  const navigatorLanguages = () => (navigator.languages?.length ? Array.from(navigator.languages) : [navigator.language]);
  const detected = () => window.partyhubResolveLocale.resolveLocale({ navigatorLanguages: navigatorLanguages(), registry });
  const endonym = (code) => registry.languages.find((l) => l.code === code)?.endonym || code;

  // --- Language list --------------------------------------------------------------------------
  function choice(value, title, { lang, flag } = {}) {
    const label = document.createElement("label");
    label.className = "choice";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "language";
    input.value = value;
    label.append(input);
    if (flag) {
      const icon = document.createElement("span");
      icon.className = `fi fi-${flag} language-flag`;
      icon.setAttribute("aria-hidden", "true");
      label.append(icon);
    }
    const text = document.createElement("span");
    const name = document.createElement("span");
    name.className = "row-title";
    name.textContent = title;
    if (lang) name.lang = lang;
    text.append(name);
    label.append(text);
    return { label, input, text };
  }

  const automatic = choice("", "");
  automatic.title = automatic.text.querySelector(".row-title");
  automatic.hint = document.createElement("span");
  automatic.hint.className = "row-hint";
  automatic.text.append(automatic.hint);
  list.append(automatic.label);

  const options = i18n.languages().map((entry) => {
    const option = choice(entry.code, entry.endonym, { lang: entry.code, flag: entry.flag });
    option.entry = entry;
    list.append(option.label);
    return option;
  });
  const radios = [automatic.input, ...options.map((o) => o.input)];

  function renderAutomatic() {
    automatic.title.textContent = t("automatic");
    automatic.hint.textContent = t("automaticHint", { language: endonym(detected().locale) });
  }

  function markSelected() {
    const value = setting.locale || "";
    for (const radio of radios) radio.checked = radio.value === value;
  }

  const normalize = (text) => String(text || "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

  /** Filters by endonym, English name, name in the current language and code. */
  function filter({ announce = true } = {}) {
    const query = normalize(search.value.trim());
    let visible = 0;
    for (const option of options) {
      const { code, endonym: own, englishName } = option.entry;
      const terms = [code, own, englishName, format.displayName(code, "language")].map(normalize);
      const match = !query || terms.some((term) => term.includes(query));
      option.label.hidden = !match;
      if (match) visible += 1;
    }
    automatic.label.hidden = Boolean(query);
    empty.hidden = visible > 0;
    if (announce) count.textContent = query ? t("resultCount", { count: visible }) : "";
  }

  search.addEventListener("input", () => filter());
  // Enter picks the only match, so "sv" + Enter selects Svenska without leaving the field.
  search.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const shown = options.filter((o) => !o.label.hidden);
    if (shown.length === 1 && !shown[0].input.checked) {
      shown[0].input.checked = true;
      shown[0].input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    shown[0]?.input.focus();
  });

  // --- Format selects ---------------------------------------------------------------------------
  function fill(select, entries) {
    const value = select.value;
    select.replaceChildren(...entries.map(([optionValue, text]) => {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = text;
      return option;
    }));
    select.value = value;
  }

  function renderSelects() {
    const f = (key, options) => t(`formats.${key}`, options);
    const regions = format.regions(REGIONS);
    const region = detected().formatRegion;
    const auto = region ? f("automaticWith", { example: format.displayName(region, "region") }) : f("automatic");
    const bySelect = {
      formatRegion: [["", auto], ...regions.map(({ code, name }) => [code, name])],
      dateFormat: [["", f("automatic")], ["DMY", f("dateDMY")], ["MDY", f("dateMDY")], ["ISO", f("dateISO")]],
      timeFormat: [["", f("automatic")], ["H12", f("time12")], ["H24", f("time24")]],
      numberRegion: [["", f("automatic")],
        ...regions.map(({ code, name }) => [code, `${name} (${format.regionNumber(1234.56, code)})`])],
      weekStart: [["", f("automatic")],
        ...Object.entries(WEEKDAYS).map(([code, day]) => [code, format.date(day, { weekday: "long" })])],
    };
    for (const select of selects) fill(select, bySelect[select.dataset.pref]);
  }

  function markPrefs() {
    for (const select of selects) select.value = setting.prefs[select.dataset.pref] || "";
  }

  function renderPreview() {
    preview.textContent = t("formats.preview", {
      date: format.numericDate(SAMPLE),
      time: format.time(SAMPLE),
      number: format.number(1234.56),
    });
  }

  function renderNote() {
    note.textContent = t(setting.scope === "account" ? "noteAccount" : "noteGuest");
  }

  function render() {
    renderAutomatic();
    renderSelects();
    markSelected();
    markPrefs();
    renderNote();
    renderPreview();
    filter({ announce: false });
  }

  // --- Saving -----------------------------------------------------------------------------------
  let queue = Promise.resolve();
  function persist(next) {
    queue = queue.then(async () => {
      // Optimistic: re-renders during the save already show the new choice.
      const previous = setting;
      setting = { scope: previous.scope, locale: next.locale, prefs: next.prefs };
      try {
        const saved = await i18n.save(next);
        setting = { scope: previous.scope, ...saved };
      } catch {
        setting = previous;
        window.settings.toast(t("saveFailed"), { error: true });
      }
      markSelected();
      markPrefs();
    });
    return queue;
  }

  list.addEventListener("change", (event) => {
    if (event.target.name !== "language" || !event.target.checked) return;
    persist({ locale: event.target.value || null, prefs: setting.prefs });
  });

  for (const select of selects) {
    select.addEventListener("change", () => {
      const prefs = { ...setting.prefs };
      if (select.value) prefs[select.dataset.pref] = select.value;
      else delete prefs[select.dataset.pref];
      persist({ locale: setting.locale, prefs });
    });
  }

  i18n.onChange(render);
  render();
});

/** Back goes to a validated same-origin `return` path, else the overview or the start page. */
function setupBack(signedIn) {
  const back = document.getElementById("language-back");
  const fallback = signedIn ? "/settings/index.html" : "/index.html";
  const raw = new URLSearchParams(window.location.search).get("return");
  let target = fallback;
  if (raw && raw.startsWith("/") && !raw.startsWith("//") && !/[\\\u0000- \u007f]/.test(raw)) {
    try {
      const url = new URL(raw, window.location.origin);
      if (url.origin === window.location.origin && url.pathname !== window.location.pathname) {
        target = `${url.pathname}${url.search}${url.hash}`;
      }
    } catch {
      target = fallback;
    }
  }
  back.href = target;
}
