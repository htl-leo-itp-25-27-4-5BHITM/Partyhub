/* Edit profile in settings: dirty-aware saving, inline field errors and an unsaved-changes guard. */
document.addEventListener("DOMContentLoaded", async () => {
  if (!(await window.settings.ready())) return;
  const i18n = window.partyhubI18n;
  const t = i18n.t;

  const FIELDS = ["displayName", "distinctName", "phoneNumber", "biography", "gender", "birthDate"];
  const HANDLE = /^[A-Za-z0-9._]{3,30}$/;
  const form = document.getElementById("profileForm");
  const saveBtn = document.getElementById("saveBtn");
  const status = document.getElementById("formStatus");
  const picture = document.getElementById("pictureImg");
  const pictureInput = document.getElementById("pictureInput");
  const pictureRemove = document.getElementById("pictureRemove");
  const input = (id) => document.getElementById(id);

  window.settings.capabilities().then((access) => {
    const hint = input("email-hint");
    if (!access?.canChangeEmail) {
      hint.replaceChildren();
      i18n.bind(hint, access?.googleManaged ? "settings.common.googleEmail" : "settings.common.readOnly");
    }
    hint.hidden = false;
  });

  let saved = {};
  let user = null;

  function values() {
    return Object.fromEntries(FIELDS.map((id) => [id, input(id).value.trim()]));
  }

  function isDirty() {
    const now = values();
    return FIELDS.some((id) => now[id] !== saved[id]);
  }

  function showStatus(message, kind) {
    status.textContent = message || "";
    status.className = `status-box ${kind || ""}`;
    status.hidden = !message;
  }

  function setError(id, message) {
    const element = input(id);
    const error = document.getElementById(`${id}-error`);
    if (error) error.textContent = message || "";
    if (message) element.setAttribute("aria-invalid", "true");
    else element.removeAttribute("aria-invalid");
  }

  function validate() {
    const now = values();
    let ok = true;
    FIELDS.forEach((id) => setError(id, ""));
    if (!now.displayName) {
      setError("displayName", t("settings.profile.errors.displayName"));
      ok = false;
    }
    // Older handles stay valid until they are changed.
    if (now.distinctName !== saved.distinctName && !HANDLE.test(now.distinctName)) {
      setError("distinctName", t("settings.profile.errors.handle"));
      ok = false;
    }
    if (/<[^>]+>/.test(now.biography)) {
      setError("biography", t("settings.profile.errors.biographyHtml"));
      ok = false;
    }
    if (now.birthDate && new Date(now.birthDate) >= new Date(new Date().toDateString())) {
      setError("birthDate", t("settings.profile.errors.birthDate"));
      ok = false;
    }
    return ok;
  }

  function refreshSave() {
    saveBtn.disabled = !isDirty();
  }

  function fill(profile) {
    user = profile;
    input("displayName").value = profile.displayName || "";
    input("distinctName").value = profile.distinctName || "";
    input("email").value = profile.email || "";
    input("phoneNumber").value = profile.phoneNumber || "";
    input("biography").value = profile.biography || "";
    input("gender").value = profile.gender || "";
    input("birthDate").value = profile.birthDate || "";
    input("birthDate").max = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    saved = values();
    refreshSave();
  }

  async function loadPicture() {
    picture.onerror = () => { picture.onerror = null; picture.src = "/images/default_profile-picture.svg"; };
    picture.src = `/api/users/${user.id}/profile-picture?variant=preview&v=${Date.now()}`;
    try {
      const response = await window.settings.api(`/api/users/${user.id}/profile-picture-filename`);
      const data = await response.json();
      pictureRemove.hidden = !data.filename;
    } catch {
      pictureRemove.hidden = true;
    }
  }

  const response = await window.settings.api("/api/users/me");
  if (!response.ok) {
    showStatus(t("settings.profile.loadFailed"), "error");
    return;
  }
  fill(await response.json());
  loadPicture();

  form.addEventListener("input", () => {
    refreshSave();
    showStatus("");
  });
  form.addEventListener("change", refreshSave);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!isDirty() || !validate()) return;
    const now = values();
    window.settings.setBusy(saveBtn, true);
    i18n.bind(saveBtn, "settings.profile.saving");
    try {
      const result = await window.settings.api(`/api/users/${user.id}`, {
        method: "PUT",
        body: JSON.stringify({
          displayName: now.displayName,
          distinctName: now.distinctName,
          phoneNumber: now.phoneNumber || null,
          biography: now.biography,
          gender: now.gender || null,
          birthDate: now.birthDate || null,
        }),
      });
      if (!result.ok) {
        const problem = await window.settings.readError(result, "settings.profile.saveFailed");
        if (problem.field && input(problem.field)) setError(problem.field, problem.text);
        else if (result.status === 400 && now.birthDate) setError("birthDate", t("settings.profile.errors.birthDate"));
        showStatus(problem.field ? t("settings.profile.checkField") : problem.text, "error");
        return;
      }
      const updated = await result.json();
      fill(updated);
      // Keep the cached user of this tab in sync with the new profile.
      window.authService.storeUser(updated.id, { ...window.authService.getUserInfo(), ...updated });
      showStatus(t("settings.profile.saved"), "success");
    } catch {
      showStatus(t("settings.profile.saveOffline"), "error");
    } finally {
      window.settings.setBusy(saveBtn, false);
      i18n.bind(saveBtn, "settings.profile.saveChanges");
      refreshSave();
    }
  });

  pictureInput.addEventListener("change", async () => {
    const file = pictureInput.files[0];
    pictureInput.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/gif", "image/webp"].includes(file.type)) {
      window.settings.toast(t("settings.profile.pictureType"), { error: true });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      window.settings.toast(t("settings.profile.pictureSize", { max: window.partyhubFormat.number(5) }), { error: true });
      return;
    }
    const data = new FormData();
    data.append("file", file);
    const result = await window.settings.api(`/api/users/${user.id}/upload-profile-picture`, { method: "POST", body: data });
    if (!result.ok) {
      const problem = await window.settings.readError(result, "settings.profile.pictureFailed");
      window.settings.toast(problem.text, { error: true });
      return;
    }
    window.settings.toast(t("settings.profile.pictureUpdated"));
    loadPicture();
  });

  pictureRemove.addEventListener("click", async () => {
    const confirmed = await window.settings.confirmDialog({
      title: t("settings.profile.removeTitle"),
      message: t("settings.profile.removeMessage"),
      confirmLabel: t("settings.profile.remove"),
      danger: true,
    });
    if (!confirmed) return;
    const result = await window.settings.api(`/api/users/${user.id}/profile-picture`, { method: "DELETE" });
    if (!result.ok) {
      window.settings.toast(t("settings.profile.removeFailed"), { error: true });
      return;
    }
    window.settings.toast(t("settings.profile.pictureRemoved"));
    loadPicture();
  });

  // Unsaved changes: ask before leaving through the back button, a link or closing the tab.
  window.addEventListener("beforeunload", (event) => {
    if (isDirty()) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  document.querySelectorAll("a[href]").forEach((link) => link.addEventListener("click", async (event) => {
    if (!isDirty() || link.target === "_blank") return;
    event.preventDefault();
    const leave = await window.settings.confirmDialog({
      title: t("settings.profile.discardTitle"),
      message: t("settings.profile.discardMessage"),
      confirmLabel: t("settings.profile.discard"),
      cancelLabel: t("settings.profile.keepEditing"),
      danger: true,
    });
    if (leave) {
      saved = values();
      window.location.href = link.href;
    }
  }));
});
