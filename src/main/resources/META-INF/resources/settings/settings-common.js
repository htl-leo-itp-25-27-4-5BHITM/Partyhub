/* Shared helpers for the settings pages: auth gate, toast, confirm dialog, API errors, switches. */
(function () {
  let toastTimer = null;

  function toast(message, { error = false } = {}) {
    let element = document.querySelector(".settings-toast");
    if (!element) {
      element = document.createElement("div");
      element.className = "settings-toast";
      element.setAttribute("role", "status");
      element.setAttribute("aria-live", "polite");
      document.body.appendChild(element);
    }
    element.textContent = message;
    element.classList.toggle("error", error);
    element.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove("visible"), 3200);
  }

  /** Resolves true when the user confirms. Uses a native <dialog> so focus and Escape work. */
  function confirmDialog({ title, message, confirmLabel, cancelLabel, danger = false }) {
    const t = window.partyhubI18n.t;
    confirmLabel ??= t("common.ui.confirm");
    cancelLabel ??= t("common.ui.cancel");
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "settings-dialog";
      dialog.setAttribute("aria-labelledby", "settings-dialog-title");
      const heading = document.createElement("h2");
      heading.id = "settings-dialog-title";
      heading.textContent = title;
      const text = document.createElement("p");
      text.textContent = message;
      const actions = document.createElement("div");
      actions.className = "settings-actions";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "settings-btn";
      cancel.textContent = cancelLabel;
      const ok = document.createElement("button");
      ok.type = "button";
      ok.className = danger ? "settings-btn primary danger-confirm" : "settings-btn primary";
      ok.textContent = confirmLabel;
      actions.append(cancel, ok);
      dialog.append(heading, text, actions);
      document.body.appendChild(dialog);

      const close = (result) => {
        dialog.close();
        dialog.remove();
        resolve(result);
      };
      cancel.addEventListener("click", () => close(false));
      ok.addEventListener("click", () => close(true));
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        close(false);
      });
      dialog.showModal();
      cancel.focus();
    });
  }

  /**
   * The failure of a request as { text, code, field, body }: text is translated from the first
   * field code or the error code (error.* keys), else from fallbackKey.
   */
  async function readError(response, fallbackKey) {
    const i18n = window.partyhubI18n;
    try {
      const body = await response.json();
      const first = Array.isArray(body?.fields) ? body.fields[0] : null;
      const text = first?.code ? i18n.fieldErrorText(first.code) : i18n.errorText(body, fallbackKey);
      return { text, code: body?.code, field: body?.field ?? first?.field, body };
    } catch {
      return { text: i18n.t(fallbackKey) };
    }
  }

  async function api(url, options = {}) {
    const response = await window.authService.apiCall(url, options);
    return response;
  }

  /**
   * Optimistic switch: shows the new value at once, saves it, and on failure restores the old
   * value with an error toast. Changes on one switch are sent one after another.
   */
  function bindSwitch(input, save) {
    let queue = Promise.resolve();
    input.addEventListener("change", () => {
      const value = input.checked;
      queue = queue.then(async () => {
        try {
          await save(value);
        } catch (error) {
          input.checked = !value;
          input.dispatchEvent(new Event("rollback"));
          toast(window.partyhubI18n.errorText(error, "settings.common.saveFailed"), { error: true });
        }
      });
    });
  }

  function setBusy(button, busy) {
    button.disabled = busy;
    if (busy) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }

  /** Waits for a valid login (redirects to Keycloak otherwise) and returns the current user. */
  async function ready() {
    await window.partyhubI18n.ready();
    const ok = await window.requireAuth();
    if (!ok) return null;
    return window.authService.getCurrentUser();
  }

  // Only enable changes after the server has checked this account's links and credentials.
  async function capabilities() {
    try {
      const response = await api("/api/me/email-change/capabilities", { cache: "no-store" });
      if (!response.ok) return null;
      const data = await response.json();
      if (typeof data.googleManaged !== "boolean" || typeof data.canChangePassword !== "boolean"
          || typeof data.canChangeEmail !== "boolean") return null;
      return data;
    } catch {
      return null;
    }
  }

  window.settings = { capabilities, toast, confirmDialog, readError, api, bindSwitch, setBusy, ready };
})();
