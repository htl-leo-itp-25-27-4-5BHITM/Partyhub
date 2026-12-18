/*
 * Target of the links in the e-mail change mails: #token=… confirms the new address,
 * #cancel=… ("This wasn't me") stops the change and leads to the password reset.
 * The token sits in the URL fragment so it never reaches server logs.
 */
// Opening a second link while this page is open only changes the hash; start over with it.
window.addEventListener("hashchange", () => window.location.reload());

document.addEventListener("DOMContentLoaded", async () => {
  await window.partyhubI18n.ready();
  const status = document.getElementById("confirmStatus");
  const actions = document.getElementById("confirmActions");
  const params = new URLSearchParams(window.location.hash.slice(1));
  const confirmToken = params.get("token");
  const cancelToken = params.get("cancel");
  history.replaceState(null, "", window.location.pathname);

  function show(key, kind, withActions = true) {
    window.partyhubI18n.bind(status, key);
    status.className = `status-box ${kind || ""}`;
    actions.hidden = !withActions;
  }

  // Server codes of a failed confirmation, as settings.emailConfirm.problems.<CODE> keys.
  const problem = (code, fallbackKey) => (["LINK_EXPIRED", "LINK_INVALID", "EMAIL_TAKEN", "TEMPORARY_ERROR"].includes(code)
    ? `settings.emailConfirm.problems.${code}` : fallbackKey);

  async function post(path, token) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    let body = null;
    try { body = await response.json(); } catch { body = null; }
    return { response, body };
  }

  if (!confirmToken && !cancelToken) {
    show("settings.emailConfirm.incomplete", "error");
    return;
  }

  try {
    if (confirmToken) {
      const { response, body } = await post("/api/email-change/confirm", confirmToken);
      if (response.ok) {
        document.getElementById("newLinkBtn").hidden = true;
        show("settings.emailConfirm.changed", "success");
      } else {
        if (body?.code === "EMAIL_READ_ONLY") {
          document.getElementById("newLinkBtn").hidden = true;
          show("settings.common.readOnly", "error");
        } else {
          show(problem(body?.code, "settings.emailConfirm.changeFailed"), "error");
        }
      }
      return;
    }
    const { response, body } = await post("/api/email-change/not-me", cancelToken);
    if (response.ok && body?.passwordResetUrl) {
      show("settings.emailConfirm.stopped", "success", false);
      setTimeout(() => window.location.replace(body.passwordResetUrl), 2500);
    } else if (response.ok) {
      document.getElementById("newLinkBtn").hidden = true;
      show("settings.email.cancelled", "success");
    } else {
      document.getElementById("newLinkBtn").hidden = true;
      show(problem(body?.code, "settings.emailConfirm.invalid"), "error");
    }
  } catch {
    show("settings.emailConfirm.unreachable", "error");
  }
});
