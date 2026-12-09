document.addEventListener("DOMContentLoaded", async () => {
  const settings = window.settings;
  if (!await settings.ready()) return;

  const endpoint = "/api/calendar/subscription";
  const status = document.getElementById("calendar-status");
  const field = document.getElementById("calendar-link-field");
  const input = document.getElementById("calendar-link");
  const manage = document.getElementById("calendar-manage");
  const disable = document.getElementById("calendar-disable");
  const copy = document.getElementById("calendar-copy");
  let active = false;
  let loaded = false;

  function render(url = "") {
    status.textContent = url ? "Link created. Copy it now or create a replacement later."
      : active ? "A subscription link is active." : "No subscription link yet.";
    input.value = url;
    field.hidden = !url;
    copy.hidden = !url;
    disable.hidden = !active;
    manage.hidden = false;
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
      manage.hidden = false;
    } finally {
      settings.setBusy(manage, false);
    }
  }

  async function changeLink(button, method) {
    for (const control of [manage, disable, copy]) settings.setBusy(control, true);
    try {
      const response = await settings.api(endpoint, { method });
      if (!response.ok) throw new Error();
      const url = method === "POST" ? (await response.json()).url : "";
      active = Boolean(url);
      render(url);
    } catch {
      settings.toast("Could not update the calendar link. Try again.", { error: true });
    } finally {
      for (const control of [manage, disable, copy]) settings.setBusy(control, false);
      (button.hidden ? manage : button).focus();
    }
  }

  manage.addEventListener("click", async () => {
    if (!loaded) return load();
    if (active && !await settings.confirmDialog({
      title: "Replace the calendar link?",
      message: "The old link will stop updating. You’ll need to subscribe again with the new link.",
      confirmLabel: "Replace link"
    })) return;
    await changeLink(manage, "POST");
  });

  disable.addEventListener("click", async () => {
    if (!await settings.confirmDialog({
      title: "Disable the calendar link?",
      message: "The link will stop working. Your calendar app may still show events it already fetched.",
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
