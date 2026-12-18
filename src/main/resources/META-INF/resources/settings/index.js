/* Settings overview: short state hints per entry and logout with confirmation. */
document.addEventListener("DOMContentLoaded", async () => {
  const user = await window.settings.ready();
  if (!user) return;
  const i18n = window.partyhubI18n;

  const themeHint = document.getElementById("overview-theme");
  const showTheme = () => {
    const theme = window.partyhubTheme.get();
    i18n.bind(themeHint, ["LIGHT", "DARK", "SYSTEM"].includes(theme) ? `enum.theme.${theme}` : "enum.theme.SYSTEM");
  };
  showTheme();
  window.addEventListener("partyhub:themechange", showTheme);

  // The hint is the current language's own name, tagged with its language.
  const languageHint = document.getElementById("overview-language");
  const showLanguage = () => {
    const code = window.partyhubI18n.language();
    languageHint.textContent = window.partyhubI18n.languages().find((l) => l.code === code)?.endonym || code;
    languageHint.lang = code;
  };
  window.partyhubI18n.ready().then(showLanguage);
  window.partyhubI18n.onChange(showLanguage);

  const email = document.getElementById("overview-email");
  if (user.email) email.textContent = user.email;
  else i18n.bind(email, "settings.common.noEmail");

  window.settings.capabilities().then((access) => {
    document.getElementById("password-row").hidden = !access?.canChangePassword;
    if (access?.googleManaged) {
      const owner = document.getElementById("email-owner");
      i18n.bind(owner, "settings.common.googleEmail");
      owner.hidden = false;
    }
  });

  try {
    const response = await window.settings.api("/api/me/privacy");
    if (response.ok) {
      const privacy = await response.json();
      i18n.bind(document.getElementById("overview-privacy"), privacy.isPrivate ? "enum.partyVisibility.PRIVATE" : "enum.partyVisibility.PUBLIC");
    }
  } catch {
    // The hint is optional; the privacy page loads the state itself.
  }

  document.getElementById("logoutBtn").addEventListener("click", async () => {
    const confirmed = await window.settings.confirmDialog({
      title: i18n.t("settings.overview.logoutTitle"),
      message: i18n.t("settings.overview.logoutMessage"),
      confirmLabel: i18n.t("common.ui.logOut"),
      danger: true,
    });
    if (confirmed) window.authService.logout();
  });
});
