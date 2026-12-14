(function () {
  let ready = false;
  let elements;
  const t = (key, options) => window.partyhubI18n.t(key, options);

  document.addEventListener("DOMContentLoaded", async () => {
    await window.partyhubI18n.ready();
    window.partyhubI18n.onChange(() => { if (ready) render(); });
    if (window.requireAuth && !(await window.requireAuth())) return;
    elements = {
      list: document.getElementById("draftsList"),
      empty: document.getElementById("draftsEmpty"),
      error: document.getElementById("draftsError"),
      errorMessage: document.getElementById("draftsErrorMessage"),
      status: document.getElementById("draftsStatus"),
    };
    document.getElementById("retryDrafts").addEventListener("click", render);
    ready = true;
    render();
  });

  window.addEventListener("storage", () => { if (ready) render(); });
  window.addEventListener("pageshow", () => { if (ready) render(); });

  function currentStore() {
    const userId = window.authService?.getCurrentUserId?.()
      ?? window.getCurrentUserId?.()
      ?? sessionStorage.getItem("loggedInUserId");
    if (!userId) throw new Error("Current account unavailable");
    return window.PartyDrafts.forUser(userId);
  }

  function showError(key) {
    window.partyhubI18n.bind(elements.errorMessage, key);
    elements.error.hidden = false;
    elements.empty.hidden = true;
  }

  function render() {
    elements.error.hidden = true;
    elements.status.textContent = "";
    try {
      const drafts = currentStore().list();
      const unreadable = drafts.unreadable || [];
      elements.list.replaceChildren(...drafts.map(makeRow), ...unreadable.map(makeUnreadableRow));
      elements.empty.hidden = drafts.length + unreadable.length > 0;
    } catch (error) {
      elements.list.replaceChildren();
      showError("addParty.drafts.loadFailed");
    }
  }

  function makeUnreadableRow(draft) {
    const row = document.createElement("li");
    row.className = "drafts-row";
    const label = document.createElement("span");
    label.textContent = t("addParty.drafts.unreadable");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "drafts-action drafts-delete";
    remove.textContent = t("addParty.drafts.delete");
    remove.setAttribute("aria-label", t("addParty.drafts.deleteUnreadable"));
    remove.addEventListener("click", () => {
      if (!window.confirm(t("addParty.drafts.confirmDeleteUnreadable"))) return;
      try {
        const removed = currentStore().removeUnreadable(draft.id);
        render();
        elements.status.textContent = t(removed ? "addParty.drafts.deleted" : "addParty.drafts.changed");
      } catch { showError("addParty.drafts.deleteFailed"); }
    });
    row.append(label, remove);
    return row;
  }

  function makeRow(draft) {
    const title = typeof draft.fields?.title === "string" && draft.fields.title.trim()
      ? draft.fields.title.trim() : t("addParty.drafts.untitled");
    const href = `/addParty/addParty.html?draft=${encodeURIComponent(draft.id)}`;
    const row = document.createElement("li");
    row.className = "drafts-row";
    const details = document.createElement("div");
    details.className = "drafts-details";
    const name = document.createElement("a");
    name.className = "drafts-title";
    name.href = href;
    name.textContent = title;
    details.append(name);

    const date = new Date(draft.updatedAt);
    if (!Number.isNaN(date.getTime())) {
      const updated = document.createElement("time");
      updated.className = "drafts-updated";
      updated.dateTime = date.toISOString();
      updated.textContent = t("addParty.drafts.edited", { date: window.partyhubFormat.dateTime(date) });
      details.append(updated);
    }

    const actions = document.createElement("div");
    actions.className = "drafts-row-actions";
    const resume = document.createElement("a");
    resume.className = "drafts-action";
    resume.href = href;
    resume.textContent = t("addParty.drafts.continue");
    resume.setAttribute("aria-label", t("addParty.drafts.continueNamed", { title }));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "drafts-action drafts-delete";
    remove.textContent = t("addParty.drafts.delete");
    remove.setAttribute("aria-label", t("addParty.drafts.deleteNamed", { title }));
    remove.addEventListener("click", () => {
      if (!window.confirm(t("addParty.drafts.confirmDelete", { title }))) return;
      try {
        currentStore().remove(draft.id);
        render();
        if (elements.error.hidden) elements.status.textContent = t("addParty.drafts.deleted");
      } catch (error) {
        showError("addParty.drafts.deleteFailed");
      }
    });
    actions.append(resume, remove);
    row.append(details, actions);
    return row;
  }
})();
