document.addEventListener("DOMContentLoaded", async () => {
  const settings = window.settings;
  if (!await settings.ready()) return;
  const i18n = window.partyhubI18n;
  const t = i18n.t;

  const endpoint = "/api/calendar/subscription";
  const status = document.getElementById("calendar-status");
  const actions = document.getElementById("calendar-actions");
  const field = document.getElementById("calendar-link-field");
  const input = document.getElementById("calendar-link");
  const manage = document.getElementById("calendar-manage");
  const disable = document.getElementById("calendar-disable");
  const copy = document.getElementById("calendar-copy");
  let active = false;
  let loaded = false;

  const setup = document.getElementById("calendar-setup");
  const mobile = window.matchMedia("(max-width: 600px)");
  let desktopSetupOpen = setup.open;
  if (mobile.matches) setup.open = true;
  mobile.addEventListener("change", ({ matches }) => {
    if (matches) desktopSetupOpen = setup.open;
    setup.open = matches || desktopSetupOpen;
  });

  function render(url = "") {
    if (active && !url) i18n.bind(status, "settings.calendar.active");
    else i18n.clear(status);
    input.value = url;
    field.hidden = !url;
    disable.hidden = !active;
    actions.hidden = false;
    manage.classList.toggle("primary", !active);
    i18n.bind(manage, active ? "settings.calendar.replaceLink" : "settings.overview.createLink");
  }

  async function load() {
    settings.setBusy(manage, true);
    try {
      const response = await settings.api(endpoint);
      if (!response.ok) throw new Error();
      ({ active } = await response.json());
      loaded = true;
      render();
    } catch {
      i18n.bind(status, "settings.calendar.loadFailed");
      i18n.bind(manage, "settings.calendar.tryAgain");
      actions.hidden = false;
    } finally {
      settings.setBusy(manage, false);
    }
  }

  async function changeLink(button, method) {
    for (const control of [manage, disable, copy]) settings.setBusy(control, true);
    let focusTarget = button;
    try {
      const response = await settings.api(endpoint, { method });
      if (!response.ok) throw new Error();
      const url = method === "POST" ? (await response.json()).url : "";
      active = Boolean(url);
      render(url);
      focusTarget = url ? copy : manage;
    } catch {
      settings.toast(t("settings.calendar.updateFailed"), { error: true });
    } finally {
      for (const control of [manage, disable, copy]) settings.setBusy(control, false);
      focusTarget.focus();
    }
  }

  manage.addEventListener("click", async () => {
    if (!loaded) return load();
    if (active && !await settings.confirmDialog({
      title: t("settings.calendar.replaceTitle"),
      message: t("settings.calendar.replaceMessage"),
      confirmLabel: t("settings.calendar.replaceLink")
    })) return;
    await changeLink(manage, "POST");
  });

  disable.addEventListener("click", async () => {
    if (!await settings.confirmDialog({
      title: t("settings.calendar.disableTitle"),
      message: t("settings.calendar.disableMessage"),
      confirmLabel: t("settings.overview.disableLink"),
      danger: true
    })) return;
    await changeLink(disable, "DELETE");
  });

  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      settings.toast(t("settings.calendar.copied"));
    } catch {
      input.focus();
      input.select();
      settings.toast(t("settings.calendar.selected"));
    }
  });

  await load();
});
