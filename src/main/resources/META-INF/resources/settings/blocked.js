/* The caller's blocked accounts with unblock (after confirmation). */
document.addEventListener("DOMContentLoaded", async () => {
  if (!(await window.settings.ready())) return;
  const t = window.partyhubI18n.t;
  const list = document.getElementById("blockedList");

  function empty() {
    list.replaceChildren();
    const message = document.createElement("p");
    message.className = "empty-state";
    window.partyhubI18n.bind(message, "settings.blocked.empty");
    list.appendChild(message);
  }

  function row(person) {
    const item = document.createElement("div");
    item.className = "settings-row person-row";
    const avatar = document.createElement("img");
    avatar.src = `/api/users/${person.id}/profile-picture?variant=preview`;
    avatar.alt = "";
    avatar.width = 40;
    avatar.height = 40;
    avatar.onerror = () => { avatar.onerror = null; avatar.src = "/images/default_profile-picture.svg"; };
    const text = document.createElement("span");
    text.className = "row-text";
    const name = document.createElement("span");
    name.className = "row-title";
    name.textContent = person.displayName || person.distinctName;
    const handle = document.createElement("span");
    handle.className = "row-hint";
    handle.textContent = `@${person.distinctName}`;
    text.append(name, handle);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "settings-btn";
    window.partyhubI18n.bind(button, "settings.blocked.unblock");
    window.partyhubI18n.bindAttr(button, "aria-label", "settings.blocked.unblockNamed", { name: name.textContent });
    button.addEventListener("click", async () => {
      const confirmed = await window.settings.confirmDialog({
        title: t("settings.blocked.confirmTitle", { name: name.textContent }),
        message: t("settings.blocked.confirmMessage"),
        confirmLabel: t("settings.blocked.unblock"),
      });
      if (!confirmed) return;
      window.settings.setBusy(button, true);
      const response = await window.settings.api(`/api/me/blocks/${person.id}`, { method: "DELETE" });
      if (!response.ok) {
        window.settings.setBusy(button, false);
        window.settings.toast(t("settings.blocked.unblockFailed"), { error: true });
        return;
      }
      item.remove();
      if (!list.querySelector(".person-row")) empty();
      window.settings.toast(t("settings.blocked.unblocked", { name: name.textContent }));
    });
    item.append(avatar, text, button);
    return item;
  }

  const response = await window.settings.api("/api/me/blocks");
  if (!response.ok) {
    window.settings.toast(t("settings.blocked.loadFailed"), { error: true });
    return;
  }
  const people = await response.json();
  if (!people.length) empty();
  else list.replaceChildren(...people.map(row));
});
