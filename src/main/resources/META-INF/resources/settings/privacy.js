/* Private / public account. Going public first explains that open requests will be accepted. */
document.addEventListener("DOMContentLoaded", async () => {
  if (!(await window.settings.ready())) return;
  const i18n = window.partyhubI18n;
  const t = i18n.t;

  const toggle = document.getElementById("privateSwitch");
  const requestsRow = document.getElementById("requestsRow");
  const requestsLabel = document.getElementById("requestsLabel");

  function show(state) {
    toggle.checked = state.isPrivate;
    requestsRow.hidden = !state.pendingRequests;
    i18n.bind(requestsLabel, "settings.privacy.requests", {
      count: state.pendingRequests, amount: window.partyhubFormat.number(state.pendingRequests || 0),
    });
  }

  async function load() {
    const response = await window.settings.api("/api/me/privacy");
    if (!response.ok) throw new Error(`privacy setting not loaded (${response.status})`);
    const state = await response.json();
    show(state);
    return state;
  }

  let state;
  try {
    state = await load();
  } catch {
    window.settings.toast(t("settings.privacy.loadFailed"), { error: true });
    return;
  }

  async function send(body) {
    return window.settings.api("/api/me/privacy", { method: "PUT", body: JSON.stringify(body) });
  }

  toggle.addEventListener("change", async () => {
    const makePrivate = toggle.checked;
    let body = { isPrivate: makePrivate };
    if (!makePrivate && state.pendingRequests > 0) {
      const count = state.pendingRequests;
      const confirmed = await window.settings.confirmDialog({
        title: t("settings.privacy.publicTitle"),
        message: t("settings.privacy.publicMessage", { count, amount: window.partyhubFormat.number(count) }),
        confirmLabel: t("settings.privacy.makePublic"),
      });
      if (!confirmed) {
        toggle.checked = true;
        return;
      }
      body = { isPrivate: false, acceptPendingRequests: true };
    }
    toggle.disabled = true;
    try {
      let response = await send(body);
      if (response.status === 409) {
        // A request arrived meanwhile; confirm again with the new count.
        state = await load();
        toggle.checked = true;
        window.settings.toast(t("settings.privacy.newRequests"), { error: true });
        return;
      }
      if (!response.ok) throw new Error();
      state = await response.json();
      show(state);
      window.settings.toast(t(state.isPrivate ? "settings.privacy.nowPrivate" : "settings.privacy.nowPublic"));
    } catch {
      toggle.checked = !makePrivate;
      window.settings.toast(t("settings.privacy.saveFailed"), { error: true });
    } finally {
      toggle.disabled = false;
    }
  });
});
