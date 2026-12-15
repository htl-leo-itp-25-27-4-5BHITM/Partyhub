/*
 * Language settings page (user-settings and regional-formatting specs). One dropdown, modelled on the
 * login theme's language switcher: "Automatic" plus every complete language. The choice applies at
 * once and is saved to the account, or to this browser for guests. Regional formats follow the
 * language and the detected region; stored format preferences are kept unchanged. This is the only
 * settings page reachable without login.
 */
document.addEventListener("DOMContentLoaded", async () => {
  const i18n = window.partyhubI18n;
  const registry = window.PARTYHUB_LOCALE_REGISTRY;
  const t = (key, options) => i18n.t(`settings.language.${key}`, options);
  // SVG path data of the globe shown for "Automatic" (not text).
  const GLOBE_MERIDIANS = "M3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18";

  const menu = document.getElementById("language-menu");
  const toggle = document.getElementById("language-toggle");
  const current = document.getElementById("language-current");
  const list = document.getElementById("language-options");
  const note = document.getElementById("language-note");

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

  // --- Option content ---------------------------------------------------------------------------
  /** Flag (or a globe for Automatic), the name and, for Automatic, the detected language. */
  function content(code) {
    const parts = [];
    if (code) {
      const entry = i18n.languages().find((l) => l.code === code);
      const flag = document.createElement("span");
      flag.className = `fi fi-${entry?.flag || code} language-flag`;
      flag.setAttribute("aria-hidden", "true");
      const name = document.createElement("span");
      name.lang = code;
      name.textContent = endonym(code);
      parts.push(flag, name);
    } else {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("fill", "none");
      svg.setAttribute("aria-hidden", "true");
      svg.classList.add("language-automatic-icon");
      for (const [tag, attributes] of [["circle", { cx: 12, cy: 12, r: 9 }],
        ["path", { d: GLOBE_MERIDIANS }]]) {
        const shape = document.createElementNS("http://www.w3.org/2000/svg", tag);
        for (const [name, value] of Object.entries({ ...attributes, stroke: "currentColor", "stroke-width": 1.6 })) {
          shape.setAttribute(name, value);
        }
        svg.append(shape);
      }
      const text = document.createElement("span");
      const title = document.createElement("span");
      title.textContent = t("automatic");
      const hint = document.createElement("span");
      hint.className = "row-hint";
      hint.textContent = t("automaticHint", { language: endonym(detected().locale) });
      text.append(title, hint);
      parts.push(svg, text);
    }
    return parts;
  }

  const buttons = () => [...list.querySelectorAll("button")];

  function render() {
    const selected = setting.locale || "";
    current.replaceChildren(...content(selected));
    list.replaceChildren(...["", ...i18n.languages().map((l) => l.code)].map((code) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "language-option";
      button.value = code;
      if (code === selected) button.setAttribute("aria-current", "true");
      button.append(...content(code));
      item.append(button);
      return item;
    }));
    note.textContent = t(setting.scope === "account" ? "noteAccount" : "noteGuest");
  }

  // --- Opening, closing and keyboard -------------------------------------------------------------
  function close({ focus = true } = {}) {
    if (!menu.open) return;
    menu.open = false;
    if (focus) toggle.focus();
  }

  menu.addEventListener("toggle", () => {
    if (!menu.open) return;
    const selected = list.querySelector('[aria-current="true"]') || buttons()[0];
    selected?.scrollIntoView({ block: "nearest" });
    selected?.focus();
  });

  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) {
      event.preventDefault();
      close();
      return;
    }
    const all = buttons();
    const index = all.indexOf(document.activeElement);
    if (!menu.open || index < 0) return;
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: all.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, next))].focus();
  });

  document.addEventListener("click", (event) => {
    if (!menu.contains(event.target)) close({ focus: false });
  });
  menu.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget)) close({ focus: false });
  });

  // --- Saving -----------------------------------------------------------------------------------
  let queue = Promise.resolve();
  function persist(locale) {
    queue = queue.then(async () => {
      // Optimistic: re-renders during the save already show the new choice.
      const previous = setting;
      setting = { scope: previous.scope, locale, prefs: previous.prefs };
      render();
      try {
        const saved = await i18n.save({ locale, prefs: previous.prefs });
        setting = { scope: previous.scope, ...saved };
      } catch {
        setting = previous;
        window.settings.toast(t("saveFailed"), { error: true });
      }
      render();
    });
    return queue;
  }

  list.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    close();
    if ((button.value || null) !== (setting.locale || null)) persist(button.value || null);
  });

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
