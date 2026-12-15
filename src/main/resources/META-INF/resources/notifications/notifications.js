document.addEventListener("DOMContentLoaded", async () => {
  let data = [];
  const i18n = window.partyhubI18n;
  const t = i18n.t;
  const format = window.partyhubFormat;
  await i18n.ready();

  const list = document.getElementById("notifList");
  const tpl = document.getElementById("notifTpl");

  if (!(await window.requireAuth())) return;
  // Texts, times and day headings are computed while rendering, so they follow a language switch.
  i18n.onChange(() => render());

  let currentUserId = await resolveCurrentUserId();

  if (!currentUserId) {
    console.warn("No user logged in");
  }

  function readId(inv, base) {
    const direct =
      inv?.[base + "Id"] ??
      inv?.[base + "_id"] ??
      inv?.[base];

    if (direct && typeof direct === "object") {
      return direct.id ?? direct.userId ?? direct.user_id ?? null;
    }
    return direct ?? null;
  }

  async function resolveCurrentUserId() {
    let userId = window.authService?.getCurrentUserId?.() ?? window.getCurrentUserId?.();
    if (userId != null) return userId;

    const currentUser = await window.authService?.getCurrentUser?.();
    userId = currentUser?.id ?? window.authService?.getCurrentUserId?.() ?? window.getCurrentUserId?.();
    if (userId != null) return userId;

    try {
      const response = await window.authService?.apiCall?.("/api/users/me");
      if (response?.ok) {
        const user = await response.json().catch(() => null);
        if (user?.id != null) {
          window.authService?.storeUser?.(user.id, user);
          return user.id;
        }
      }
    } catch (error) {
      console.warn("Could not resolve current user", error);
    }

    return null;
  }

  function readPartyId(item) {
    return (
      (item?.party && typeof item.party === "object" ? item.party.id : null) ??
      item?.partyId ??
      item?.party_id ??
      (typeof item?.party === "number" || typeof item?.party === "string" ? item.party : null) ??
      null
    );
  }

  function notificationKey(senderId, recipientId, partyId) {
    if (senderId == null || recipientId == null || partyId == null) return null;
    return `${senderId}-${recipientId}-${partyId}`;
  }

  function readNotificationId(notification) {
    return notification?.id ?? notification?.notificationId ?? notification?.notification_id ?? null;
  }

  function readCreatedAt(item) {
    return item?.createdAt ?? item?.created_at ?? item?.requestedAt ?? item?.sentAt ?? item?.sent_at ?? item?.timestamp ?? null;
  }

  // Open requests without a known time (sent before request times were stored) need an action,
  // so they go to the top; other items without a time go to the bottom.
  function sortTimestamp(item) {
    const time = notificationTimestamp(item);
    if (time) return time;
    const actionable = item.type === "follow" || (item.type === "invite" && item.status === "PENDING");
    return actionable ? Number.MAX_SAFE_INTEGER : 0;
  }

  // Items whose accept/decline/delete request is running; kept across the 5-second refresh so
  // their buttons stay disabled until the server answered and the list was reloaded.
  const busyItems = new Map(); // item id -> "accept" | "dismiss"


  function notificationTimestamp(item) {
    const value = readCreatedAt(item);
    if (!value) return 0;

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 0 : date.getTime();
  }

  function invitationStatus(invitation) {
    return String(invitation?.status ?? "PENDING").toUpperCase();
  }

  function normalizeInvitationStatus(status) {
    const normalized = String(status ?? "PENDING").toUpperCase();
    return ["ACCEPTED", "DECLINED", "PENDING"].includes(normalized) ? normalized : "PENDING";
  }

  // Notifications stored since V27 carry a message key; older rows are recognized by their
  // stored English text (and the German invitation text of early rows).
  function isInvitationNotification(notification) {
    if (notification?.messageKey) return notification.messageKey === "notifications.invitation.received";
    const rawLower = String(notification?.message ?? notification?.text ?? "").toLowerCase();
    return rawLower.includes("invited") || rawLower.includes("eingeladen");
  }

  // Follow notifications are informational only; they get a small "x" that removes them with one click.
  function isQuickDismissMessage(message, messageKey) {
    if (messageKey) return String(messageKey).startsWith("notifications.follow.");
    const normalized = String(message ?? "").toLowerCase();

    return (
      normalized.includes("accepted your follow request") ||
      normalized.includes("just followed you") ||
      normalized.includes("follows you now") ||
      normalized.includes("unfollowed you")
    );
  }

  function formatNotificationTime(value) {
    if (!value) return "";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";

    const diffMs = Date.now() - date.getTime();

    if (diffMs < 0) return t("notifications.page.justNow");

    const diffSeconds = Math.floor(diffMs / 1000);
    if (diffSeconds < 45) return t("notifications.page.justNow");

    // Relative times come from Intl in the app language ("5 minutes ago", "yesterday").
    const diffMinutes = Math.floor(diffSeconds / 60);
    if (diffMinutes < 60) return format.relative(-Math.max(1, diffMinutes), "minute");

    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return format.relative(-diffHours, "hour");

    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return format.relative(-diffDays, "day");

    return format.date(date, { day: "2-digit", month: "short", year: "numeric" });
  }

  // Parameters that are enum codes are shown through enum.* keys; counts become numbers for plurals.
  function displayParams(params) {
    const result = { ...(params && typeof params === "object" ? params : {}) };
    if (result.category && i18n.exists(`enum.reportCategory.${result.category}`)) {
      result.category = t(`enum.reportCategory.${result.category}`);
    }
    if (result.count != null && /^\d+$/.test(String(result.count))) {
      result.amount = format.number(Number(result.count));
      result.count = Number(result.count);
    }
    return result;
  }

  /**
   * Display text of an item: a catalog key with parameters (rendered in the current language),
   * or for notifications stored before message keys existed their stored text.
   */
  function itemText(item) {
    if (item.textKey && i18n.exists(item.textKey)) {
      const params = displayParams(item.textParams);
      const text = t(item.textKey, params);
      return params.adminMessage ? t("notifications.system.withAdminMessage", { text, message: params.adminMessage }) : text;
    }
    return item.textRaw || t("notifications.page.newNotification");
  }

  function getUsername(user, id) {
    return (
      user?.username ||
      user?.displayName ||
      user?.distinctName ||
      user?.name ||
      t("notifications.page.userFallback", { id: id ?? "?" })
    );
  }

  async function fetchJsonWithFallback(urls) {
    let lastError = null;

    for (const url of urls) {
      try {
        const res = await (window.authService?.apiCall || fetch)(url);
        if (res.ok) {
          const json = await res.json().catch(() => null);
          return json;
        }

        console.warn("Fetch failed:", url, res.status);
        lastError = new Error(`${url} -> ${res.status}`);
      } catch (err) {
        console.warn("Fetch error:", url, err);
        lastError = err;
      }
    }

    throw lastError ?? new Error("All fetch attempts failed");
  }

  async function fetchPartyForNotification(partyId) {
    if (partyId == null) return null;

    const url = `/api/parties/${encodeURIComponent(partyId)}`;

    try {
      const res = await (window.authService?.apiCall || fetch)(url, {
        authRequired: false
      });

      if (!res.ok) {
        console.warn("Party fetch failed for notification:", url, res.status);
        return null;
      }

      return await res.json().catch(() => null);
    } catch (err) {
      console.warn("Party fetch error for notification:", url, err);
      return null;
    }
  }

  async function fetchWithFallback(requests) {
    let lastError = null;

    for (const req of requests) {
      try {
        const res = await (window.authService?.apiCall || fetch)(req.url, req.options || {});
        if (res.ok) {
          console.log("Request success:", req.url, res.status);
          return res;
        }

        console.warn("Request failed:", req.url, res.status);
        lastError = new Error(`${req.url} -> ${res.status}`);
      } catch (err) {
        console.warn("Request error:", req.url, err);
        lastError = err;
      }
    }

    throw lastError ?? new Error("All request attempts failed");
  }

  async function getReceivedInvites() {
    const userId = await resolveCurrentUserId();
    if (!userId) {
      console.warn("No user logged in for getReceivedInvites");
      return [];
    }

    try {
      const response = await window.authService.apiCall("/api/invitations?direction=received");
      if (!response.ok) {
        console.warn("Fetching invitations failed:", response.status);
        return [];
      }

      const json = await response.json().catch(() => null);

      if (Array.isArray(json)) return json;
      if (Array.isArray(json?.items)) return json.items;
      if (Array.isArray(json?.data)) return json.data;
      if (Array.isArray(json?.invitations)) return json.invitations;
      return [];
    } catch (err) {
      console.warn("Fetching invitations failed completely:", err);
      return [];
    }
  }

  async function getPendingFollowUsers() {
    const userId = window.getCurrentUserId();
    if (!userId) {
      console.warn("No user logged in for getPendingFollowUsers");
      return [];
    }

    try {
      const json = await fetchJsonWithFallback([
        `/api/users/${userId}/follow-requests`,
        `/users/${userId}/follow-requests`
      ]);

      if (Array.isArray(json)) return json;
      if (Array.isArray(json?.items)) return json.items;
      if (Array.isArray(json?.data)) return json.data;
      return [];
    } catch (err) {
      console.warn("Fetching follow pending failed completely:", err);
      return [];
    }
  }

  async function getBackendNotifications() {
    const userId = window.getCurrentUserId();
    if (!userId) {
      console.warn("No user logged in for getBackendNotifications");
      return [];
    }

    try {
      const response = await window.authService.apiCall("/api/notifications");
      if (!response.ok) {
        console.warn("Fetching notifications failed:", response.status);
        return [];
      }

      const json = await response.json().catch(() => null);

      if (Array.isArray(json)) return json;
      if (Array.isArray(json?.items)) return json.items;
      if (Array.isArray(json?.data)) return json.data;
      if (Array.isArray(json?.notifications)) return json.notifications;
      return [];
    } catch (err) {
      console.warn("Fetching notifications failed completely:", err);
      return [];
    }
  }

  async function acceptFollowRequest(currentUserId, followerId) {
    return fetchWithFallback([
      {
        url: `/api/users/${encodeURIComponent(currentUserId)}/followers/${encodeURIComponent(followerId)}`,
        options: { method: "PUT" }
      },
      {
        url: `/users/${encodeURIComponent(currentUserId)}/followers/${encodeURIComponent(followerId)}`,
        options: { method: "PUT" }
      }
    ]);
  }

  async function removeFollowRequest(currentUserId, followerId) {
    return fetchWithFallback([
      {
        url: `/api/users/${encodeURIComponent(currentUserId)}/followers/${encodeURIComponent(followerId)}`,
        options: { method: "DELETE" }
      },
      {
        url: `/users/${encodeURIComponent(currentUserId)}/followers/${encodeURIComponent(followerId)}`,
        options: { method: "DELETE" }
      }
    ]);
  }

  async function deleteBackendNotification(notificationId) {
    const userId = window.getCurrentUserId();
    if (!userId || !notificationId) return null;

    const url = `/api/notifications/${encodeURIComponent(notificationId)}`;
    const response = await window.authService.apiCall(url, {
      method: "DELETE"
    });

    if (response.ok || response.status === 404) {
      return response;
    }

    throw new Error(`${url} -> ${response.status}`);
  }

  async function acceptInvite(item) {
    if (item.invitationId) {
      const response = await window.authService.apiCall(
        `/api/invitations/${encodeURIComponent(item.invitationId)}/accept`,
        { method: "POST" }
      );

      if (response.ok || response.status === 204) {
        return true;
      }

      throw new Error(`Accept invitation failed: ${response.status}`);
    }

    if (typeof attendParty === "function" && item.partyId) {
      const joined = await attendParty(item.partyId);
      if (joined === false || joined?.ok === false) {
        throw new Error("Party could not be accepted");
      }
      return true;
    }

    return false;
  }

  function isNotFoundError(error) {
    return error?.status === 404 || /404|not found/i.test(String(error ?? ""));
  }

  async function deleteInvitationRecord(invitationId) {
    const deleteFn = window.deleteInvite || window.backend?.deleteInvite;

    if (!deleteFn || !invitationId) {
      return false;
    }

    try {
      await deleteFn(invitationId);
      return true;
    } catch (error) {
      if (isNotFoundError(error)) {
        return true;
      }
      throw error;
    }
  }

  async function deleteInviteNotifications(item) {
    const notificationIds = [
      ...(Array.isArray(item.notificationIds) ? item.notificationIds : []),
      item.notificationId
    ].filter(id => id != null);

    const uniqueIds = [...new Set(notificationIds.map(id => String(id)))];

    if (!uniqueIds.length) {
      return false;
    }

    const results = await Promise.allSettled(
      uniqueIds.map(id => deleteBackendNotification(id))
    );
    const failed = results.find(result => result.status === "rejected");

    if (failed && results.every(result => result.status === "rejected")) {
      throw failed.reason;
    }

    return true;
  }

  async function declineInvite(item) {
    if (item.invitationId) {
      const response = await window.authService.apiCall(
        `/api/invitations/${encodeURIComponent(item.invitationId)}/decline`,
        { method: "POST" }
      );

      if (response.ok || response.status === 204) {
        return true;
      }

      throw new Error(`Decline invitation failed: ${response.status}`);
    }

    return deleteInviteNotifications(item);
  }

  async function acceptInvite(item) {
    if (item.invitationId) {
      const response = await window.authService.apiCall(
        `/api/invitations/${encodeURIComponent(item.invitationId)}/accept`,
        { method: "POST" }
      );

      if (response.ok) {
        return true;
      }

      throw new Error(`Invitation could not be accepted: ${response.status}`);
    }

    if (typeof attendParty === "function" && item.partyId) {
      const joined = await attendParty(item.partyId);
      if (joined === false || joined?.ok === false) {
        throw new Error("Party could not be accepted");
      }
      return true;
    }

    return false;
  }

  function showToast(message, type = "success") {
    const toastContainer = document.getElementById("toastContainer");
    if (!toastContainer) return;

    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = t(message);
    toastContainer.appendChild(toast);

    setTimeout(() => toast.remove(), 2200);
  }

  function confirmIconSvg(icon) {
    if (icon === "trash") {
      return `
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="6.5" y="6" width="11" height="12" rx="2" stroke="currentColor" stroke-width="2" fill="none"/>
          <path d="M9.5 10v6M12 10v6M14.5 10v6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          <path d="M5 6h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          <rect x="9" y="3" width="6" height="3" rx="1.5" stroke="currentColor" stroke-width="2" fill="none"/>
        </svg>
      `;
    }

    return `
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2" fill="none"/>
        <path d="M8.75 8.75l6.5 6.5M15.25 8.75l-6.5 6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
    `;
  }

  function showConfirmBox({
    title,
    message,
    confirmLabel = "notifications.confirmDialog.confirm",
    cancelLabel = "notifications.confirmDialog.cancel",
    icon = "x"
  }) {
    const overlay = document.getElementById("confirmOverlay");
    const titleEl = document.getElementById("confirmTitle");
    const messageEl = document.getElementById("confirmMessage");
    const iconEl = document.getElementById("confirmIcon");
    const cancelBtn = document.getElementById("confirmCancelBtn");
    const confirmBtn = document.getElementById("confirmConfirmBtn");

    if (!overlay || !titleEl || !messageEl || !iconEl || !cancelBtn || !confirmBtn) {
      return Promise.resolve(false);
    }

    i18n.bind(titleEl, title);
    i18n.bind(messageEl, message);
    iconEl.innerHTML = confirmIconSvg(icon);
    i18n.bind(cancelBtn, cancelLabel);
    i18n.bind(confirmBtn, confirmLabel);

    return new Promise(resolve => {
      const previousFocus = document.activeElement;

      function close(result) {
        overlay.hidden = true;
        cancelBtn.removeEventListener("click", onCancel);
        confirmBtn.removeEventListener("click", onConfirm);
        overlay.removeEventListener("click", onOverlayClick);
        document.removeEventListener("keydown", onKeyDown);

        if (previousFocus && typeof previousFocus.focus === "function") {
          previousFocus.focus();
        }

        resolve(result);
      }

      function onCancel() {
        close(false);
      }

      function onConfirm() {
        close(true);
      }

      function onOverlayClick(event) {
        if (event.target === overlay) {
          close(false);
        }
      }

      function onKeyDown(event) {
        if (event.key === "Escape") {
          close(false);
        }
      }

      cancelBtn.addEventListener("click", onCancel);
      confirmBtn.addEventListener("click", onConfirm);
      overlay.addEventListener("click", onOverlayClick);
      document.addEventListener("keydown", onKeyDown);

      overlay.hidden = false;
      cancelBtn.focus();
    });
  }

  async function confirmTwice(firstOptions, secondOptions) {
    const firstConfirmed = await showConfirmBox(firstOptions);
    if (!firstConfirmed) return false;

    return showConfirmBox(secondOptions);
  }

  function setDismissButtonMode(button, item) {
    if (!button) return;

    const isPlainNotification = item.type === "notification";

    const label = t(isPlainNotification ? "notifications.page.delete" : "notifications.actions.decline");
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);

    button.innerHTML = isPlainNotification
      ? `
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
          <rect x="6.5" y="6" width="11" height="12" rx="2" stroke="currentColor" stroke-width="2" fill="none"/>
          <path d="M9.5 10v6M12 10v6M14.5 10v6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          <path d="M5 6h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          <rect x="9" y="3" width="6" height="3" rx="1.5" stroke="currentColor" stroke-width="2" fill="none"/>
        </svg>
      `
      : `
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2" fill="none"/>
          <path d="M8.75 8.75l6.5 6.5M15.25 8.75l-6.5 6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      `;
  }

  async function loadNotificationData({ quiet = false } = {}) {
    try {
      currentUserId = await resolveCurrentUserId();
      const invitations = await getReceivedInvites();
      const pendingFollowUsers = await getPendingFollowUsers();
      const backendNotifications = await getBackendNotifications();

      let relevantInvites = invitations;

      if (currentUserId != null) {
        const invitationsWithRecipientId = invitations.filter(inv => readId(inv, "recipient") != null);

        if (invitationsWithRecipientId.length > 0) {
          relevantInvites = invitations.filter(inv => {
            const rid = readId(inv, "recipient");
            return rid != null && Number(rid) === Number(currentUserId);
          });
        } else if (invitations.length > 0) {
          console.warn("Invitations did not contain recipient ids; falling back to backend list");
        }
      }

      let displayedInvites = relevantInvites;

      const ids = new Set();

      displayedInvites.forEach(inv => {
        const sid = readId(inv, "sender");
        const rid = readId(inv, "recipient");

        if (sid != null) ids.add(String(sid));
        if (rid != null) ids.add(String(rid));
      });

      backendNotifications.forEach(notification => {
        const sid = readId(notification, "sender");
        const rid = readId(notification, "recipient");

        if (sid != null) ids.add(String(sid));
        if (rid != null) ids.add(String(rid));
      });

      pendingFollowUsers.forEach(user => {
        const uid = user?.id ?? user?.userId ?? user?.user_id ?? null;
        if (uid != null) ids.add(String(uid));
      });

      const userMap = {};

      if (typeof getUserById === "function") {
        await Promise.all(
          [...ids].map(async (id) => {
            try {
              userMap[id] = (await getUserById(id)) ?? null;
            } catch {
              userMap[id] = null;
            }
          })
        );
      } else {
        console.warn("getUserById() is missing; usernames will be shown as User#id");
      }

      const partyIds = new Set();

      displayedInvites.forEach(inv => {
        const pid = readPartyId(inv);

        if (pid != null) partyIds.add(String(pid));
      });

      backendNotifications.forEach(notification => {
        const pid = readPartyId(notification);
        if (pid != null) partyIds.add(String(pid));
      });

      const partyMap = {};

      await Promise.all(
        [...partyIds].map(async (id) => {
          partyMap[id] = await fetchPartyForNotification(id);
        })
      );

      const nextData = [];

      const invitationNotificationKeys = new Set();
      const invitationStatusByKey = new Map();
      const backendInviteNotificationsByKey = new Map();

      relevantInvites.forEach(inv => {
        const key = notificationKey(readId(inv, "sender"), readId(inv, "recipient"), readPartyId(inv));
        if (key) {
          invitationStatusByKey.set(key, invitationStatus(inv));
        }
      });

      backendNotifications.forEach(notification => {
        const key = notificationKey(readId(notification, "sender"), readId(notification, "recipient"), readPartyId(notification));

        if (key && isInvitationNotification(notification)) {
          const existing = backendInviteNotificationsByKey.get(key) ?? [];
          existing.push(notification);
          backendInviteNotificationsByKey.set(key, existing);
        }
      });

      displayedInvites.forEach(inv => {
        const key = notificationKey(readId(inv, "sender"), readId(inv, "recipient"), readPartyId(inv));
        if (key) {
          invitationNotificationKeys.add(key);
        }
      });

      displayedInvites.forEach(inv => {
        const sid = readId(inv, "sender");
        const rid = readId(inv, "recipient");
        const sender = sid != null ? userMap[String(sid)] : null;

        const partyId = readPartyId(inv);

        let partyTitle =
          inv.party?.title ??
          inv.party?.name ??
          inv.partyTitle ??
          inv.party_name ??
          null;

        if (!partyTitle && partyId != null) {
          const p = partyMap[String(partyId)];
          if (p) {
            partyTitle = p.title ?? p.name ?? null;
          }
        }

        const inviteKey = notificationKey(sid, rid, partyId);
        const matchingBackendNotifications = inviteKey
          ? backendInviteNotificationsByKey.get(inviteKey) ?? []
          : [];
        const backendNotificationIds = matchingBackendNotifications
          .map(readNotificationId)
          .filter(id => id != null);
        const createdAt =
          matchingBackendNotifications.map(readCreatedAt).find(Boolean) ??
          readCreatedAt(inv);

        const received = rid != null && String(rid) === String(currentUserId);
        const textKey = received
          ? partyTitle ? "notifications.invite.received" : "notifications.invite.receivedNoParty"
          : partyTitle ? "notifications.invite.sent" : "notifications.invite.sentNoParty";
        const textParams = { actor: getUsername(sender, sid), recipient: getUsername(null, rid), party: partyTitle };

        nextData.push({
          id: `invite-${inv.id ?? inv.invitationId ?? `${sid}-${rid}-${partyId ?? "x"}`}`,
          type: "invite",
          invitationId: inv.id ?? inv.invitationId ?? null,
          status: normalizeInvitationStatus(inv.status),
          notificationId: backendNotificationIds.length ? Number(backendNotificationIds[0]) : null,
          notificationIds: backendNotificationIds.map(id => Number(id)),
          partyId: partyId != null ? Number(partyId) : null,
          textKey,
          textParams,
          createdAt,
          actorAvatar: sender?.id
            ? `/api/users/${sender.id}/profile-picture?variant=preview`
            : "/images/default_profile-picture.svg",
          actorProfile: sender?.distinctName
            ? `/profile/profile.html?handle=${sender.distinctName}`
            : "#",
          _raw: inv
        });
      });

      backendNotifications.forEach(notification => {
        const notificationId = readNotificationId(notification);
        const sid = readId(notification, "sender");
        const rid = readId(notification, "recipient");
        const partyId = readPartyId(notification);
        const rawMessage = notification.message ?? notification.text ?? null;
        const messageKey = typeof notification.messageKey === "string" && notification.messageKey.startsWith("notifications.")
          ? notification.messageKey : null;
        const duplicateInviteKey = notificationKey(sid, rid, partyId);
        const invitationState = duplicateInviteKey
          ? invitationStatusByKey.get(duplicateInviteKey)
          : null;
        const isBackendInvite = isInvitationNotification(notification);
        const isInviteDuplicate =
          partyId != null &&
          duplicateInviteKey != null &&
          invitationNotificationKeys.has(duplicateInviteKey) &&
          isBackendInvite;
        const isStaleInviteNotification =
          partyId != null &&
          duplicateInviteKey != null &&
          invitationState != null &&
          invitationState !== "PENDING" &&
          isBackendInvite;

        if (isInviteDuplicate || isStaleInviteNotification) {
          return;
        }

        const sender = sid != null ? userMap[String(sid)] : null;
        // System notifications (e.g. report feedback) come from PartyHub itself: no sender, no profile link.
        const fromPartyHub = notification.type != null && sid == null;

        nextData.push({
          id: `notification-${notificationId ?? `${sid ?? "x"}-${rid ?? "x"}-${partyId ?? "x"}`}`,
          type: "notification",
          notificationId: notificationId != null ? Number(notificationId) : null,
          partyId: partyId != null ? Number(partyId) : null,
          textKey: messageKey,
          textParams: notification.messageParams,
          textRaw: rawMessage,
          createdAt: readCreatedAt(notification),
          quickDismiss: isQuickDismissMessage(rawMessage, messageKey),
          fromPartyHub,
          actorAvatar: fromPartyHub
            ? "/icons/icon-192.png"
            : sender?.id
            ? `/api/users/${sender.id}/profile-picture?variant=preview`
            : "/images/default_profile-picture.svg",
          actorProfile: fromPartyHub
            ? null
            : sender?.distinctName
            ? `/profile/profile.html?handle=${sender.distinctName}`
            : "#",
          _raw: notification
        });
      });

      pendingFollowUsers.forEach(user => {
        const followerId = user?.id ?? user?.userId ?? user?.user_id ?? null;
        if (followerId == null) return;

        const sender = userMap[String(followerId)] ?? user;

        nextData.push({
          id: `follow-${followerId}`,
          type: "follow",
          followerId: Number(followerId),
          textKey: "notifications.follow.request",
          textParams: { actor: getUsername(sender, followerId) },
          createdAt: readCreatedAt(user),
          actorAvatar: sender?.id
            ? `/api/users/${sender.id}/profile-picture?variant=preview`
            : "/images/default_profile-picture.svg",
          actorProfile: sender?.distinctName
            ? `/profile/profile.html?handle=${sender.distinctName}`
            : "#",
          _raw: user
        });
      });

      nextData.sort((a, b) => sortTimestamp(b) - sortTimestamp(a));

      return nextData;
    } catch (e) {
      if (quiet) {
        console.warn("Silent notification refresh failed:", e);
      } else {
        console.error("Load failed:", e);
      }
      return data;
    }
  }

  let refreshInFlight = null;

  let lastRefreshAt = 0;

  async function refreshNotifications({ quiet = false, force = false } = {}) {
    if (refreshInFlight) {
      if (!force) return refreshInFlight;
      await refreshInFlight.catch(() => {});
    }

    refreshInFlight = (async () => {
      data = await loadNotificationData({ quiet });
      lastRefreshAt = Date.now();
      render();
    })().finally(() => {
      refreshInFlight = null;
    });

    return refreshInFlight;
  }

  function render() {
    if (!list || !tpl) return;

    list.innerHTML = "";

    if (!data.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = t("notifications.page.empty");
      list.replaceChildren(empty);
      return;
    }

    let currentGroup = null;
    let currentGroupKey = null;

    data.forEach(item => {
      const groupKey = dayGroupKey(item);
      if (groupKey !== currentGroupKey) {
        currentGroupKey = groupKey;
        currentGroup = document.createElement("section");
        currentGroup.className = "notif-day-group";
        const heading = document.createElement("h2");
        heading.className = "notif-day-heading";
        heading.textContent = dayGroupLabel(groupKey);
        currentGroup.appendChild(heading);
        list.appendChild(currentGroup);
      }

      const clone = tpl.content.cloneNode(true);
      i18n.translate(clone);

      const img = clone.querySelector(".notif-avatar img");
      if (img) {
        img.src = item.actorAvatar || "/images/default_profile-picture.svg";
        img.onerror = function () {
          this.onerror = null;
          this.src = "/images/default_profile-picture.svg";
        };
      }

      const link = clone.querySelector(".avatar-link");
      if (link && item.fromPartyHub) {
        // Not a person: show the PartyHub icon without a profile link.
        if (img) img.alt = "PartyHub";
        link.replaceWith(...link.childNodes);
      } else if (link) {
        link.href = item.actorProfile || "#";
      }

      const messageEl = clone.querySelector(".notif-message");
      if (messageEl) messageEl.textContent = itemText(item);

      const timeEl = clone.querySelector(".notif-time");
      if (timeEl) timeEl.textContent = formatNotificationTime(item.createdAt);

      const viewBtn = clone.querySelector(".btn-view-party");
      const acceptBtn = clone.querySelector(".btn-accept");
      const dismissBtn = clone.querySelector(".btn-dismiss");
      const card = clone.querySelector(".notif-card");

      if (card && item.type === "invite") {
        card.classList.add(`status-${String(item.status ?? "PENDING").toLowerCase()}`);
      }

      const ticketId = String(item.textKey || "").startsWith("notifications.system.support.")
        && /^[1-9][0-9]{0,18}$/.test(String(item.textParams?.ticket ?? "")) ? item.textParams.ticket : null;

      if (viewBtn && ticketId) {
        // Support answers lead to the ticket instead of a party.
        viewBtn.style.display = "";
        viewBtn.setAttribute("aria-label", t("notifications.page.openTicket"));
        viewBtn.setAttribute("title", t("notifications.page.openTicket"));
        viewBtn.removeAttribute("data-i18n-attr");
        viewBtn.addEventListener("click", () => {
          window.location.href = `/settings/support.html?ticket=${ticketId}`;
        });
      } else if (viewBtn) {
        if ((item.type === "invite" || item.type === "notification") && item.partyId) {
          viewBtn.style.display = "";
          viewBtn.addEventListener("click", () => {
            if (item.partyId) {
              window.location.href = `/advancedPartyInfos/advancedPartyInfos.html?id=${item.partyId}`;
            } else {
              showToast("notifications.toast.noParty", "error");
            }
          });
        } else {
          viewBtn.style.display = "none";
        }
      }

      if (acceptBtn) {
        if (item.type === "notification") {
          acceptBtn.style.display = "none";
          acceptBtn.disabled = true;
        } else {
          const isAccepted = item.type === "invite" && item.status === "ACCEPTED";
          acceptBtn.classList.toggle("is-selected", isAccepted);
          acceptBtn.setAttribute("aria-pressed", String(isAccepted));
          acceptBtn.title = t(item.type === "invite" ? "notifications.actions.acceptInvite" : "notifications.actions.acceptFollow");

          acceptBtn.addEventListener("click", () => runItemAction(item, card, acceptBtn, async () => {
            try {
              if (item.type === "invite") {
                await acceptInvite(item);
              } else if (item.type === "follow") {
                if (item.followerId != null && currentUserId != null) {
                  await acceptFollowRequest(currentUserId, item.followerId);
                }
              }

              await refreshNotifications({ quiet: true, force: true });
              showToast(
                item.type === "follow"
                  ? "notifications.toast.followAccepted"
                  : "notifications.toast.inviteAccepted",
                "success"
              );
            } catch (err) {
              console.error("Accept failed", err);
              showToast("notifications.toast.acceptFailed", "error");
            }
          }));
        }
      }

      if (dismissBtn) {
        if (item.quickDismiss) {
          dismissBtn.classList.add("btn-quick-dismiss");
          dismissBtn.setAttribute("aria-label", t("notifications.actions.dismissLabel"));
          dismissBtn.setAttribute("title", t("notifications.actions.dismiss"));
          dismissBtn.innerHTML = `
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
            </svg>
          `;
          dismissBtn.addEventListener("click", () => runItemAction(item, card, dismissBtn, async () => {
            try {
              if (item.notificationId != null) {
                await deleteBackendNotification(item.notificationId);
              }
              await refreshNotifications({ quiet: true, force: true });
            } catch (err) {
              console.error("Dismiss failed", err);
              showToast("notifications.toast.removeFailed", "error");
            }
          }));
        } else {
          setDismissButtonMode(dismissBtn, item);
          dismissBtn.addEventListener("click", async () => {
            if (busyItems.has(item.id)) return;
            try {
              if (item.type === "invite") {
                const confirmed = await confirmTwice(
                  {
                    title: "notifications.confirm.declineTitle",
                    message: "notifications.confirm.declineMessage",
                    confirmLabel: "notifications.actions.decline",
                    icon: "x"
                  },
                  {
                    title: "notifications.confirm.declineSureTitle",
                    message: "notifications.confirm.declineSureMessage",
                    confirmLabel: "notifications.confirm.declineSure",
                    icon: "x"
                  }
                );

                if (!confirmed) return;
              }

              if (item.type === "notification") {
                const confirmed = await confirmTwice(
                  {
                    title: "notifications.confirm.deleteTitle",
                    message: "notifications.confirm.deleteMessage",
                    confirmLabel: "notifications.page.delete",
                    icon: "trash"
                  },
                  {
                    title: "notifications.confirm.deleteSureTitle",
                    message: "notifications.confirm.deleteSureMessage",
                    confirmLabel: "notifications.confirm.deleteSure",
                    icon: "trash"
                  }
                );

                if (!confirmed) return;
              }

              await runItemAction(item, card, dismissBtn, async () => {
              let deleted = false;
              if (item.type === "invite") {
                deleted = await declineInvite(item);
              } else if (item.type === "follow") {
                if (item.followerId != null && currentUserId != null) {
                  await removeFollowRequest(currentUserId, item.followerId);
                  deleted = true;
                }
              } else if (item.type === "notification") {
                if (item.notificationId != null) {
                  await deleteBackendNotification(item.notificationId);
                  deleted = true;
                }
              }

              if (deleted) {
                await refreshNotifications({ quiet: true, force: true });
                showToast(
                  item.type === "follow"
                    ? "notifications.toast.followDeclined"
                    : item.type === "notification"
                      ? "notifications.toast.deleted"
                    : "notifications.toast.inviteDeclined",
                  "success"
                );
              }
              });
            } catch (err) {
              console.error("Reject failed", err);
              showToast("notifications.toast.declineFailed", "error");
            }
          });
        }
      }

      if (busyItems.has(item.id)) {
        setCardBusy(card, true);
        const loadingButton = busyItems.get(item.id) === "accept" ? acceptBtn : dismissBtn;
        loadingButton?.classList.add("is-loading");
      }

      currentGroup.appendChild(clone);
    });
  }

  // ---------- day sections ----------

  function localDayKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function dayGroupKey(item) {
    const time = notificationTimestamp(item);
    if (!time) return sortTimestamp(item) === Number.MAX_SAFE_INTEGER ? "open" : "unknown";
    return localDayKey(new Date(time));
  }

  function dayGroupLabel(key) {
    if (key === "open") return t("notifications.groups.open");
    if (key === "unknown") return t("notifications.groups.earlier");
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (key === localDayKey(today)) return t("notifications.groups.today");
    if (key === localDayKey(yesterday)) return t("notifications.groups.yesterday");
    const [year, month, day] = key.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return format.date(date, {
      weekday: "long",
      day: "numeric",
      month: "long",
      ...(year !== today.getFullYear() ? { year: "numeric" } : {})
    });
  }

  // ---------- busy state for accept / decline / delete ----------

  function setCardBusy(card, busy) {
    if (!card) return;
    card.classList.toggle("is-busy", busy);
    card.setAttribute("aria-busy", String(busy));
    card.querySelectorAll(".notif-actions button").forEach(button => {
      button.disabled = busy;
    });
  }

  /**
   * Runs one action per item at a time: the card's buttons are disabled and show a spinner until
   * the request finished and the list was reloaded, so double clicks cannot send it twice.
   */
  async function runItemAction(item, card, clickedButton, action) {
    if (busyItems.has(item.id)) return;
    busyItems.set(item.id, clickedButton?.classList.contains("btn-accept") ? "accept" : "dismiss");
    setCardBusy(card, true);
    clickedButton?.classList.add("is-loading");
    try {
      await action();
    } finally {
      busyItems.delete(item.id);
      // The list may have been redrawn meanwhile; draw it again so no card stays disabled.
      render();
    }
  }

  await refreshNotifications();

  window.addEventListener("focus", () => {
    refreshNotifications({ quiet: true });
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      refreshNotifications({ quiet: true });
    }
  });

  // Live updates: new notifications, invitations and follow requests appear right away.
  let liveRefreshTimer = null;
  window.addEventListener("partyhub:live", (event) => {
    const kind = event.detail?.kind;
    if (kind && kind !== "notifications" && kind !== "follows") return;
    clearTimeout(liveRefreshTimer);
    liveRefreshTimer = setTimeout(() => refreshNotifications({ quiet: true, force: true }), 250);
  });

  // Fallback polling: every 5 s without a live stream, every 30 s while it is connected.
  window.setInterval(() => {
    if (document.hidden) return;
    if (window.partyhubLive?.connected && Date.now() - lastRefreshAt < 30000) return;
    refreshNotifications({ quiet: true });
  }, 5000);
});
