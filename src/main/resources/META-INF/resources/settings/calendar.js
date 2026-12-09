document.addEventListener("DOMContentLoaded", async () => {
  const settings = window.settings;
  if (!await settings.ready()) return;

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
    status.textContent = active && !url ? "Subscription active" : "";
    input.value = url;
    field.hidden = !url;
    disable.hidden = !active;
    actions.hidden = false;
    manage.classList.toggle("primary", !active);
    manage.textContent = active ? "Replace link" : "Create link";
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
      status.textContent = "Could not load calendar settings.";
      manage.textContent = "Try again";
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
      settings.toast("Could not update the calendar link. Try again.", { error: true });
    } finally {
      for (const control of [manage, disable, copy]) settings.setBusy(control, false);
      focusTarget.focus();
    }
  }

  manage.addEventListener("click", async () => {
    if (!loaded) return load();
    if (active && !await settings.confirmDialog({
      title: "Replace the calendar link?",
      message: "The old link stops working. Subscribe again with the new link.",
      confirmLabel: "Replace link"
    })) return;
    await changeLink(manage, "POST");
  });

  disable.addEventListener("click", async () => {
    if (!await settings.confirmDialog({
      title: "Disable the calendar link?",
      message: "The link stops updating. Your calendar app may keep events it already fetched.",
      confirmLabel: "Disable link",
      danger: true
    })) return;
    await changeLink(disable, "DELETE");
  });

  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      settings.toast("Calendar link copied.");
    } catch {
      input.focus();
      input.select();
      settings.toast("Link selected. Copy it with your browser’s copy command.");
    }
  });

  await load();
});
