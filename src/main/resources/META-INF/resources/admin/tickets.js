// "Tickets" tab of the admin area: the support queue, the conversation of one ticket, replies and status changes.
// The API HTML-encodes user text; it is decoded and only ever inserted as text.
(function () {
  const PAGE_SIZE = 20;
  const $ = (id) => document.getElementById(id);
  const t = (key, options) => window.partyhubI18n.t(key, options);
  const exists = (key) => window.partyhubI18n.exists(key);

  /** helpers from admin.js */
  window.createAdminTickets = function ({ el, button, textarea, formatDateTime, formatNumber, setStatus, failureText, requestError,
    decode, renderPagerFor, openUser, changed }) {
    const state = { page: 0, selected: null, request: 0, detailRequest: 0, busy: false, shown: null };

    const statusLabel = (status) => (exists(`enum.ticketStatus.${status}`) ? t(`enum.ticketStatus.${status}`) : status);
    const categoryLabel = (category) => (exists(`enum.supportCategory.${category}`) ? t(`enum.supportCategory.${category}`) : category);
    const subjectOf = (ticket) => (ticket.subject ? decode(ticket.subject) : t("admin.tickets.appeal"));
    const messages = (value) => t("admin.tickets.messages", { count: Number(value) || 0, amount: formatNumber(value) });

    async function call(method, path, body) {
      const response = await window.authService.apiCall(`/api/admin/tickets${path}`, {
        method,
        authRequired: true,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw requestError(response.status, data);
      return data;
    }

    /** The server's own error first (e.g. "ticket closed"), then the general texts. */
    function failure(error) {
      return error?.body?.code ? window.partyhubI18n.errorText(error.body) : failureText(error);
    }

    /** `quiet`: an automatic refresh, which leaves the status line alone. */
    async function load(page = state.page, quiet = false) {
      state.page = page;
      const current = ++state.request;
      const params = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
      if ($("ticketStatusFilter").value) params.set("status", $("ticketStatusFilter").value);
      if ($("ticketCategoryFilter").value) params.set("category", $("ticketCategoryFilter").value);
      if (!quiet) setStatus(t("admin.status.loadingTickets"));
      try {
        const result = await call("GET", `?${params}`);
        if (current !== state.request) return;
        renderList(result);
        if (result.total === 0) $("ticketResults").replaceChildren(el("li", "admin-empty", t("admin.status.noTickets")));
        if (!quiet) setStatus(null);
      } catch (error) {
        if (current === state.request && !quiet) setStatus(failure(error));
      }
    }

    function renderList(result) {
      $("ticketResults").replaceChildren(...result.items.map((ticket) => {
        const li = el("li");
        const entry = el("button");
        entry.type = "button";
        entry.dataset.id = String(ticket.id);
        entry.setAttribute("aria-current", String(state.selected === ticket.id));
        const chip = el("span", "admin-chip admin-ticket-status", statusLabel(ticket.status));
        chip.dataset.status = ticket.status;
        const time = ticket.waitingSince ? t("admin.tickets.waitingSince", { time: formatDateTime(ticket.waitingSince) })
          : formatDateTime(ticket.lastActivityAt);
        entry.append(chip, el("span", null, ticket.subject ? `${categoryLabel(ticket.category)} · ${decode(ticket.subject)}` : categoryLabel(ticket.category)), document.createElement("br"),
          el("span", "admin-meta", t("admin.tickets.entryMeta", { handle: decode(ticket.userHandle), messages: messages(ticket.messages), time })));
        entry.addEventListener("click", async () => {
          await show(ticket.id);
          // On a narrow screen the ticket is below the list.
          if (window.matchMedia("(max-width: 720px)").matches) $("ticketDetail").scrollIntoView({ behavior: "smooth", block: "start" });
        });
        li.append(entry);
        return li;
      }));
      renderPagerFor($("ticketPager"), result, (page) => load(page));
    }

    async function show(id, message) {
      state.selected = id;
      const current = ++state.detailRequest;
      $("ticketResults").querySelectorAll("button").forEach((b) => b.setAttribute("aria-current", String(Number(b.dataset.id) === id)));
      try {
        const detail = await call("GET", `/${id}`);
        if (current !== state.detailRequest) return;
        render(detail);
        if (message) setStatus(message);
      } catch (error) {
        if (current === state.detailRequest) $("ticketDetail").replaceChildren(el("p", "admin-card-note", failure(error)));
      }
    }

    /** Shows a ticket. `force: false` (automatic refresh) keeps the messages already shown and appends new ones. */
    function render(detail, force = true) {
      const { ticket, user, suspension } = detail;
      const target = $("ticketDetail");
      state.shown = detail;
      // A reply being typed stays, with its cursor, when the same ticket is shown again.
      const same = target.dataset.ticket === String(ticket.id);
      const oldReply = same ? $("ticketReply") : null;
      const draft = oldReply && { value: oldReply.value, focused: document.activeElement === oldReply,
        start: oldReply.selectionStart, end: oldReply.selectionEnd };
      const chip = el("span", "admin-chip admin-ticket-status", statusLabel(ticket.status));
      chip.dataset.status = ticket.status;
      const rows = [
        [t("admin.tickets.category"), categoryLabel(ticket.category)],
        [t("admin.tickets.user"), t("admin.tickets.userLine", { name: decode(user.displayName), handle: decode(user.handle) })],
        [t("admin.tickets.opened"), formatDateTime(ticket.createdAt)],
        [t("admin.tickets.lastActivity"), formatDateTime(ticket.lastActivityAt)],
      ];
      const dl = el("dl");
      rows.forEach(([term, value]) => dl.append(el("dt", null, term), el("dd", null, value)));
      const nodes = [el("h2", "admin-card-title", subjectOf(ticket)), chip];
      if (user.suspended) nodes.push(" ", el("span", "admin-chip admin-chip-warning", t("admin.tickets.suspendedNow")));
      nodes.push(dl);
      if (suspension) nodes.push(suspensionBox(suspension));
      nodes.push(button(t("admin.tickets.openUser"), false, () => openUser(user.id)));

      const conversation = (same && target.querySelector("ol.admin-ticket-conversation")) || el("ol", "admin-ticket-conversation");
      conversation.setAttribute("aria-label", t("admin.tickets.conversation"));
      window.partyhubConversation(conversation, ticket.id, ticket.conversation, (m) => {
        const item = el("li", m.fromTeam ? "admin-ticket-message from-team" : "admin-ticket-message");
        const author = m.fromTeam ? t("admin.tickets.fromTeam", { admin: decode(m.admin) }) : t("admin.tickets.fromUser", { handle: decode(user.handle) });
        item.append(el("p", "admin-meta", `${author} · ${formatDateTime(m.createdAt)}`), el("p", "admin-report-text", decode(m.body)));
        return item;
      }, force);
      nodes.push(conversation);

      const actions = el("div", "admin-report-actions");
      if (ticket.canWrite) {
        const reply = textarea("ticketReply", t("admin.tickets.reply"), 2000);
        reply.input.rows = 4;
        const hint = el("p", "admin-card-note", t("admin.tickets.replyHint"));
        const error = el("p", "admin-field-error");
        error.setAttribute("role", "alert");
        reply.input.setAttribute("aria-describedby", "ticketReplyError");
        error.id = "ticketReplyError";
        reply.wrap.append(hint, error);
        nodes.push(reply.wrap);
        actions.append(button(t("admin.tickets.sendReply"), true, async () => {
          if (!reply.input.value.trim()) {
            error.textContent = window.partyhubI18n.fieldErrorText("not_blank");
            reply.input.focus();
            return;
          }
          await change(ticket.id, "/messages", { message: reply.input.value }, t("admin.tickets.replied"));
        }));
      }
      if (ticket.status === "OPEN" || ticket.status === "ANSWERED") {
        actions.append(button(t("admin.tickets.markInProgress"), false,
          () => change(ticket.id, "/status", { status: "IN_PROGRESS" }, t("admin.tickets.inProgress"))));
      }
      if (ticket.status !== "CLOSED") {
        actions.append(button(t("admin.tickets.close"), false, async () => {
          if (window.confirm(t("admin.tickets.confirmClose"))) {
            await change(ticket.id, "/status", { status: "CLOSED" }, t("admin.tickets.closed"));
          }
        }));
      } else {
        actions.append(button(t("admin.tickets.reopen"), false,
          () => change(ticket.id, "/status", { status: "OPEN" }, t("admin.tickets.reopened"))));
      }
      nodes.push(actions);
      // The live region announcing new messages follows the list.
      const live = conversation.nextElementSibling?.hasAttribute("data-conversation-live") ? conversation.nextElementSibling : null;
      if (live) nodes.splice(nodes.indexOf(conversation) + 1, 0, live);
      target.replaceChildren(...nodes);
      target.dataset.ticket = String(ticket.id);
      const reply = $("ticketReply");
      if (draft && reply) {
        reply.value = draft.value;
        if (draft.focused) {
          reply.focus();
          reply.setSelectionRange(draft.start, draft.end);
        }
      }
    }

    function suspensionBox(s) {
      const box = el("div", "admin-ticket-suspension");
      const state = s.active ? t("admin.tickets.suspensionActive")
        : s.liftedAt ? t("admin.tickets.suspensionLifted", { time: formatDateTime(s.liftedAt) }) : t("admin.tickets.suspensionOver");
      const reason = exists(`enum.reportCategory.${s.category}`) ? t(`enum.reportCategory.${s.category}`) : s.categoryLabel;
      box.append(el("h3", null, t("admin.tickets.appealedSuspension")),
        el("p", "admin-meta", t("admin.tickets.suspensionLine", { category: reason, duration: s.durationLabel, start: formatDateTime(s.startsAt) })),
        el("p", "admin-meta", state));
      return box;
    }

    /** Sends a reply or status change, then shows the current ticket and list. */
    async function change(id, path, body, success) {
      state.busy = true;
      try {
        await call("POST", `/${id}${path}`, body);
        // Sent: the reply field starts empty again.
        if ($("ticketReply")) $("ticketReply").value = "";
        // An admin who reopens a ticket needs no alert about it.
        changed?.({ reopened: body?.status === "OPEN" ? id : null });
        await show(id, success);
        await load(state.page);
        setStatus(success);
      } catch (error) {
        setStatus(failure(error));
        await show(id);
      } finally {
        state.busy = false;
      }
    }

    // New messages and status changes appear while a ticket is open in the Tickets tab.
    const version = (d) => `${window.partyhubTicketVersion(d.ticket)}|${d.user.suspended}|${d.suspension?.active ?? ""}`;
    window.partyhubTicketRefresh({
      active: () => state.selected != null && state.shown != null && !state.busy && !$("panel-tickets").hidden,
      refresh: async () => {
        const id = state.selected;
        const before = state.detailRequest;
        const detail = await call("GET", `/${id}`);
        if (state.detailRequest !== before || state.selected !== id || state.busy) return;
        if (version(detail) === version(state.shown)) return;
        render(detail, false);
        load(state.page, true);
      },
    });

    $("ticketFilters").addEventListener("submit", (event) => {
      event.preventDefault();
      load(0);
    });

    return {
      open: (id) => show(id),
      load: () => {
        load(state.page);
        if (state.selected) show(state.selected);
      },
    };
  };
})();
