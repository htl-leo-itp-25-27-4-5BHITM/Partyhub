document.addEventListener("DOMContentLoaded", async () => {
  const firstName = document.getElementById("firstName");
  const lastName = document.getElementById("lastName");
  const username = document.getElementById("distinctName");
  const editedNames = new Set();
  let usernameEdited = false;
  let fallbackUsername = "";

  function suggestUsername() {
    if (usernameEdited) return;
    const name = [firstName.value, lastName.value].filter(part => !part.includes("@")).join(" ");
    const suggestion = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "").slice(0, 30).replace(/\.$/, "");
    username.value = suggestion.length >= 3 ? suggestion : fallbackUsername;
  }

  for (const field of [firstName, lastName]) {
    field.addEventListener("input", () => {
      editedNames.add(field);
      suggestUsername();
    });
  }
  username.addEventListener("input", () => { usernameEdited = true; });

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
  fallbackUsername = profile.distinctName || "";
  suggestUsername();
  document.getElementById("nameForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("confirmBtn");
    const status = document.getElementById("nameStatus");
    button.disabled = true;
    status.textContent = "";
    try {
      const result = await api("/api/users/me/confirm-name", { method: "POST", body: JSON.stringify({
        firstName: firstName.value.trim(),
        distinctName: username.value.trim(),
        lastName: lastName.value.trim(),
      }) });
      if (!result.ok) {
        const error = await result.json().catch(() => ({}));
        status.textContent = error.field === "distinctName"
          ? (result.status === 409 ? "That username is taken. Choose another." : "Use 3–30 letters, numbers, dots or underscores for your username.")
          : "Choose a name of at most 80 characters without an e-mail address, then try again.";
        return;
      }
      const updated = await result.json();
      window.authService.storeUser(updated.id, updated);
      window.location.replace("/settings/profile.html");
    } catch {
      status.textContent = "Your name could not be saved. Check your connection and try again.";
    } finally { button.disabled = false; }
  });

  // Prefill only fields the user hasn't edited while the suggestions were loading.
  const response = await api("/api/users/me/name-suggestions").catch(() => null);
  if (response?.ok) {
    const suggestions = await response.json();
    if (!editedNames.has(firstName)) firstName.value = suggestions.firstName || "";
    if (!editedNames.has(lastName)) lastName.value = suggestions.lastName || "";
    suggestUsername();
  }
});
