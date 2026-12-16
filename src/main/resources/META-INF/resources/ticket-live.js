// Keeps an open support ticket up to date without reloading: asks the server every few seconds while the ticket is
// shown and the page is visible, and adds only the messages that are new, so a reply being typed and the reader's
// place in the conversation stay as they are. New messages are read out by screen readers. Text only, no HTML.
(function () {
  const EVERY_MS = 5000;

  /**
   * Shows `messages` in `list`. Messages already shown for the same ticket stay; new ones are appended and announced.
   * `force` (e.g. after a language change) renders everything again. `item(message)` returns the <li> for one message.
   */
  window.partyhubConversation = function (list, ticketId, messages, item, force = false) {
    const shown = [...list.children];
    const same = !force && list.dataset.ticket === String(ticketId) && shown.length <= messages.length
      && shown.every((li, index) => li.dataset.id === String(messages[index].id));
    const make = (message) => {
      const li = item(message);
      li.dataset.id = String(message.id);
      return li;
    };
    list.dataset.ticket = String(ticketId);
    if (!same) {
      list.replaceChildren(...messages.map(make));
      return;
    }
    const added = messages.slice(shown.length).map(make);
    if (!added.length) return;
    list.append(...added);
    announce(list, added.map((li) => li.textContent).join(" "));
  };

  /** A polite live region next to the list, visually hidden, for new messages only. */
  function announce(list, text) {
    let region = list.nextElementSibling;
    if (!region || !region.hasAttribute("data-conversation-live")) {
      region = document.createElement("p");
      region.setAttribute("data-conversation-live", "");
      region.setAttribute("role", "status");
      Object.assign(region.style, { position: "absolute", width: "1px", height: "1px", overflow: "hidden",
        clip: "rect(0 0 0 0)", whiteSpace: "nowrap" });
      list.after(region);
    }
    region.textContent = text;
  }

  /**
   * Calls `refresh()` every few seconds and when the page becomes visible again, but only while `active()` is true and
   * the page is visible, and never twice at the same time. `refresh` loads the ticket and shows it if it changed.
   */
  window.partyhubTicketRefresh = function ({ active, refresh }) {
    let running = false;
    async function tick() {
      if (running || document.visibilityState !== "visible" || !active()) return;
      running = true;
      try {
        await refresh();
      } catch {
        // Offline for a moment: the next tick tries again.
      } finally {
        running = false;
      }
    }
    setInterval(tick, EVERY_MS);
    document.addEventListener("visibilitychange", tick);
  };

  /** What the reader sees of a ticket: a change here means it has to be shown again. */
  window.partyhubTicketVersion = (ticket) => {
    const last = ticket.conversation[ticket.conversation.length - 1];
    return `${ticket.id}|${ticket.status}|${ticket.canWrite}|${ticket.conversation.length}|${last ? last.id : ""}`;
  };
})();
