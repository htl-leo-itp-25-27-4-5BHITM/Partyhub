document.addEventListener("DOMContentLoaded", async () => {
  const user = await window.settings.ready();
  if (!user) return;
  const byId = id => document.getElementById(id);
  const t = key => window.partyhubI18n.t("settings.deletion." + key);
  const button = byId("continue");
  const marker = "partyhub:delete:reauth";
  const returning = new URLSearchParams(location.search).get("confirm") === "1";
  const expected = sessionStorage.getItem(marker);
  sessionStorage.removeItem(marker);
  if (returning) history.replaceState(null, "", location.pathname);

  function status(key) {
    byId("status").textContent = t(key);
    byId("status").hidden = false;
  }

  let reauthenticateGoogle = false;
  function review({ handle, blockers, google }) {
    reauthenticateGoogle = google;
    byId("google-note").hidden = !google;
    window.partyhubI18n.bind(byId("step"), google ? "settings.deletion.googleStep" : "settings.deletion.step");
    byId("handle").textContent = "@" + (handle || user.username);
    byId("blocked").hidden = !blockers.length;
    byId("effects").hidden = button.hidden = blockers.length > 0;
    byId("parties").replaceChildren();
    for (const party of blockers) {
      const row = document.createElement("li");
      const link = document.createElement("a");
      link.className = "text-link";
      link.href = "/advancedPartyInfos/advancedPartyInfos.html?id=" + encodeURIComponent(party.id);
      link.textContent = party.title + (party.start ? " · " + window.partyhubFormat.date(new Date(party.start), { dateStyle: "medium" }) : "");
      row.append(link);
      byId("parties").append(row);
    }
    byId("review").hidden = false;
  }

  button.addEventListener("click", async () => {
    window.settings.setBusy(button, true);
    sessionStorage.setItem(marker, String(user.id));
    try {
      // Keycloak forwards prompt to Google, which supports the account chooser.
      await window.authService.login({
        redirectTo: "/settings/delete-account.html?confirm=1",
        prompt: reauthenticateGoogle ? "select_account" : "login",
        maxAge: 0,
        reauthenticateGoogle
      });
    } catch {
      sessionStorage.removeItem(marker);
      window.settings.setBusy(button, false);
      status("failed");
    }
  });

  try {
    const preview = await window.settings.api("/api/users/me/deletion");
    if (!preview.ok) throw new Error();
    review(await preview.json());
    if (!returning || button.hidden) return;
    if (expected !== String(user.id)) return status("changed");
    const confirmed = await window.settings.confirmDialog({
      title: t("title") + " · " + byId("handle").textContent,
      message: t("warning"), confirmLabel: t("confirm"), cancelLabel: t("keep"), danger: true
    });
    if (!confirmed) return byId("keep").focus();
    window.settings.setBusy(button, true);
    const response = await window.settings.api("/api/users/me", {
      method: "DELETE", headers: { "X-Confirm-Deletion": "permanent" }
    });
    if (response.status === 409) return review(await response.json());
    if (response.status === 403) return status("changed");
    if (response.status !== 202) throw new Error();
    window.authService.clearAuth();
    sessionStorage.removeItem("partyhub_email_change_input");
    sessionStorage.removeItem("partyhub-name-deferred-" + user.id);
    try {
      window.PartyDrafts.forUser(user.id).clearForAccountDeletion();
    } catch {
      // Restricted browser storage must not turn a committed deletion into a retry prompt.
      console.warn("Could not clear local drafts");
    }
    byId("review").hidden = true;
    byId("home").hidden = false;
    status("pending");
    byId("home").focus();
  } catch {
    status("failed");
  } finally {
    window.settings.setBusy(button, false);
  }
});
