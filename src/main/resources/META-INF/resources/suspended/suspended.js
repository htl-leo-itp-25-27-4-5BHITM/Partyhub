// Suspension page: the only page a suspended account can use. Calls only /api/account/suspension and the appeal
// endpoints of /api/support; text via textContent.
(function () {
  const $ = (id) => document.getElementById(id);
  const i18n = () => window.partyhubI18n;
  const t = (key, options) => i18n()?.t(key, options) ?? key;
  let shown = null;
  let appeal = undefined; // undefined: not loaded; null: none sent yet
  let sending = false; // a message is on its way; the refresh waits
  let renders = 0; // a refresh that started before the appeal was shown again is out of date

  // The API HTML-encodes the admin's message and party titles; decode them and only ever insert them as text.
  function decode(value) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = value ?? "";
    return textarea.value;
  }

  const MAX_TIMER_MS = 6 * 60 * 60 * 1000; // Browsers cannot time more than about 24 days; long waits are split.
  const RETRY_MS = 30 * 1000;
  let timer = null;

  document.addEventListener("DOMContentLoaded", async () => {
    $("logoutButton").addEventListener("click", () => window.authService.logout());
    $("appealForm").addEventListener("submit", sendAppeal);

    await i18n()?.ready();
    i18n()?.onChange(() => {
      if (shown) render(shown);
      if (appeal !== undefined) renderAppeal(true);
    });
    const signedIn = await window.authService.init({ requireLogin: true, redirectTo: "/suspended/suspended.html" });
    if (!signedIn) return;

    try {
      show(await load());
    } catch (error) {
      i18n()?.bind($("suspendedLead"), "auth.suspended.loadFailed");
      return;
    }
    // The team's answers appear while the page is open.
    window.partyhubTicketRefresh({
      active: () => appeal != null && !sending,
      refresh: async () => {
        const before = renders;
        const response = await window.authService.apiCall("/api/support/appeal", { authRequired: true });
        if (!response.ok) return;
        const data = await response.json();
        if (renders !== before || sending || !data.suspended || !data.appeal) return;
        if (window.partyhubTicketVersion(data.appeal) !== window.partyhubTicketVersion(appeal)) {
          appeal = data.appeal;
          renderAppeal();
        }
      },
    });
    // Timers pause while a device sleeps, so also check when the page is looked at again.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && timer !== null) refresh();
    });
  });

  /** Translated enum value, or the server's English label for values this app does not know. */
  function label(enumName, value, fallback) {
    return i18n()?.exists(`enum.${enumName}.${value}`) ? t(`enum.${enumName}.${value}`) : fallback;
  }

  /** "7 days" or "5 minutes" in the reader's language. */
  function lengthText(s) {
    if (s.duration === "CUSTOM" && i18n()?.exists(`enum.suspensionCustom.${s.customUnit}_other`)) {
      return t(`enum.suspensionCustom.${s.customUnit}`, { count: s.customAmount, amount: window.partyhubFormat.number(s.customAmount) });
    }
    return label("suspensionDuration", s.duration, s.durationLabel);
  }

  async function load() {
    const response = await window.authService.apiCall("/api/account/suspension", { authRequired: true });
    if (!response.ok) throw new Error();
    return response.json();
  }

  function show(s) {
    render(s);
    if (s.suspended) loadAppeal();
    clearTimeout(timer);
    timer = null;
    // The server says how long is left, so the device's clock and time zone do not matter.
    if (s.suspended && s.remainingSeconds) waitFor(s.remainingSeconds * 1000);
  }

  function waitFor(ms) {
    clearTimeout(timer);
    const step = Math.min(ms, MAX_TIMER_MS);
    timer = setTimeout(refresh, step);
  }

  /** Asks again: shows the end of the suspension, or the new end when an admin changed it. */
  async function refresh() {
    try {
      show(await load());
    } catch (error) {
      waitFor(RETRY_MS);
    }
  }

  function render(s) {
    shown = s;
    if (!s.suspended) {
      // Lifted or ended: the account works again.
      const title = document.querySelector("title");
      title?.removeAttribute("data-i18n");
      document.title = "PartyHub";
      i18n()?.bind($("suspendedTitle"), "auth.suspended.activeTitle");
      i18n()?.bind($("suspendedLead"), "auth.suspended.activeLead");
      ["suspendedDetails", "suspendedMessageBox", "suspendedParties", "appealBox"].forEach((id) => { $(id).hidden = true; });
      $("backToApp").hidden = false;
      return;
    }

    $("suspendedLead").removeAttribute("data-i18n");
    $("suspendedLead").textContent = s.permanent
      ? t("auth.suspended.leadPermanent")
      : t("auth.suspended.leadFor", { duration: lengthText(s) });
    $("suspendedReason").textContent = label("reportCategory", s.category, s.categoryLabel);
    $("suspendedUntil").textContent = s.permanent || !s.endsAt ? t("auth.suspended.noEndDate") : formatDate(s.endsAt);
    $("suspendedDetails").hidden = false;

    if (s.message) {
      $("suspendedMessage").textContent = decode(s.message);
      $("suspendedMessageBox").hidden = false;
    }

    if (Array.isArray(s.canceledParties) && s.canceledParties.length) {
      $("suspendedPartyList").replaceChildren(...s.canceledParties.map((party) => {
        const item = document.createElement("li");
        item.textContent = party.startsAt && party.startsAt !== "null"
          ? t("auth.suspended.partyWithDate", { party: decode(party.title), date: formatDate(party.startsAt) })
          : decode(party.title);
        return item;
      }));
      $("suspendedParties").hidden = false;
    }
  }

  // ---------- appeal ----------

  async function loadAppeal() {
    try {
      const response = await window.authService.apiCall("/api/support/appeal", { authRequired: true });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!data.suspended) return;
      appeal = data.appeal;
      renderAppeal();
    } catch (error) {
      // The suspension details stay visible; the appeal is tried again on the next refresh.
      $("appealBox").hidden = false;
      $("appealForm").hidden = true;
      $("appealStatus").hidden = false;
      i18n()?.bind($("appealStatus"), "auth.suspended.appeal.loadFailed");
    }
  }

  function renderAppeal(force = false) {
    renders += 1;
    $("appealBox").hidden = false;
    $("appealError").textContent = "";
    const sent = appeal != null;
    $("appealIntro").hidden = sent;
    $("appealStatus").hidden = !sent;
    $("appealProgress").hidden = !sent;
    if (sent) $("appealProgress").replaceChildren(window.partyhubTicketProgress(appeal.status));
    $("appealConversation").hidden = !sent;
    $("appealForm").hidden = sent && !appeal.canWrite;
    i18n()?.bind($("appealLabel"), sent ? "auth.suspended.appeal.reply" : "auth.suspended.appeal.message");
    i18n()?.bind($("appealSend"), sent ? "auth.suspended.appeal.sendReply" : "auth.suspended.appeal.send");
    if (!sent) return;
    $("appealStatus").removeAttribute("data-i18n");
    const status = label("ticketStatus", appeal.status, appeal.status);
    $("appealStatus").textContent = appeal.status === "CLOSED"
      ? t("auth.suspended.appeal.closedNote") : t("auth.suspended.appeal.status", { status });
    window.partyhubConversation($("appealConversation"), appeal.id, appeal.conversation, (message) => {
      const item = document.createElement("li");
      item.className = message.fromTeam ? "from-team" : "from-user";
      const author = document.createElement("p");
      author.className = "appeal-author";
      author.textContent = `${t(message.fromTeam ? "auth.suspended.appeal.team" : "auth.suspended.appeal.you")} · ${formatDate(message.createdAt)}`;
      const body = document.createElement("p");
      body.className = "appeal-body";
      body.textContent = decode(message.body);
      item.append(author, body);
      return item;
    }, force);
  }

  async function sendAppeal(event) {
    event.preventDefault();
    const field = $("appealMessage");
    if (!field.value.trim()) {
      $("appealError").textContent = i18n()?.fieldErrorText("not_blank") ?? "";
      field.setAttribute("aria-invalid", "true");
      field.focus();
      return;
    }
    field.removeAttribute("aria-invalid");
    const button = $("appealSend");
    button.disabled = true;
    sending = true;
    try {
      const url = appeal ? `/api/support/tickets/${appeal.id}/messages` : "/api/support/appeal";
      const response = await window.authService.apiCall(url, {
        method: "POST",
        authRequired: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: field.value }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const first = Array.isArray(body?.fields) ? body.fields[0] : null;
        $("appealError").textContent = first?.code ? i18n()?.fieldErrorText(first.code)
          : i18n()?.errorText(body, "auth.suspended.appeal.sendFailed");
        if (response.status === 409) await loadAppeal();
        return;
      }
      field.value = "";
      appeal = body;
      renderAppeal();
      $("appealError").textContent = "";
      $("appealStatus").textContent = `${t("auth.suspended.appeal.sent")} ${$("appealStatus").textContent}`;
    } catch (error) {
      $("appealError").textContent = t("auth.suspended.appeal.sendFailed");
    } finally {
      sending = false;
      button.disabled = false;
    }
  }

  function formatDate(value) {
    const date = new Date(value);
    return isNaN(date) ? value : window.partyhubFormat.dateTime(date, { dateStyle: "long", timeStyle: "short" });
  }
})();
