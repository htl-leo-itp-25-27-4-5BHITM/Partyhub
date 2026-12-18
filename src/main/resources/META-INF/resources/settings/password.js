/* Password change runs as Keycloak's UPDATE_PASSWORD action; Keycloak reports the result back. */
document.addEventListener("DOMContentLoaded", async () => {
  if (!(await window.settings.ready())) return;

  const access = await window.settings.capabilities();
  if (!access?.canChangePassword) {
    const hint = document.getElementById("passwordHint");
    window.partyhubI18n.bind(hint, access ? "settings.common.noPassword" : "settings.common.readOnly");
    hint.hidden = false;
    return;
  }
  document.getElementById("passwordActions").hidden = false;

  const status = document.getElementById("passwordStatus");
  const result = new URLSearchParams(window.location.search).get("kc_action_status");
  // Keycloak's kc_action_status -> settings.password.result.<status> and the box style.
  const kinds = { success: "success", cancelled: "", error: "error" };
  if (result && Object.hasOwn(kinds, result)) {
    const kind = kinds[result];
    window.partyhubI18n.bind(status, `settings.password.result.${result}`);
    status.className = `status-box ${kind}`;
    status.hidden = false;
    history.replaceState(null, "", window.location.pathname);
  }

  document.getElementById("changePasswordBtn").addEventListener("click", (event) => {
    window.settings.setBusy(event.currentTarget, true);
    window.authService.login({ kcAction: "UPDATE_PASSWORD", redirectTo: "/settings/password.html" });
  });

  document.getElementById("forgotLink").addEventListener("click", (event) => {
    event.preventDefault();
    const url = new URL(`${window.authService.config.issuer}/login-actions/reset-credentials`);
    url.searchParams.set("client_id", window.authService.config.clientId);
    window.location.href = url.toString();
  });
});
