/* Help & support: the user's tickets, a form for a new one and the conversation of one ticket.
   The API HTML-encodes text; it is decoded and only ever inserted as text. */
document.addEventListener("DOMContentLoaded", async () => {
  if (!(await window.settings.ready())) return;
  const i18n = window.partyhubI18n;
  const t = i18n.t;
  const $ = (id) => document.getElementById(id);
  const CATEGORIES = ["QUESTION", "PROBLEM", "ACCOUNT", "OTHER"];
  const MAX = 2000;
  let shown = null; // the ticket in the detail view
  let writing = false; // a reply or closing is on its way; the refresh waits
  let renders = 0; // a refresh that started before the ticket was shown again is out of date
  let request = 0; // only the newest answer may fill the page

  function decode(value) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = value ?? "";
    return textarea.value;
  }

  const enumLabel = (name, value) => (i18n.exists(`enum.${name}.${value}`) ? t(`enum.${name}.${value}`) : value);
  const subjectOf = (ticket) => (ticket.subject ? decode(ticket.subject) : t("settings.support.appealSubject"));
  const when = (value) => (value ? window.partyhubFormat.dateTime(value) : "");

  // ---------- views ----------

  function view(name) {
    $("supportOverview").hidden = name !== "list";
    $("newTicketSection").hidden = name !== "new";
    $("ticketSection").hidden = name !== "ticket";
  }

  /** Changes the address so reload and the browser's back button keep the view. */
  function go(query, push = true) {
    const url = `/settings/support.html${query ? `?${query}` : ""}`;
    if (push) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
    route();
  }

  function route() {
    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get("ticket"));
    if (Number.isInteger(id) && id > 0) return showTicket(id);
    if (params.has("new")) return showForm();
    return showList();
  }

  window.addEventListener("popstate", route);
  $("supportBack").addEventListener("click", (event) => {
    if (!$("supportOverview").hidden) return; // the list goes back to the settings
    event.preventDefault();
    go("");
  });

  // ---------- list ----------

  async function showList() {
    view("list");
    const current = ++request;
    const list = $("ticketList");
    try {
      const response = await window.settings.api("/api/support/tickets", { authRequired: true });
      if (!response.ok) throw await window.settings.readError(response, "settings.support.loadFailed");
      const tickets = await response.json();
      if (current !== request) return;
      list.replaceChildren(...(tickets.length ? tickets.map(row) : [empty()]));
    } catch (error) {
      if (current !== request) return;
      list.replaceChildren(empty());
      window.settings.toast(error?.text ?? t("settings.support.loadFailed"), { error: true });
    }
  }

  function empty() {
    const message = document.createElement("p");
    message.className = "empty-state";
    message.textContent = t("settings.support.empty");
    return message;
  }

  function row(ticket) {
    const item = document.createElement("a");
    item.className = "settings-row support-row";
    item.href = `/settings/support.html?ticket=${ticket.id}`;
    item.addEventListener("click", (event) => {
      event.preventDefault();
      go(`ticket=${ticket.id}`);
    });
    const text = document.createElement("span");
    text.className = "row-text";
    const title = document.createElement("span");
    title.className = "row-title";
    title.textContent = subjectOf(ticket);
    const hint = document.createElement("span");
    hint.className = "row-hint";
    hint.textContent = [enumLabel("supportCategory", ticket.category),
      t("settings.support.messages", { count: ticket.messages, amount: window.partyhubFormat.number(ticket.messages) }),
      t("settings.support.lastActivity", { time: when(ticket.lastActivityAt) })].join(" · ");
    text.append(title, hint);
    item.append(text, statusChip(ticket.status));
    return item;
  }

  function statusChip(status) {
    const chip = document.createElement("span");
    chip.className = "support-status";
    chip.dataset.status = status;
    chip.textContent = enumLabel("ticketStatus", status);
    return chip;
  }

  // ---------- new ticket ----------

  function fillCategories() {
    const select = $("ticketCategory");
    const value = select.value;
    select.replaceChildren(...CATEGORIES.map((category) => {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = enumLabel("supportCategory", category);
      return option;
    }));
    if (value) select.value = value;
  }

  function showForm() {
    request++;
    view("new");
    fillCategories();
    counter($("ticketMessage"), $("ticketMessageCount"));
    $("ticketSubject").focus();
  }

  function counter(textarea, output) {
    output.textContent = t("settings.support.remaining", { count: MAX - textarea.value.length });
  }

  $("ticketMessage").addEventListener("input", () => counter($("ticketMessage"), $("ticketMessageCount")));
  $("replyMessage").addEventListener("input", () => counter($("replyMessage"), $("replyMessageCount")));
  $("newTicketButton").addEventListener("click", () => go(new URLSearchParams({ new: "1" }).toString()));
  $("cancelTicket").addEventListener("click", () => go(""));

  /** Shows a field error next to the field; returns whether the value may be sent. */
  function check(input, errorElement, valid) {
    errorElement.textContent = valid ? "" : i18n.fieldErrorText("not_blank");
    input.setAttribute("aria-invalid", String(!valid));
    return valid;
  }

  /** Puts a field error from the server next to its field, or shows the error as a toast. */
  function showError(error, fields, fallbackKey) {
    const target = fields[error?.field];
    if (target) {
      target.error.textContent = error.text;
      target.input.setAttribute("aria-invalid", "true");
      target.input.focus();
      return;
    }
    window.settings.toast(error?.text ?? t(fallbackKey), { error: true });
  }

  $("newTicketForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const subject = $("ticketSubject"), message = $("ticketMessage");
    const ok = check(subject, $("ticketSubjectError"), subject.value.trim() !== "")
      & check(message, $("ticketMessageError"), message.value.trim() !== "");
    if (!ok) return;
    const button = $("sendTicket");
    window.settings.setBusy(button, true);
    try {
      const response = await window.settings.api("/api/support/tickets", {
        method: "POST",
        authRequired: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: $("ticketCategory").value, subject: subject.value, message: message.value }),
      });
      if (!response.ok) {
        showError(await window.settings.readError(response, "settings.support.sendFailed"), {
          subject: { input: subject, error: $("ticketSubjectError") },
          message: { input: message, error: $("ticketMessageError") },
        }, "settings.support.sendFailed");
        return;
      }
      const ticket = await response.json();
      $("newTicketForm").reset();
      window.settings.toast(t("settings.support.sent"));
      go(`ticket=${ticket.id}`, false);
    } finally {
      window.settings.setBusy(button, false);
    }
  });

  // ---------- one ticket ----------

  async function showTicket(id) {
    view("ticket");
    const current = ++request;
    try {
      const response = await window.settings.api(`/api/support/tickets/${id}`, { authRequired: true });
      if (!response.ok) throw await window.settings.readError(response, "settings.support.notFound");
      const ticket = await response.json();
      if (current !== request) return;
      renderTicket(ticket);
    } catch (error) {
      if (current !== request) return;
      window.settings.toast(error?.text ?? t("settings.support.notFound"), { error: true });
      go("", false);
    }
  }

  function renderTicket(ticket, force = false) {
    shown = ticket;
    renders += 1;
    $("ticketTitle").textContent = subjectOf(ticket);
    $("ticketStatus").replaceWith(Object.assign(statusChip(ticket.status), { id: "ticketStatus" }));
    $("ticketCategoryLabel").textContent = enumLabel("supportCategory", ticket.category);
    $("ticketProgress").replaceChildren(window.partyhubTicketProgress(ticket.status));
    $("ticketStatusHint").textContent = t(`settings.support.statusHint.${ticket.status}`);
    window.partyhubConversation($("ticketConversation"), ticket.id, ticket.conversation, (message) => {
      const item = document.createElement("li");
      item.className = message.fromTeam ? "support-message from-team" : "support-message from-user";
      const author = document.createElement("p");
      author.className = "support-message-author";
      author.textContent = `${t(message.fromTeam ? "settings.support.team" : "settings.support.you")} · ${when(message.createdAt)}`;
      const body = document.createElement("p");
      body.className = "support-message-body";
      body.textContent = decode(message.body);
      item.append(author, body);
      return item;
    }, force);
    $("replyForm").hidden = !ticket.canWrite;
    $("closeTicket").hidden = ticket.status === "CLOSED";
    const note = $("ticketNote");
    note.hidden = ticket.canWrite;
    note.textContent = ticket.status === "CLOSED" ? t("settings.support.closedNote") : t("settings.support.fullNote");
    if (!ticket.canWrite && ticket.status !== "CLOSED") {
      // A full ticket can still be closed.
      $("replyForm").hidden = false;
      $("replyMessage").closest(".form-group").hidden = true;
      $("sendReply").hidden = true;
    } else {
      $("replyMessage").closest(".form-group").hidden = false;
      $("sendReply").hidden = false;
    }
    counter($("replyMessage"), $("replyMessageCount"));
  }

  $("replyForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!shown) return;
    const message = $("replyMessage");
    if (!check(message, $("replyMessageError"), message.value.trim() !== "")) return;
    const button = $("sendReply");
    window.settings.setBusy(button, true);
    writing = true;
    try {
      const response = await window.settings.api(`/api/support/tickets/${shown.id}/messages`, {
        method: "POST",
        authRequired: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message.value }),
      });
      if (!response.ok) {
        showError(await window.settings.readError(response, "settings.support.sendFailed"),
          { message: { input: message, error: $("replyMessageError") } }, "settings.support.sendFailed");
        if (response.status === 409) await showTicket(shown.id);
        return;
      }
      message.value = "";
      renderTicket(await response.json());
      window.settings.toast(t("settings.support.replySent"));
    } finally {
      writing = false;
      window.settings.setBusy(button, false);
    }
  });

  $("closeTicket").addEventListener("click", async () => {
    if (!shown) return;
    const confirmed = await window.settings.confirmDialog({
      title: t("settings.support.closeTitle"),
      message: t("settings.support.closeMessage"),
      confirmLabel: t("settings.support.close"),
    });
    if (!confirmed) return;
    const button = $("closeTicket");
    window.settings.setBusy(button, true);
    writing = true;
    try {
      const response = await window.settings.api(`/api/support/tickets/${shown.id}/close`, { method: "POST", authRequired: true });
      if (!response.ok) {
        const error = await window.settings.readError(response, "settings.support.sendFailed");
        window.settings.toast(error.text, { error: true });
        await showTicket(shown.id);
        return;
      }
      renderTicket(await response.json());
      window.settings.toast(t("settings.support.closed"));
    } finally {
      writing = false;
      window.settings.setBusy(button, false);
    }
  });

  // Re-render in a new language. The address says what is shown, also while a ticket is still loading.
  i18n.onChange(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("ticket") && shown && String(shown.id) === params.get("ticket")) renderTicket(shown, true);
    else if (params.has("new")) fillCategories();
    else route();
  });

  // The team's replies and status changes appear while the ticket is open.
  window.partyhubTicketRefresh({
    active: () => shown && !$("ticketSection").hidden && !writing,
    refresh: async () => {
      const id = shown.id;
      const before = renders;
      const response = await window.settings.api(`/api/support/tickets/${id}`, { authRequired: true });
      if (!response.ok) return;
      const ticket = await response.json();
      if (renders !== before || shown?.id !== id || $("ticketSection").hidden || writing) return;
      if (window.partyhubTicketVersion(ticket) !== window.partyhubTicketVersion(shown)) renderTicket(ticket);
    },
  });

  route();
});
