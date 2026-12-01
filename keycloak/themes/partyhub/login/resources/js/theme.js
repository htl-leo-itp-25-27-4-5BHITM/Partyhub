/* Loaded synchronously in the shared base template's head, before body rendering. */
(function () {
  const themes = ["LIGHT", "DARK", "SYSTEM"];
  let preference = "SYSTEM";
  try {
    const entry = document.cookie.split(";").map((part) => part.trim())
      .find((part) => part.startsWith("partyhub_theme="));
    const value = entry ? decodeURIComponent(entry.slice("partyhub_theme=".length)) : null;
    if (themes.includes(value)) preference = value;
  } catch {
    // Missing, malformed or blocked cookies use the OS preference.
  }

  const media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function apply() {
    const resolved = preference === "LIGHT" ? "light"
      : preference === "DARK" ? "dark" : media && !media.matches ? "light" : "dark";
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themePreference = preference.toLowerCase();
    root.style.colorScheme = resolved;
  }
  apply();
  media?.addEventListener?.("change", () => {
    if (preference === "SYSTEM") apply();
  });
})();
