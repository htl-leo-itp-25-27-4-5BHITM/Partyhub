/*
 * E-mail change. The backend needs a fresh password confirmation, so on REAUTH_REQUIRED the page
 * sends the user through the Keycloak password prompt and resubmits the address afterwards.
 */
document.addEventListener("DOMContentLoaded", async () => {
  const user = await window.settings.ready();
  if (!user) return;
  const i18n = window.partyhubI18n;
  const t = i18n.t;

  const RESUME_KEY = "partyhub_email_change_input";
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const form = document.getElementById("emailForm");
  const input = document.getElementById("newEmail");
  const error = document.getElementById("newEmail-error");
  const status = document.getElementById("emailStatus");
  const submitBtn = document.getElementById("submitBtn");
  const pendingSection = document.getElementById("pendingSection");
  // Server codes with their own text (settings.email.problems.<CODE>); others use readError().
  const PROBLEMS = ["SAME_EMAIL", "EMAIL_TAKEN", "RATE_LIMITED", "TEMPORARY_ERROR", "NO_PENDING_CHANGE"];
  const problemText = (problem) => {
    if (problem.code === "EMAIL_READ_ONLY") return t("settings.common.readOnly");
    return PROBLEMS.includes(problem.code) ? t(`settings.email.problems.${problem.code}`) : problem.text;
  };

  async function loadCurrentEmail() {
    const response = await window.settings.api("/api/users/me");
    const me = response.ok ? await response.json() : user;
    const current = document.getElementById("currentEmail");
    if (me.email) current.textContent = me.email;
    else i18n.bind(current, "settings.common.noEmail");
    return response.ok ? me.id : null;
  }
  const accountId = loadCurrentEmail().catch(() => null);

  function showStatus(message, kind) {
    status.textContent = message || "";
    status.className = `status-box ${kind || ""}`;
    status.hidden = !message;
  }

  function setFieldError(message) {
    error.textContent = message || "";
    if (message) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  }

  function showPending(pending) {
    pendingSection.hidden = !pending?.pending;
    if (!pending?.pending) return;
    document.getElementById("pendingEmail").textContent = pending.newEmail;
    const expires = new Date(pending.expiresAt);
    i18n.bind(document.getElementById("pendingExpiry"), "settings.email.validUntil", {
      date: window.partyhubFormat.dateTime(expires, { dateStyle: "medium", timeStyle: "short" }),
    });
  }

  async function loadPending() {
    const response = await window.settings.api("/api/me/email-change");
    if (response.ok) showPending(await response.json());
  }

  async function submit(newEmail) {
    setFieldError("");
    showStatus("");
    if (!EMAIL.test(newEmail)) {
      setFieldError(t("settings.email.invalid"));
      input.focus();
      return;
    }
    window.settings.setBusy(submitBtn, true);
    try {
      const response = await window.settings.api("/api/me/email-change", {
        method: "POST",
        body: JSON.stringify({ newEmail }),
      });
      if (response.status === 201) {
        sessionStorage.removeItem(RESUME_KEY);
        const pending = await response.json();
        showPending(pending);
        form.reset();
        showStatus(t("settings.email.sent", { email: pending.newEmail }), "success");
        return;
      }
      const problem = await window.settings.readError(response, "settings.email.changeFailed");
      if (problem.code === "REAUTH_REQUIRED") {
        // Keycloak asks for the current password, then returns here and we resubmit.
        sessionStorage.setItem(RESUME_KEY, JSON.stringify({ userId: await accountId, newEmail }));
        await window.authService.login({ redirectTo: "/settings/email.html?resume=1", prompt: "login", maxAge: 0 });
        return;
      }
      sessionStorage.removeItem(RESUME_KEY);
      const message = problemText(problem);
      if (problem.field === "newEmail" || response.status === 400) setFieldError(message);
      else showStatus(message, "error");
    } catch {
      showStatus(t("settings.email.changeOffline"), "error");
    } finally {
      window.settings.setBusy(submitBtn, false);
    }
  }

  const access = await window.settings.capabilities();
  if (!access?.canChangeEmail) {
    sessionStorage.removeItem(RESUME_KEY);
    const hint = document.getElementById("emailHint");
    i18n.bind(hint, access?.googleManaged ? "settings.common.googleEmail" : "settings.common.readOnly");
    hint.hidden = false;
  } else {
    document.getElementById("emailActions").hidden = false;
    document.getElementById("resendBtn").hidden = false;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (access?.canChangeEmail) submit(input.value.trim());
  });

  document.getElementById("resendBtn").addEventListener("click", async (event) => {
    if (!access?.canChangeEmail) return;
    const button = event.currentTarget;
    window.settings.setBusy(button, true);
    try {
      const response = await window.settings.api("/api/me/email-change/resend", { method: "POST" });
      if (response.ok) {
        showPending(await response.json());
        window.settings.toast(t("settings.email.resent"));
      } else {
        const problem = await window.settings.readError(response, "settings.email.resendFailed");
        window.settings.toast(problemText(problem), { error: true });
        loadPending();
      }
    } finally {
      window.settings.setBusy(button, false);
    }
  });

  document.getElementById("cancelBtn").addEventListener("click", async () => {
    const confirmed = await window.settings.confirmDialog({
      title: t("settings.email.cancelTitle"),
      message: t("settings.email.cancelMessage"),
      confirmLabel: t("settings.email.cancelChange"),
      cancelLabel: t("settings.email.keepIt"),
    });
    if (!confirmed) return;
    const response = await window.settings.api("/api/me/email-change", { method: "DELETE" });
    if (response.ok) {
      showPending(null);
      showStatus("");
      window.settings.toast(t("settings.email.cancelled"));
    } else {
      window.settings.toast(t("settings.email.cancelFailed"), { error: true });
    }
  });

  await loadPending();
  const resume = new URLSearchParams(window.location.search).get("resume");
  const stored = sessionStorage.getItem(RESUME_KEY);
  sessionStorage.removeItem(RESUME_KEY);
  if (resume === "1") {
    history.replaceState(null, "", "/settings/email.html");
    if (!access?.canChangeEmail || !stored) return;
    let pending;
    try {
      pending = JSON.parse(stored);
    } catch {
      return; // Old, unbound requests must be entered again.
    }
    const currentId = await accountId;
    if (currentId == null || pending?.userId !== currentId || typeof pending.newEmail !== "string") return;
    input.value = pending.newEmail;
    submit(pending.newEmail);
  }
});
