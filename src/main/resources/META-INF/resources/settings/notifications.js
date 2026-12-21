/*
 * Notification settings. Every switch saves itself optimistically. While the master switch is
 * off the other switches are disabled but keep their values.
 */
document.addEventListener("DOMContentLoaded", async () => {
  if (!(await window.settings.ready())) return;

  // Setting keys per card; titles and hints are settings.notifications.switches.<key>.title/.hint.
  const groups = {
    masterCard: ["allEnabled"],
    channelCard: ["inAppEnabled", "emailEnabled"],
    categoryCard: ["partyInvites", "invitationResponses", "partyUpdates", "partyCancellations", "recommendedParties", "followEvents", "unfollows"],
  };
  const inputs = {};

  const response = await window.settings.api("/api/me/notification-settings");
  if (!response.ok) {
    window.settings.toast(window.partyhubI18n.t("settings.notifications.loadFailed"), { error: true });
    return;
  }
  const state = await response.json();

  function updateDisabled() {
    const masterOn = inputs.allEnabled.checked;
    Object.entries(inputs).forEach(([key, input]) => {
      if (key === "allEnabled") return;
      input.disabled = !masterOn || (key === "recommendedParties" && !inputs.emailEnabled.checked);
      input.closest(".switch-row").classList.toggle("disabled", input.disabled);
    });
  }

  Object.entries(groups).forEach(([cardId, rows]) => {
    const card = document.getElementById(cardId);
    rows.forEach((key) => {
      const row = document.createElement("div");
      row.className = "settings-row switch-row";
      const text = document.createElement("span");
      text.className = "row-text";
      const titleEl = document.createElement("span");
      titleEl.className = "row-title";
      titleEl.id = `label-${key}`;
      window.partyhubI18n.bind(titleEl, `settings.notifications.switches.${key}.title`);
      const hintEl = document.createElement("span");
      hintEl.className = "row-hint";
      hintEl.id = `hint-${key}`;
      window.partyhubI18n.bind(hintEl, `settings.notifications.switches.${key}.hint`);
      text.append(titleEl, hintEl);
      const wrap = document.createElement("span");
      wrap.className = "switch";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("role", "switch");
      input.setAttribute("aria-labelledby", titleEl.id);
      input.setAttribute("aria-describedby", hintEl.id);
      input.checked = key === "recommendedParties" ? state[key] === true : state[key] !== false;
      const track = document.createElement("span");
      track.className = "track";
      wrap.append(input, track);
      row.append(text, wrap);
      card.appendChild(row);
      inputs[key] = input;

      if (key === "allEnabled" || key === "emailEnabled") {
        input.addEventListener("change", updateDisabled);
        input.addEventListener("rollback", updateDisabled);
      }
      window.settings.bindSwitch(input, async (value) => {
        const result = await window.settings.api("/api/me/notification-settings", {
          method: "PUT",
          body: JSON.stringify({ [key]: value }),
        });
        if (!result.ok) throw new Error(`notification setting not saved (${result.status})`);
      });
    });
  });
  updateDisabled();
});
