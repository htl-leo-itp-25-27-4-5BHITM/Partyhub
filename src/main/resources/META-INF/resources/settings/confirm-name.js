document.addEventListener("DOMContentLoaded", async () => {
  if (!(await window.settings.ready())) return;
  const api = window.settings.api;
  const profileResponse = await api("/api/users/me");
  if (!profileResponse.ok) return;
  const profile = await profileResponse.json();
  document.getElementById("deferName").addEventListener("click", () => sessionStorage.setItem(`partyhub-name-deferred-${profile.id}`, "true"));
  if (!profile.profileConfirmationPending) {
    window.location.replace("/settings/profile.html");
    return;
  }
  document.getElementById("handleHint").textContent = `Your username is @${profile.distinctName}.`;
  const response = await api("/api/users/me/name-suggestions");
  if (response.ok) {
    const suggestions = await response.json();
    document.getElementById("firstName").value = suggestions.firstName || "";
    document.getElementById("lastName").value = suggestions.lastName || "";
  }
  document.getElementById("nameForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("confirmBtn");
    const status = document.getElementById("nameStatus");
    button.disabled = true;
    status.textContent = "";
    try {
      const result = await api("/api/users/me/confirm-name", { method: "POST", body: JSON.stringify({
        firstName: document.getElementById("firstName").value.trim(),
        lastName: document.getElementById("lastName").value.trim(),
      }) });
      if (!result.ok) {
        status.textContent = "Choose a name of at most 80 characters without an e-mail address, then try again.";
        return;
      }
      const updated = await result.json();
      window.authService.storeUser(updated.id, updated);
      window.location.replace("/settings/profile.html");
    } catch {
      status.textContent = "Your name could not be saved. Check your connection and try again.";
    } finally { button.disabled = false; }
  });
});
