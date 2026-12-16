// Alerts the admins about open tickets (waiting for the team): a number on the Tickets tab and in the page title,
// a notice when tickets became open since the last check in this browser, and optional desktop alerts while the
// page is in the background. "New" is decided by the server clock: each answer's checkedAt is the next "since".
(function () {
  const INTERVAL = 30000;
  const SINCE_KEY = "partyhub:admin:tickets-checked-at";
  const DESKTOP_KEY = "partyhub:admin:desktop-alerts";
  const $ = (id) => document.getElementById(id);
  const t = (key, options) => window.partyhubI18n.t(key, options);

  const stored = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const store = (key, value) => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch { /* private mode: alerts then only work while the page stays open */ }
  };

  /** helpers from admin.js; openQueue() shows the Tickets tab, openTicket(id) one ticket in it. */
  window.createAdminTicketAlerts = function ({ decode, formatNumber, openQueue, openTicket }) {
    let last = null;
    let running = null;
    let since = stored(SINCE_KEY);
    let pending = null;

    const subjectOf = (ticket) => (ticket.subject ? decode(ticket.subject) : t("admin.tickets.appeal"));
    const desktopSupported = () => "Notification" in window;
    const desktopOn = () => desktopSupported() && stored(DESKTOP_KEY) === "1" && Notification.permission === "granted";

    /**
     * Asks the server. `reopened` is the id of a ticket this admin just reopened: it is open and new, but no news
     * to the admin who did it.
     */
    function check({ reopened = null } = {}) {
      // One request at a time; a check asked for meanwhile runs right after it.
      if (running) {
        pending = { reopened: reopened ?? pending?.reopened ?? null };
        return running;
      }
      running = request(reopened).finally(() => {
        running = null;
        if (pending) {
          const next = pending;
          pending = null;
          check(next);
        }
      });
      return running;
    }

    async function request(reopened) {
      try {
        const query = since ? `?since=${encodeURIComponent(since)}` : "";
        const response = await window.authService.apiCall(`/api/admin/tickets/attention${query}`, { authRequired: true });
        if (response.status === 400) {
          since = null;
          store(SINCE_KEY, null);
          return;
        }
        if (!response.ok) return;
        const data = await response.json();
        const first = !since;
        since = data.checkedAt;
        store(SINCE_KEY, since);
        last = data;
        render();
        const fresh = data.newSince - (reopened != null ? 1 : 0);
        if (!first && fresh > 0) alert(fresh, data.latest && data.latest.id !== reopened ? data.latest : null);
      } catch {
        // Offline or signed out: the next check tries again.
      }
    }

    /** The number on the Tickets tab and at the start of the page title. */
    function render() {
      const open = last?.open ?? 0;
      const badge = $("ticketBadge");
      badge.hidden = open === 0;
      $("ticketBadgeCount").textContent = formatNumber(open);
      $("ticketBadgeLabel").textContent = t("admin.ticketAlerts.waiting", { amount: formatNumber(open) });
      // The overview tile counts the same tickets; keep it in step between overview loads.
      const tile = document.querySelector('[data-tile="waitingTickets"] .admin-tile-value');
      if (tile && last) tile.textContent = formatNumber(open);
      const title = document.title.replace(/^\(\d+\) /, "");
      document.title = open > 0 ? `(${open}) ${title}` : title;
    }

    function alert(fresh, latest) {
      const single = fresh === 1 && latest;
      const text = single
        ? t("admin.ticketAlerts.newTicket", { subject: subjectOf(latest), handle: decode(latest.userHandle) })
        : t("admin.ticketAlerts.newTickets", { amount: formatNumber(fresh) });
      const open = single ? () => openTicket(latest.id) : openQueue;
      $("ticketAlertText").textContent = text;
      $("ticketAlertOpen").onclick = () => {
        $("ticketAlert").hidden = true;
        open();
      };
      $("ticketAlert").hidden = false;
      if (desktopOn() && document.visibilityState === "hidden") {
        try {
          const note = new Notification(t("admin.page.pageTitle"), { body: text, tag: "partyhub-admin-tickets" });
          note.onclick = () => {
            window.focus();
            $("ticketAlert").hidden = true;
            open();
            note.close();
          };
        } catch {
          // Some browsers only allow notifications from a service worker; the notice on the page stays.
        }
      }
    }

    function renderDesktop(message) {
      const button = $("desktopAlerts");
      button.setAttribute("aria-pressed", String(desktopOn()));
      const note = $("desktopAlertsNote");
      note.textContent = message || "";
      note.hidden = !message;
    }

    async function toggleDesktop() {
      if (!desktopSupported()) {
        renderDesktop(t("admin.ticketAlerts.desktopUnsupported"));
        return;
      }
      if (desktopOn()) {
        store(DESKTOP_KEY, "0");
        renderDesktop();
        return;
      }
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission === "granted") {
        store(DESKTOP_KEY, "1");
        renderDesktop();
      } else {
        renderDesktop(t("admin.ticketAlerts.desktopBlocked"));
      }
    }

    function start() {
      $("ticketAlertDismiss").addEventListener("click", () => { $("ticketAlert").hidden = true; });
      $("desktopAlerts").addEventListener("click", toggleDesktop);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
      window.partyhubI18n.onChange(() => {
        if (last) render();
        renderDesktop();
      });
      renderDesktop();
      check();
      setInterval(check, INTERVAL);
    }

    return { start, check };
  };
})();
