document.addEventListener("DOMContentLoaded", async () => {
  if (!await window.settings.ready()) return;

  const endpoint = "/api/integrations/google-calendar";
  const section = document.getElementById("google-calendar");
  const status = document.getElementById("google-calendar-status");
  const action = document.getElementById("google-calendar-action");
  const returning = location.hash === "#google-calendar-return";
  let connected = false;

  function render() {
    status.textContent = connected
      ? "New parties you join are added to your primary Google Calendar."
      : "Connect to automatically add the parties you join to your primary Google Calendar.";
    action.textContent = connected ? "Disconnect Google Calendar" : "Connect Google Calendar";
    action.hidden = false;
  }

  if (returning) {
    history.replaceState(null, "", location.pathname + location.search);
    try {
      const result = await window.settings.api(endpoint + "/complete", { method: "POST" });
      if (!result.ok) throw new Error();
      window.settings.toast("Google Calendar connected.");
    } catch {
      window.settings.toast("Could not connect Google Calendar. Try connecting again.", { error: true });
    }
  }

  try {
    const response = await window.settings.api(endpoint);
    if (!response.ok) return;
    const state = await response.json();
    if (!state.enabled) return;
    connected = state.connected;
    section.hidden = false;
    render();
    if (returning) section.scrollIntoView({ block: "nearest" });
  } catch {
    return;
  }

  action.addEventListener("click", async () => {
    window.settings.setBusy(action, true);
    try {
      if (connected) {
        const response = await window.settings.api(endpoint, { method: "DELETE" });
        if (!response.ok) throw new Error();
        connected = false;
        render();
        window.settings.toast("Disconnected. Existing calendar events remain in Google Calendar.");
      } else {
        const response = await window.settings.api(endpoint + "/connect", { method: "POST" });
        if (!response.ok) throw new Error();
        const { authorizationUrl } = await response.json();
        location.assign(authorizationUrl);
        return;
      }
    } catch {
      window.settings.toast("Could not update Google Calendar. Try again.", { error: true });
    }
    window.settings.setBusy(action, false);
  });
});
