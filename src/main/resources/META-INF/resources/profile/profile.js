document.addEventListener("DOMContentLoaded", async function () {
  const img = document.getElementById("profileImg");
  const displayNameElement = document.getElementById("displayName");
  const distinctNameElement = document.getElementById("distinctName");

  const searchInput = document.getElementById("searchInput");
  const searchResults = document.getElementById("searchResults");
  const searchDropdown = document.getElementById("searchDropdown");

  let searchTimeout = null;
  let viewedUserId = null;
  let viewedUser = null;
  let viewedUserFollowStatus = "not_following";
  let activeFollowMenu = null;

  const STORAGE_KEY = "loggedInUserId";

  // -----------------------------
  // Helpers
  // -----------------------------
  function defaultAvatarDataUri() {
    return (
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 120 120">
          <rect width="100%" height="100%" fill="#6b6b6b"/>
          <text x="50%" y="50%" fill="#fff" font-size="24" font-family="Arial" text-anchor="middle" dominant-baseline="central">No Img</text>
        </svg>`
      )
    );
  }

  function safeSetImgSrc(src) {
    if (img) {
      img.src = src;
    }
  }

  async function tryImageUrls(urls, timeout = 2500) {
    for (const url of urls) {
      try {
        const ok = await new Promise((resolve) => {
          const testImage = new Image();

          const timer = setTimeout(() => {
            testImage.onload = null;
            testImage.onerror = null;
            resolve(false);
          }, timeout);

          testImage.onload = () => {
            clearTimeout(timer);
            resolve(true);
          };

          testImage.onerror = () => {
            clearTimeout(timer);
            resolve(false);
          };

          testImage.src = url;
        });

        if (ok) {
          return url;
        }
      } catch {
        // ignore
      }
    }

    return null;
  }

  function normalizeToArray(payload) {
    if (Array.isArray(payload)) {
      return payload;
    }

    if (Array.isArray(payload?.data)) {
      return payload.data;
    }

    if (Array.isArray(payload?.items)) {
      return payload.items;
    }

    return [];
  }

  function parseFiniteNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function getStoredUserId() {
    try {
      const authUserId = window.authService?.getCurrentUserId?.();
      if (authUserId != null) {
        return parseFiniteNumber(authUserId);
      }

      const sessionValue = sessionStorage.getItem(STORAGE_KEY);
      const sessionNumber =
        sessionValue != null ? parseFiniteNumber(sessionValue) : null;

      if (sessionNumber != null) {
        return sessionNumber;
      }

      return null;
    } catch {
      return null;
    }
  }

  function setStoredUserId(id) {
    try {
      if (id == null) {
        sessionStorage.removeItem(STORAGE_KEY);
        return;
      }

      sessionStorage.setItem(STORAGE_KEY, String(id));
    } catch {
      // ignore
    }
  }

  function getPartyHostId(party) {
    return (
      party.host_user?.id ??
      party.hostUser?.id ??
      party.host?.id ??
      party.host_user_id ??
      party.hostUserId ??
      party.user_id ??
      party.userId ??
      null
    );
  }

  function filterCreatedParties(parties, userId) {
    if (!Array.isArray(parties)) {
      return [];
    }

    return parties.filter((party) => {
      const hostId = getPartyHostId(party);
      return String(hostId) === String(userId);
    });
  }

  window.getCurrentUserId = function () {
    return getStoredUserId();
  };

  window.setLoggedInUser = setStoredUserId;

  // -----------------------------
  // Backend routes
  // -----------------------------
  function setupBackendApi() {
    const existingBackend = window.backend || {};

    window.backend = {
      ...existingBackend,

      async getFollowers(userId) {
        const response = await window.authService.apiCall(
          `/api/users/${encodeURIComponent(userId)}/followers`
        );

        if (!response.ok) {
          console.warn("getFollowers failed:", response.status);
          return [];
        }

        const data = await response.json().catch(() => []);
        return normalizeToArray(data);
      },

      async getFollowings(userId) {
        const response = await window.authService.apiCall(
          `/api/users/${encodeURIComponent(userId)}/following`
        );

        if (!response.ok) {
          console.warn("getFollowings failed:", response.status);
          return [];
        }

        const data = await response.json().catch(() => []);
        return normalizeToArray(data);
      },

      async getFollowStatus(currentUserId, targetUserId) {
        if (!currentUserId || !targetUserId) {
          return { status: "not_following" };
        }

        // The server reports only the logged-in user's own relationship to the target.
        const response = await window.authService.apiCall(
          `/api/users/${encodeURIComponent(targetUserId)}/follow-status`
        );

        if (!response.ok) {
          console.warn("getFollowStatus failed:", response.status);
          return { status: "not_following" };
        }

        const data = await response.json().catch(() => null);
        if (data?.status === "following") return { status: "following" };
        if (data?.status === "pending") return { status: "pending" };
        return { status: "not_following" };
      },

      async followUser(targetUserId) {
        const currentUserId = getStoredUserId();

        if (!currentUserId || !targetUserId) {
          console.error("followUser: currentUserId oder targetUserId fehlt.");
          return { ok: false, status: 400 };
        }

        const response = await window.authService.apiCall(
          `/api/users/${encodeURIComponent(currentUserId)}/follow?targetUserId=${encodeURIComponent(targetUserId)}`,
          {
            method: "POST",
          }
        );

        if (response.status === 409) {
          return {
            ok: true,
            status: 409,
            alreadyRequested: true,
          };
        }

        // Public accounts are followed directly, private ones get a request.
        const body = await response.json().catch(() => null);
        return { ok: response.ok, status: response.status, following: body?.status === "following" };
      },

      async unfollowUser(targetUserId) {
        const currentUserId = getStoredUserId();

        if (!currentUserId || !targetUserId) {
          console.error("unfollowUser: currentUserId oder targetUserId fehlt.");
          return { ok: false, status: 400 };
        }

        return window.authService.apiCall(
          `/api/users/${encodeURIComponent(targetUserId)}/followers/${encodeURIComponent(currentUserId)}`,
          {
            method: "DELETE",
          }
        );
      },

      async getPartiesByUser(userId) {
        // Server-side checked: private accounts show their parties to accepted followers only.
        const response = await window.authService.apiCall(`/api/users/${encodeURIComponent(userId)}/parties`, {
          authRequired: true,
          cache: "no-store",
          headers: {
            "Cache-Control": "no-cache"
          },
        });

        if (!response.ok) {
          console.warn("getPartiesByUser failed:", response.status);
          return [];
        }

        const data = await response.json().catch(() => []);
        return normalizeToArray(data);
      },
    };
  }

  setupBackendApi();

  // -----------------------------
  // Search dropdown
  // -----------------------------
  function showSearchDropdown() {
    if (!searchDropdown) {
      return;
    }

    searchDropdown.classList.remove("hidden");
    searchDropdown.style.display = "block";
  }

  function hideSearchDropdown() {
    if (!searchDropdown) {
      return;
    }

    searchDropdown.classList.add("hidden");
    searchDropdown.style.display = "none";
  }

  // -----------------------------
  // Follow dropdown popup
  // -----------------------------
  function closeFollowMenu() {
    if (activeFollowMenu) {
      activeFollowMenu.remove();
      activeFollowMenu = null;
    }
  }

  function positionFollowMenu(anchor, menu) {
    const rect = anchor.getBoundingClientRect();

    menu.style.position = "fixed";
    menu.style.top = `${rect.bottom + 10}px`;
    menu.style.left = `${Math.max(12, rect.left + rect.width / 2 - 160)}px`;

    const maxLeft = window.innerWidth - 12 - 320;
    const currentLeft = parseFloat(menu.style.left);

    if (currentLeft > maxLeft) {
      menu.style.left = `${Math.max(12, maxLeft)}px`;
    }
  }

  // Back arrow at the top left: shown on someone else's profile, leads back to the own profile.
  function updateBackToOwnProfileButton() {
    const button = document.getElementById("backToOwnProfile");
    if (!button) return;
    const ownId = getStoredUserId();
    button.hidden = ownId == null || viewedUserId == null || String(ownId) === String(viewedUserId);
  }

  function backToOwnProfile() {
    const ownId = getStoredUserId();
    if (ownId == null) return;
    closeFollowMenu();
    const newUrl = new URL(window.location.href);
    newUrl.searchParams.delete("handle");
    newUrl.searchParams.delete("id");
    window.history.replaceState({}, "", newUrl);
    loadUserDataById(ownId, true);
    window.scrollTo({ top: 0 });
  }

  document.getElementById("backToOwnProfile")?.addEventListener("click", backToOwnProfile);

  function openUserProfileFromList(user) {
    if (!user) {
      return;
    }

    closeFollowMenu();

    if (user.distinctName) {
      loadUserDataByHandle(user.distinctName);

      const newUrl = new URL(window.location.href);
      newUrl.searchParams.set("handle", user.distinctName);
      newUrl.searchParams.delete("id");
      window.history.replaceState({}, "", newUrl);
      return;
    }

    if (user.id != null) {
      loadUserDataById(user.id);

      const newUrl = new URL(window.location.href);
      newUrl.searchParams.set("id", user.id);
      newUrl.searchParams.delete("handle");
      window.history.replaceState({}, "", newUrl);
    }
  }

  function createFollowMenuItem(user) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "follow-menu-item";
    item.setAttribute("role", "menuitem");
    item.tabIndex = 0;

    const avatar = document.createElement("img");
    avatar.className = "follow-menu-avatar";
    avatar.src = `/api/users/${user.id}/profile-picture`;
    avatar.alt = user.displayName || user.distinctName || "User";
    avatar.onerror = function () {
      this.onerror = null;
      this.src = defaultAvatarDataUri();
    };

    const info = document.createElement("div");
    info.className = "follow-menu-info";

    const name = document.createElement("div");
    name.className = "follow-menu-name";
    name.textContent =
      user.displayName || user.name || user.distinctName || "Unknown User";

    const distinct = document.createElement("div");
    distinct.className = "follow-menu-distinct";
    distinct.textContent = user.distinctName ? `@${user.distinctName}` : "";

    info.appendChild(name);
    info.appendChild(distinct);

    item.appendChild(avatar);
    item.appendChild(info);

    item.addEventListener("click", (event) => {
      event.stopPropagation();
      openUserProfileFromList(user);
    });

    item.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        item.click();
      }
    });

    return item;
  }

  // On the own followers list each entry gets a "Remove" button (removes that follower).
  function createRemovableFollowerRow(user) {
    const row = document.createElement("div");
    row.className = "follow-menu-row";
    row.appendChild(createFollowMenuItem(user));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "follow-menu-remove";
    remove.textContent = "Remove";
    const name = user.displayName || user.distinctName || "this user";
    remove.setAttribute("aria-label", `Remove ${name} as a follower`);

    remove.addEventListener("click", async (event) => {
      event.stopPropagation();
      if (remove.disabled) return;
      if (!window.confirm(`Remove ${name} as a follower?`)) return;

      remove.disabled = true;
      remove.classList.add("is-loading");
      remove.textContent = "Removing…";
      try {
        const me = getStoredUserId();
        const response = await window.authService.apiCall(
          `/api/users/${encodeURIComponent(me)}/followers/${encodeURIComponent(user.id)}`,
          { method: "DELETE" }
        );
        if (!response.ok && response.status !== 404) {
          throw new Error(`Remove follower failed: ${response.status}`);
        }
        row.remove();
        await refreshProfileFollowState();
      } catch (error) {
        console.error(error);
        remove.disabled = false;
        remove.classList.remove("is-loading");
        remove.textContent = "Remove";
        alert("The follower could not be removed. Please try again.");
      }
    });

    row.appendChild(remove);
    return row;
  }

  function showFollowMenu(anchor, users, title, { removable = false } = {}) {
    closeFollowMenu();

    const menu = document.createElement("div");
    menu.className = "follow-menu-dropdown";
    menu.setAttribute("role", "menu");
    menu.setAttribute("tabindex", "-1");

    const header = document.createElement("div");
    header.className = "follow-menu-header";
    header.textContent = title;

    const content = document.createElement("div");
    content.className = "follow-menu-content";

    if (!users || users.length === 0) {
      const empty = document.createElement("div");
      empty.className = "follow-menu-empty";
      empty.textContent = "No users found";
      content.appendChild(empty);
    } else {
      users.forEach((user) => {
        content.appendChild(removable ? createRemovableFollowerRow(user) : createFollowMenuItem(user));
      });
    }

    menu.appendChild(header);
    menu.appendChild(content);
    document.body.appendChild(menu);

    positionFollowMenu(anchor, menu);
    menu._anchorEl = anchor;
    menu.classList.add("follow-menu-open");

    try {
      menu.focus();

      const firstItem = menu.querySelector(".follow-menu-item");

      if (firstItem) {
        firstItem.focus();
      }
    } catch {
      // ignore
    }

    menu.addEventListener("keydown", (event) => {
      const items = Array.from(menu.querySelectorAll(".follow-menu-item"));
      const index = items.indexOf(document.activeElement);

      if (event.key === "Escape") {
        event.preventDefault();
        closeFollowMenu();
        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();

        const next =
          items[Math.min(items.length - 1, Math.max(0, index + 1))] || items[0];

        next?.focus();
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();

        const previous =
          items[Math.min(items.length - 1, Math.max(0, index - 1))] ||
          items[items.length - 1];

        previous?.focus();
      }
    });

    activeFollowMenu = menu;
  }

  window.addEventListener("resize", () => {
    if (activeFollowMenu) {
      const anchor = activeFollowMenu._anchorEl;

      if (anchor) {
        positionFollowMenu(anchor, activeFollowMenu);
      }
    }
  });

  document.addEventListener("click", (event) => {
    if (activeFollowMenu && !activeFollowMenu.contains(event.target)) {
      closeFollowMenu();
    }
  });

  // -----------------------------
  // Follow status
  // -----------------------------
  async function syncViewedUserFollowStatus() {
    const loggedInUserId = getStoredUserId();

    if (loggedInUserId == null || viewedUserId == null) {
      viewedUserFollowStatus = "not_following";
      return viewedUserFollowStatus;
    }

    if (String(loggedInUserId) === String(viewedUserId)) {
      viewedUserFollowStatus = "self";
      return viewedUserFollowStatus;
    }

    try {
      const result = await window.backend.getFollowStatus(loggedInUserId, viewedUserId);
      viewedUserFollowStatus = result?.status || "not_following";
      return viewedUserFollowStatus;
    } catch (error) {
      console.error("syncViewedUserFollowStatus failed", error);
      viewedUserFollowStatus = "not_following";
      return viewedUserFollowStatus;
    }
  }

  function getActionButtonLabel() {
    if (viewedUserFollowStatus === "following") {
      return "Unfollow";
    }

    if (viewedUserFollowStatus === "pending") {
      return "Requested";
    }

    return "Follow";
  }

  async function refreshProfileFollowState() {
    if (viewedUserId == null) {
      return;
    }

    try {
      await syncViewedUserFollowStatus();
      await renderActionButton();
      const wasLocked = document.body.classList.contains("profile-locked");
      await renderFollowCounts();
      if (wasLocked && !isContentLocked()) {
        await loadUserParties().catch(() => {});
        await refreshCreatedPartiesCount(viewedUserId).catch(() => {});
      }
    } catch (error) {
      console.error("refreshProfileFollowState failed", error);
    }
  }

  /** Private account and the viewer is neither the owner nor an accepted follower. */
  function isContentLocked() {
    return Boolean(viewedUser?.isPrivate) && !["self", "following"].includes(viewedUserFollowStatus);
  }

  async function fetchCount(kind) {
    const response = await window.authService.apiCall(`/api/users/${encodeURIComponent(viewedUserId)}/${kind}/count`);
    if (!response.ok) return 0;
    const data = await response.json().catch(() => null);
    return Number(data?.count ?? 0);
  }

  /** Counts are public; the lists behind them only when the profile content is visible. */
  async function renderFollowCounts() {
    const locked = isContentLocked();
    applyPrivacyLock(locked);
    const [followersTotal, followingTotal] = await Promise.all([fetchCount("followers"), fetchCount("following")]);
    const followersCountEl = document.getElementById("followersCount");
    const followingCountEl = document.getElementById("followingCount");
    if (followersCountEl) followersCountEl.textContent = String(followersTotal);
    if (followingCountEl) followingCountEl.textContent = String(followingTotal);

    if (locked) {
      [followersCountEl, followingCountEl].forEach((el) => {
        if (!el) return;
        el.onclick = null;
        el.style.cursor = "default";
      });
      return;
    }
    const followers = await window.backend.getFollowers(viewedUserId);
    const followings = await window.backend.getFollowings(viewedUserId);
    attachFollowCountMenus(followers, followings);
  }

  function applyPrivacyLock(locked) {
    document.body.classList.toggle("profile-locked", locked);
    const tabs = document.getElementById("profileTabs");
    let notice = document.getElementById("privateNotice");
    if (locked && !notice && tabs) {
      notice = document.createElement("div");
      notice.id = "privateNotice";
      notice.className = "private-notice";
      notice.setAttribute("role", "note");
      const title = document.createElement("strong");
      title.textContent = "This account is private";
      const text = document.createElement("p");
      text.textContent = "Follow this account to see their parties, followers and following.";
      notice.append(title, text);
      tabs.parentNode.insertBefore(notice, tabs);
    }
    if (notice) notice.hidden = !locked;
    if (tabs) tabs.hidden = locked;
  }

  function attachFollowCountMenus(followers, followings) {
    const followersCountEl = document.getElementById("followersCount");
    const followingCountEl = document.getElementById("followingCount");

    if (followersCountEl) {
      followersCountEl.style.cursor = "pointer";

      followersCountEl.onclick = (event) => {
        event.stopPropagation();
        const ownProfile = String(viewedUserId) === String(getStoredUserId());
        showFollowMenu(followersCountEl, followers, "Followers", { removable: ownProfile });

        if (activeFollowMenu) {
          activeFollowMenu._anchorEl = followersCountEl;
        }
      };
    }

    if (followingCountEl) {
      followingCountEl.style.cursor = "pointer";

      followingCountEl.onclick = (event) => {
        event.stopPropagation();
        showFollowMenu(followingCountEl, followings, "Following");

        if (activeFollowMenu) {
          activeFollowMenu._anchorEl = followingCountEl;
        }
      };
    }
  }

  // -----------------------------
  // QR helper for profile owner
  // -----------------------------
  async function initQrHelper() {
    const showBtn = document.getElementById("showQrBtn");
    const preview = document.getElementById("qrPreview");
    const qrImg = document.getElementById("profileQrImg");
    const info = document.getElementById("profileQrInfo");

    const loggedInUserId = getStoredUserId();

    if (
      !loggedInUserId ||
      viewedUserId == null ||
      String(loggedInUserId) !== String(viewedUserId)
    ) {
      if (showBtn) {
        showBtn.style.display = "none";
      }

      return;
    }

    if (showBtn) {
      showBtn.style.display = "inline-block";
    }

    if (!showBtn) {
      return;
    }

    try {
      showBtn.replaceWith(showBtn.cloneNode(true));
    } catch {
      // ignore
    }

    const btn = document.getElementById("showQrBtn");

    if (!btn) {
      return;
    }

    btn.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();

      btn.disabled = true;

      const originalText = btn.textContent;
      btn.textContent = "Generating...";

      if (info) {
        info.textContent = "";
      }

      try {
        if (!window.authService || !window.authService.apiCall) {
          if (info) {
            info.textContent = "Auth not available. Please login.";
          }

          return;
        }

        let userId = getStoredUserId();

        if (!userId) {
          const urlParams = new URLSearchParams(window.location.search);
          const urlUserId = urlParams.get("userId");

          if (urlUserId) {
            sessionStorage.setItem(STORAGE_KEY, urlUserId);
            userId = getStoredUserId();
          } else {
            if (info) {
              info.textContent = "Please log in to generate QR code.";
            }

            return;
          }
        }

        const response = await window.authService.apiCall(
          `/api/qr/generate?userId=${encodeURIComponent(userId)}`
        );

        if (!response.ok) {
          if (info) {
            info.textContent =
              response.status === 401 ? "Please log in." : "Could not generate QR.";
          }

          return;
        }

        const data = await response.json();
        const payload = encodeURIComponent(data.payload);
        const imageUrl =
          data.imageUrl ||
          `https://chart.googleapis.com/chart?cht=qr&chs=300x300&chl=${payload}`;

        if (qrImg) {
          qrImg.src = imageUrl;
        }

        if (info) {
          info.textContent = `User: ${data.username} (ID: ${data.userId})`;
        }

        if (preview) {
          preview.style.display = "block";
        }
      } catch (error) {
        console.error("showQr failed", error);

        if (info) {
          info.textContent = "Error generating QR.";
        }
      } finally {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    });
  }

  // -----------------------------
  // Init profile load
  // -----------------------------
  // True when the page shows the signed-in user's own profile (no handle or id in the URL).
  let ownProfileRequested = false;

  function initProfileLoad() {
    const urlParams = new URLSearchParams(window.location.search);
    const userHandle = urlParams.get("handle");
    const userIdParam = urlParams.get("id");

    if (userHandle) {
      loadUserDataByHandle(userHandle);
      return;
    }

    if (userIdParam) {
      const number = parseFiniteNumber(userIdParam);

      if (number != null) {
        loadUserDataById(number);
      } else {
        failUserLoad("Invalid id param");
      }

      return;
    }

    ownProfileRequested = true;
    const stored = getStoredUserId();

    if (stored != null) {
      loadUserDataById(stored, true);
      return;
    }

    // The account has no PartyHub profile (yet); never fall back to someone else's profile.
    failUserLoad("Own profile unavailable");
  }

  /** The own profile could not be loaded: offer a retry and a way out instead of a dead end. */
  function renderOwnProfileRecovery() {
    document.getElementById("actionButton")?.replaceChildren();
    document.getElementById("ownProfileRecovery")?.remove();
    const summary = document.querySelector("#profileContainer .profile-summary");
    if (!summary) return;
    const container = document.createElement("div");
    container.id = "ownProfileRecovery";
    container.className = "own-profile-recovery";
    summary.after(container);
    const hint = document.createElement("p");
    hint.className = "muted";
    hint.textContent = "We couldn't load your profile. Please try again or log out.";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "follow-action-main";
    retry.textContent = "Try again";
    retry.addEventListener("click", () => window.location.reload());
    const logout = document.createElement("button");
    logout.type = "button";
    logout.className = "logout-btn";
    logout.textContent = "Log out";
    logout.addEventListener("click", () => window.authService.logout());
    container.append(hint, retry, logout);
  }

  function failUserLoad(reason) {
    console.error("User load failed:", reason);

    viewedUserId = null;
    viewedUser = null;
    viewedUserFollowStatus = "not_following";
    applyPrivacyLock(false);
    const tabs = document.getElementById("profileTabs");
    if (tabs) tabs.hidden = true;
    document.getElementById("settingsGear")?.remove();

    // Missing and blocked profiles look the same on purpose.
    if (displayNameElement) {
      displayNameElement.textContent = "";
    }

    if (distinctNameElement) {
      distinctNameElement.textContent = "This profile isn't available";
    }

    safeSetImgSrc(defaultAvatarDataUri());

    const followersCountEl = document.getElementById("followersCount");
    const followingCountEl = document.getElementById("followingCount");
    const postsCountEl = document.getElementById("postsCount");

    if (followersCountEl) {
      followersCountEl.textContent = "0";
    }

    if (followingCountEl) {
      followingCountEl.textContent = "0";
    }

    if (postsCountEl) {
      postsCountEl.textContent = "0";
    }

    renderParties([]);
    if (ownProfileRequested) {
      renderOwnProfileRecovery();
    } else {
      renderActionButton().catch(() => {});
    }
    closeFollowMenu();
  }

  function getPartyDate(party) {
    const value = party?.time_start || party?.timeStart || party?.date;
    if (!value) {
      return null;
    }

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatDate(date) {
    if (!date) {
      return "-";
    }

    return date.toLocaleDateString("de-AT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  }

  function formatTime(date) {
    if (!date || Number.isNaN(date.getTime())) {
      return "-";
    }

    return date.toLocaleTimeString("de-AT", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function formatDateTime(value) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) {
      return "-";
    }

    return `${formatDate(date)}, ${formatTime(date)}`;
  }

  function getPartyTimeRange(party) {
    const start = party?.time_start || party?.timeStart;
    const end = party?.time_end || party?.timeEnd;

    if (!start && !end) {
      return "-";
    }

    if (start && end) {
      return `${formatDateTime(start)} - ${formatDateTime(end)}`;
    }

    return formatDateTime(start || end);
  }

  function getPartyLocation(party) {
    const direct =
      party?.location_address ||
      party?.locationAddress ||
      party?.location_adress ||
      party?.locationAdress ||
      party?.address ||
      party?.adress ||
      party?.place;

    if (direct) {
      return direct;
    }

    if (typeof party?.location === "string") {
      return party.location;
    }

    if (party?.location?.address) {
      return party.location.address;
    }

    if (party?.location?.latitude != null && party?.location?.longitude != null) {
      return `${Number(party.location.latitude).toFixed(4)}, ${Number(party.location.longitude).toFixed(4)}`;
    }

    if (party?.latitude != null && party?.longitude != null) {
      return `${Number(party.latitude).toFixed(4)}, ${Number(party.longitude).toFixed(4)}`;
    }

    return "-";
  }

  function getPartyVisibility(party) {
    return String(party?.visibility || "PUBLIC").toUpperCase();
  }

  function formatFee(fee) {
    const value = Number(fee || 0);
    if (!Number.isFinite(value) || value <= 0) {
      return "Free";
    }

    return new Intl.NumberFormat("de-AT", {
      style: "currency",
      currency: "EUR",
      maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    }).format(value);
  }

  function getAgeRange(party) {
    const min = party?.min_age;
    const max = party?.max_age;

    if (min != null && max != null) {
      return `${min} - ${max}`;
    }

    if (min != null) {
      return `from ${min}`;
    }

    if (max != null) {
      return `up to ${max}`;
    }

    return "No limit";
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function detailItem(label, value) {
    return `
      <div class="party-detail-item">
        <span class="party-detail-label">${escapeHtml(label)}</span>
        <span class="party-detail-value">${escapeHtml(value || "-")}</span>
      </div>
    `;
  }

  function buildPartyDetailsHtml(party) {
    const safeWebsite = window.inputSafety.website(party?.website);
    const website = safeWebsite
      ? `<a class="party-detail-link" href="${escapeHtml(safeWebsite)}" target="_blank" rel="noopener">${escapeHtml(safeWebsite)}</a>`
      : `<span class="party-detail-value">-</span>`;

    return `
      <div class="party-detail-description">
        <span class="party-detail-label">Description</span>
        <p>${escapeHtml(party?.description || "No description")}</p>
      </div>
      ${detailItem("Theme", party?.theme || "General")}
      ${detailItem("Visibility", getPartyVisibility(party))}
      ${detailItem("When", getPartyTimeRange(party))}
      ${detailItem("Location", getPartyLocation(party))}
      ${detailItem("Guests", party?.max_people ? `up to ${party.max_people}` : "Unlimited")}
      ${detailItem("Age", getAgeRange(party))}
      ${detailItem("Fee", formatFee(party?.fee))}
      <div class="party-detail-item">
        <span class="party-detail-label">Website</span>
        ${website}
      </div>
    `;
  }

  // -----------------------------
  // Load user
  // -----------------------------
  function loadUserDataByHandle(userHandle) {
    ownProfileRequested = false;
    window.authService.apiCall(`/api/users/handle/${encodeURIComponent(userHandle)}`)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        return response.json();
      })
      .then(updateUserProfile)
      .catch((error) => {
        console.error("Failed to load user by handle:", error);
        failUserLoad(error?.message || error);
      });
  }

  function loadUserDataById(userId, own = false) {
    ownProfileRequested = own;
    window.authService.apiCall(`/api/users/${encodeURIComponent(userId)}`)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        return response.json();
      })
      .then(updateUserProfile)
      .catch((error) => {
        console.error("Failed to load user by id:", error);
        failUserLoad(error?.message || error);
      });
  }

  async function updateUserProfile(user) {
    document.getElementById("ownProfileRecovery")?.remove();
    viewedUserId = user?.id ?? null;
    viewedUser = user || null;
    updateBackToOwnProfileButton();
    const favoritesTab = document.getElementById("tabFavorites");
    if (favoritesTab) favoritesTab.style.display = String(viewedUserId) === String(getStoredUserId()) ? "" : "none";
    document.getElementById("favoritesContainer")?.replaceChildren();
    viewedUserFollowStatus = "not_following";
    closeFollowMenu();

    if (displayNameElement) {
      displayNameElement.textContent = user?.displayName || user?.name || "";
    }

    if (distinctNameElement) {
      distinctNameElement.textContent = user?.distinctName
        ? `@${user.distinctName}`
        : "";
    }

    if (!viewedUserId) {
      safeSetImgSrc(defaultAvatarDataUri());
    } else {
      const profilePictureUrl = await tryImageUrls([
        `/api/users/${viewedUserId}/profile-picture`,
      ]);

      safeSetImgSrc(profilePictureUrl || defaultAvatarDataUri());
    }

    await syncViewedUserFollowStatus();
    await renderActionButton();

    if (!isContentLocked()) {
      await loadUserParties().catch((error) => {
        console.debug("loadUserParties failed", error);
      });
    }

    try {
      await renderFollowCounts();
    } catch (error) {
      console.debug("load follow lists failed", error);
    }

    if (viewedUserId != null && isContentLocked()) {
      const postsCountEl = document.getElementById("postsCount");
      if (postsCountEl) postsCountEl.textContent = "–";
    } else if (viewedUserId != null) {
      try {
        await refreshCreatedPartiesCount(viewedUserId);
      } catch (error) {
        console.debug("refreshCreatedPartiesCount failed", error);
      }
    }

    try {
      await initQrHelper();
    } catch (error) {
      console.debug("initQrHelper failed", error);
    }
  }

  // -----------------------------
  // Counts / button
  // -----------------------------
  async function refreshCreatedPartiesCount(userId) {
    const postsCountEl = document.getElementById("postsCount");

    if (!postsCountEl) {
      return;
    }

    try {
      const parties = await window.backend.getPartiesByUser(userId);
      const ownParties = filterCreatedParties(parties, userId);

      postsCountEl.textContent = String(ownParties.length);
    } catch (error) {
      console.error("refreshCreatedPartiesCount failed", error);
      postsCountEl.textContent = "0";
    }
  }

  /** Gear icon at the top right of the own profile; never shown on other profiles. */
  function renderSettingsGear(show) {
    const existing = document.getElementById("settingsGear");
    if (!show) {
      existing?.remove();
      return;
    }
    if (existing) return;
    const summary = document.querySelector("#profileContainer .profile-summary");
    if (!summary) return;
    const gear = document.createElement("a");
    gear.id = "settingsGear";
    gear.className = "settings-gear";
    gear.href = "/settings/index.html";
    gear.setAttribute("aria-label", "Settings");
    gear.title = "Settings";
    gear.innerHTML =
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8"/>' +
      '<path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    summary.prepend(gear);
  }

  /** "…" menu on another user's profile: "Report", and "Block" behind a confirmation. */
  function createProfileMoreMenu(profileUserId) {
    const wrap = document.createElement("div");
    wrap.className = "profile-more";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "profile-more-btn";
    button.setAttribute("aria-label", "More options");
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    button.textContent = "…";
    const menu = document.createElement("div");
    menu.className = "profile-more-menu";
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    const report = document.createElement("button");
    report.type = "button";
    report.setAttribute("role", "menuitem");
    report.className = "profile-more-item";
    report.textContent = "Report";
    const block = document.createElement("button");
    block.type = "button";
    block.setAttribute("role", "menuitem");
    block.className = "profile-more-item danger";
    block.textContent = "Block";
    menu.append(report, block);
    wrap.append(button, menu);

    const close = () => {
      menu.hidden = true;
      button.setAttribute("aria-expanded", "false");
    };
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      menu.hidden = !menu.hidden;
      button.setAttribute("aria-expanded", String(!menu.hidden));
      if (!menu.hidden) report.focus();
    });
    document.addEventListener("click", close);
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        close();
        button.focus();
      }
    });

    const blockUser = async () => {
      const response = await window.authService.apiCall(`/api/me/blocks/${encodeURIComponent(profileUserId)}`, { method: "PUT" });
      if (!response.ok) {
        window.alert("Blocking failed. Please try again.");
        return;
      }
      window.location.replace("/settings/blocked.html");
    };

    block.addEventListener("click", async (event) => {
      event.stopPropagation();
      close();
      const name = viewedUser?.displayName || viewedUser?.distinctName || "this user";
      const confirmed = window.confirm(
        `Block ${name}?\n\nYou will unfollow each other and neither of you can see the other's profile or parties. ${name} won't be told.`);
      if (!confirmed) return;
      await blockUser();
    });

    report.addEventListener("click", async (event) => {
      event.stopPropagation();
      close();
      const handle = viewedUser?.distinctName ? `@${viewedUser.distinctName}` : "";
      const name = [viewedUser?.displayName, handle].filter(Boolean).join(" · ");
      // The dialog explains blocking before the user chooses "Block too", so no second confirmation.
      const result = await window.openReportDialog({
        targetType: "USER", targetId: Number(profileUserId), targetName: name, offerBlock: true });
      if (result.block) await blockUser();
    });
    return wrap;
  }

  async function renderActionButton() {
    const container = document.getElementById("actionButton");

    if (!container) {
      return;
    }

    container.innerHTML = "";

    const loggedInUserId = getStoredUserId();
    const profileUserId = viewedUserId;

    if (profileUserId == null) {
      return;
    }

    if (loggedInUserId == null) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "edit-account-btn";
      btn.textContent = "Sign in with QR";
      btn.disabled = true;
      container.appendChild(btn);
      return;
    }

    if (String(loggedInUserId) === String(profileUserId)) {
      // Editing, the dashboard and logout live in the settings, reached by the gear icon.
      renderSettingsGear(true);
      return;
    }

    renderSettingsGear(false);
    if (profileUserId != null) {
      container.appendChild(createProfileMoreMenu(profileUserId));
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "follow-action-main";
    btn.textContent = getActionButtonLabel();
    btn.disabled = viewedUserFollowStatus === "pending";
    container.appendChild(btn);

    btn.onclick = async (event) => {
      event.stopPropagation();
      btn.disabled = true;

      try {
        await syncViewedUserFollowStatus();

        if (viewedUserFollowStatus === "following") {
          const response = await window.backend.unfollowUser(profileUserId);

          if (!response?.ok) {
            console.warn("unfollow failed", response);
          } else {
            viewedUserFollowStatus = "not_following";
          }

          await refreshProfileFollowState();
          return;
        }

        if (viewedUserFollowStatus === "not_following") {
          const response = await window.backend.followUser(profileUserId);

          if (response?.alreadyRequested) {
            viewedUserFollowStatus = "pending";
          } else if (!response?.ok) {
            console.warn("follow failed", response);
          } else if (response.following) {
            // A direct follow unlocks the profile content; reload it.
            viewedUserFollowStatus = "following";
            await refreshProfileFollowState();
            return;
          } else {
            viewedUserFollowStatus = "pending";
          }

          await renderActionButton();
          return;
        }
      } catch (error) {
        console.error("follow action failed", error);
      } finally {
        if (viewedUserFollowStatus !== "pending") {
          btn.disabled = false;
        }
      }
    };
  }

  // -----------------------------
  // Search
  // -----------------------------
  function displaySearchResults(results) {
    if (!searchResults) {
      return;
    }

    if (!results || results.length === 0) {
      hideSearchDropdown();
      return;
    }

    searchResults.innerHTML = "";

    results.forEach((user) => {
      const item = document.createElement("div");
      item.className = "search-result-item";

      const avatar = document.createElement("img");
      avatar.src = `/api/users/${encodeURIComponent(user.id)}/profile-picture`;
      avatar.className = "search-result-avatar";
      avatar.addEventListener("error", () => { avatar.src = defaultAvatarDataUri(); }, { once: true });
      const info = document.createElement("div");
      info.className = "search-result-info";
      const name = document.createElement("div");
      name.className = "search-result-name";
      name.textContent = user.displayName || user.name || user.distinctName || "";
      const handle = document.createElement("div");
      handle.className = "search-result-distinct-name";
      handle.textContent = `@${user.distinctName || ""}`;
      info.append(name, handle);
      item.append(avatar, info);

      const action = document.createElement("div");
      action.className = "search-action";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "follow-toggle-btn";
      btn.textContent = "Loading...";
      btn.disabled = true;

      action.appendChild(btn);
      item.appendChild(action);

      setupSearchFollowButton(btn, user);

      item.addEventListener("click", () => {
        hideSearchDropdown();

        if (user.distinctName) {
          loadUserDataByHandle(user.distinctName);

          const newUrl = new URL(window.location.href);
          newUrl.searchParams.set("handle", user.distinctName);
          newUrl.searchParams.delete("id");
          window.history.replaceState({}, "", newUrl);
        } else if (user.id != null) {
          loadUserDataById(user.id);

          const newUrl = new URL(window.location.href);
          newUrl.searchParams.set("id", user.id);
          newUrl.searchParams.delete("handle");
          window.history.replaceState({}, "", newUrl);
        }
      });

      searchResults.appendChild(item);
    });

    showSearchDropdown();
  }

  async function setupSearchFollowButton(btn, user) {
    const currentUserId = getStoredUserId();

    if (currentUserId == null || String(currentUserId) === String(user.id)) {
      btn.textContent = "";
      btn.disabled = true;
      btn.style.visibility = "hidden";
      return;
    }

    try {
      let status = await window.backend.getFollowStatus(currentUserId, user.id);
      let statusValue = status?.status || "not_following";

      btn.textContent =
        statusValue === "following"
          ? "Unfollow"
          : statusValue === "pending"
          ? "Requested"
          : "Follow";

      btn.disabled = statusValue === "pending";
      btn.style.visibility = "visible";

      btn.addEventListener("click", async (event) => {
        event.stopPropagation();
        btn.disabled = true;

        try {
          status = await window.backend.getFollowStatus(currentUserId, user.id);
          statusValue = status?.status || "not_following";

          if (statusValue === "following") {
            const response = await window.backend.unfollowUser(user.id);

            if (!response?.ok) {
              console.warn("unfollow failed", response);
            } else {
              statusValue = "not_following";
            }
          } else if (statusValue === "not_following") {
            const response = await window.backend.followUser(user.id);

            if (response?.alreadyRequested) {
              statusValue = "pending";
            } else if (!response?.ok) {
              console.warn("follow failed", response);
            } else {
              statusValue = response.following ? "following" : "pending";
            }
          }

          btn.textContent =
            statusValue === "following"
              ? "Unfollow"
              : statusValue === "pending"
              ? "Requested"
              : "Follow";

          btn.disabled = statusValue === "pending";

          if (viewedUserId != null && String(viewedUserId) === String(user.id)) {
            viewedUserFollowStatus = statusValue;
            await renderActionButton();
          }
        } catch (error) {
          console.error("search follow toggle failed", error);
        } finally {
          if (btn.textContent !== "Requested") {
            btn.disabled = false;
          }
        }
      });
    } catch (error) {
      btn.textContent = "";
      btn.disabled = true;
      btn.style.visibility = "hidden";
    }
  }

  async function performSearch(query) {
    try {
      const response = await window.authService.apiCall(`/api/users?q=${encodeURIComponent(query)}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      displaySearchResults(Array.isArray(data) ? data : []);
    } catch (error) {
      console.debug("performSearch failed", error);
      hideSearchDropdown();
    }
  }

  if (searchInput) {
    searchInput.addEventListener("input", (event) => {
      const query = event.target.value.trim();

      if (searchTimeout) {
        clearTimeout(searchTimeout);
      }

      if (!query) {
        hideSearchDropdown();
        return;
      }

      searchTimeout = setTimeout(() => performSearch(query), 600);
    });

    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        hideSearchDropdown();
        searchInput.blur();
      }
    });
  }

  document.addEventListener("click", (event) => {
    const searchBar = document.getElementById("searchBar");

    if (
      searchDropdown &&
      !searchDropdown.classList.contains("hidden") &&
      (!searchBar || !searchBar.contains(event.target))
    ) {
      hideSearchDropdown();
    }
  });

  // -----------------------------
  // Username dropdown
  // -----------------------------
  const usernameBtn = document.getElementById("usernameBtn");
  const usernameDropdown = document.getElementById("usernameDropdown");
  const usernameList = document.getElementById("usernameList");

  function closeUsernameDropdown() {
    if (!usernameDropdown) {
      return;
    }

    try {
      const active = document.activeElement;

      if (active && usernameDropdown.contains(active)) {
        usernameBtn?.focus();
      }
    } catch {
      // ignore
    }

    usernameDropdown.classList.add("hidden");

    if ("inert" in usernameDropdown) {
      usernameDropdown.inert = true;
      usernameDropdown.setAttribute("aria-hidden", "true");
    } else {
      usernameDropdown.setAttribute("aria-hidden", "true");
    }

    usernameBtn?.setAttribute("aria-expanded", "false");
  }

  function openUsernameDropdown() {
    if (!usernameDropdown) {
      return;
    }

    if ("inert" in usernameDropdown) {
      usernameDropdown.inert = false;
    }

    usernameDropdown.classList.remove("hidden");
    usernameDropdown.setAttribute("aria-hidden", "false");
    usernameBtn?.setAttribute("aria-expanded", "true");

    try {
      const first = usernameList?.querySelector(
        "button, [tabindex]:not([tabindex='-1'])"
      );

      if (first) {
        first.focus();
      }
    } catch {
      // ignore
    }
  }

  async function fetchUsersAll() {
    const response = await window.authService.apiCall("/api/users");

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json().catch(() => null);
    return normalizeToArray(data);
  }

  function renderUsernameList(users) {
    if (!usernameList) {
      return;
    }

    usernameList.innerHTML = "";

    users.forEach((user) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "username-item";
      const label = document.createElement("span");
      label.textContent = `@${user.distinctName || user.displayName || user.id}`;
      btn.appendChild(label);

      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        closeUsernameDropdown();

        setStoredUserId(user.id);
        loadUserDataById(user.id);

        const newUrl = new URL(window.location.href);
        newUrl.searchParams.set("id", user.id);
        newUrl.searchParams.delete("handle");
        window.history.replaceState({}, "", newUrl);
      });

      usernameList.appendChild(btn);
    });
  }

  if (usernameDropdown) {
    usernameDropdown.addEventListener("click", (event) => {
      event.stopPropagation();
    });
  }

  if (usernameBtn && usernameDropdown) {
    usernameBtn.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();

      const isOpen = !usernameDropdown.classList.contains("hidden");

      if (isOpen) {
        closeUsernameDropdown();
        return;
      }

      try {
        const users = await fetchUsersAll();
        renderUsernameList(users);
      } catch (error) {
        console.error("Failed to fetch /api/users:", error);
        renderUsernameList([]);
      }

      openUsernameDropdown();
    });

    document.addEventListener("click", () => closeUsernameDropdown());
  }

  // -----------------------------
  // Parties
  // -----------------------------
  let hostedParties = [];
  const partyPeriod = document.getElementById("partyPeriod");
  partyPeriod?.addEventListener("change", () => renderParties());
  window.addEventListener("pageshow", event => {
    if (event.persisted && document.getElementById("tabParties")?.classList.contains("active")) {
      loadUserParties();
    }
  });

  async function loadUserParties() {
    if (viewedUserId == null) {
      console.warn("loadUserParties: no viewedUserId");
      renderParties([]);
      return;
    }

    const profileId = viewedUserId;
    try {
      const parties = await window.backend.getPartiesByUser(profileId);
      if (viewedUserId !== profileId) return;
      const ownParties = filterCreatedParties(parties, profileId);

      renderParties(ownParties);
    } catch (error) {
      console.error("Failed to load user parties:", error);
      if (viewedUserId === profileId) renderParties([]);
    }
  }

  function renderParties(parties = hostedParties) {
    hostedParties = parties;
    const period = partyPeriod?.value || "all";
    parties = parties.filter(party =>
      period === "all" || party.past === (period === "past"));
    const container = document.getElementById("partiesContainer");
    const template = document.getElementById("party-template");
    const noMsg = document.querySelector("#tabContentParties .no-parties");

    if (!container || !template) {
      return;
    }

    container.innerHTML = "";

    if (!parties || parties.length === 0) {
      if (noMsg) {
        noMsg.textContent = {
          all: "No parties available",
          past: "No past parties",
          upcoming: "No upcoming parties",
        }[period];
        noMsg.style.display = "block";
      }

      return;
    }

    if (noMsg) {
      noMsg.style.display = "none";
    }

    const loggedInUserId = getStoredUserId();
    const isOwnProfile =
      loggedInUserId != null &&
      viewedUserId != null &&
      String(loggedInUserId) === String(viewedUserId);

    parties.forEach((party) => {
      const node = createProfilePartyCard(template, party);
      const deleteBtn = node.querySelector(".delete-btn");

      if (deleteBtn) {
        if (!isOwnProfile) {
          deleteBtn.style.display = "none";
        } else {
          deleteBtn.onclick = async (event) => {
            event.stopPropagation();

            if (!confirm("Delete?")) {
              return;
            }

            const response = await window.authService.apiCall(`/api/parties/${encodeURIComponent(party.id)}`, {
              method: "DELETE",
            });

            if (response.ok) {
              await loadUserParties();
              await refreshCreatedPartiesCount(viewedUserId);
            } else {
              console.error("Delete failed:", response.status);
            }
          };
        }
      }

      const editBtn = node.querySelector(".edit-btn");

      if (editBtn) {
        if (!isOwnProfile) {
          editBtn.style.display = "none";
        } else {
          editBtn.onclick = (event) => {
            event.stopPropagation();

            try {
              localStorage.setItem("editingParty", JSON.stringify(party));
              localStorage.setItem("editingFrom", "profile");

              if (party && party.id != null) {
                localStorage.setItem("editingPartyId", String(party.id));
              }
            } catch {
              // ignore
            }

            window.location.href = `/addParty/addParty.html?id=${encodeURIComponent(party.id)}`;
          };
        }
      }

      container.appendChild(node);
    });
  }

  function createProfilePartyCard(template, party) {
    const node = template.content.cloneNode(true);

    const article = node.querySelector(".party-card");
    const link = node.querySelector(".party-open-link");
    link.textContent = party.title || party.name || "Party";
    link.title = link.textContent;

    if (party.id != null) {
      article.dataset.id = party.id;
      link.href = `/advancedPartyInfos/advancedPartyInfos.html?id=${encodeURIComponent(party.id)}`;
    }

    if (party.hasCoverPhoto && party.id != null) {
      const preview = document.createElement("img");
      preview.alt = "";
      window.authService.apiCall(`/api/parties/${encodeURIComponent(party.id)}/cover`, {
        authRequired: false,
      }).then(async response => {
        if (!response.ok) return;
        const blob = await response.blob();
        if (!article.isConnected) return;
        const url = URL.createObjectURL(blob);
        preview.addEventListener("load", () => URL.revokeObjectURL(url), { once: true });
        preview.addEventListener("error", () => {
          URL.revokeObjectURL(url);
          preview.remove();
        }, { once: true });
        preview.src = url;
        article.querySelector(".party-preview").append(preview);
      }).catch(() => {});
    }

    const infoValues = node.querySelectorAll(".info-value");
    const startDate = getPartyDate(party);

    if (infoValues[0]) {
      infoValues[0].textContent = formatDate(startDate);
    }

    if (infoValues[1]) {
      infoValues[1].textContent = getPartyTimeRange(party);
    }

    if (infoValues[2]) {
      infoValues[2].textContent = getPartyLocation(party);
    }

    const extra = node.querySelector(".party-extra");
    const detailsGrid = node.querySelector(".party-detail-grid");
    const detailsBtn = node.querySelector(".details-btn");

    if (detailsGrid) {
      detailsGrid.innerHTML = buildPartyDetailsHtml(party);
    }

    if (detailsBtn && extra) {
      detailsBtn.onclick = (event) => {
        event.stopPropagation();

        const hidden = extra.classList.contains("hidden");

        extra.classList.toggle("hidden", !hidden);
        extra.setAttribute("aria-hidden", String(!hidden));
        detailsBtn.setAttribute("aria-expanded", String(hidden));
      };
    }

    return node;
  }

  async function loadFavorites() {
    const container = document.getElementById("favoritesContainer");
    const template = document.getElementById("party-template");
    const message = document.querySelector(".no-favorites");
    const requestedUser = viewedUserId;
    if (!container || !template || !message) return;
    container.replaceChildren();
    if (!requestedUser || String(requestedUser) !== String(getStoredUserId())) {
      message.textContent = "Favorites are only visible in your own profile.";
      message.style.display = "block";
      return;
    }
    message.textContent = "Loading favorites…";
    message.style.display = "block";
    try {
      const response = await window.authService.apiCall("/api/favorites", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load favorites. Please try again.");
      const parties = await response.json();
      if (viewedUserId !== requestedUser) return;
      message.textContent = "No favorites yet. Save a party from its detail page.";
      message.style.display = parties.length ? "none" : "block";
      for (const party of parties) {
        const node = createProfilePartyCard(template, party);
        node.querySelector(".edit-btn").remove();
        const remove = node.querySelector(".delete-btn");
        remove.setAttribute("aria-label", "Remove from favorites");
        remove.title = "Remove from favorites";
        remove.addEventListener("click", async () => {
          remove.disabled = true;
          try {
            const result = await window.authService.apiCall(`/api/parties/${encodeURIComponent(party.id)}/favorite`, { method: "DELETE" });
            if (!result.ok) throw new Error("Could not remove favorite. Please try again.");
            await loadFavorites();
          } catch (error) {
            message.textContent = error.message;
            message.style.display = "block";
            remove.disabled = false;
          }
        });
        container.appendChild(node);
      }
    } catch (error) {
      if (viewedUserId !== requestedUser) return;
      message.textContent = error.message;
      message.style.display = "block";
    }
  }

  // -----------------------------
  // Tabs
  // -----------------------------
  function initTabs() {
    const ids = ["Parties", "Posts", "Favorites"];

    function showTab(name) {
      ids.forEach((key) => {
        const btn = document.getElementById(`tab${key}`);
        const section = document.getElementById(`tabContent${key}`);

        if (btn) {
          btn.classList.toggle("active", key === name);
        }

        if (section) {
          section.style.display = key === name ? "block" : "none";
        }
      });

      if (name === "Favorites") loadFavorites();

      if (name === "Parties" && viewedUserId != null) {
        loadUserParties().catch(() => {});
      }
    }

    ids.forEach((key) => {
      const btn = document.getElementById(`tab${key}`);

      if (!btn) {
        return;
      }

      btn.setAttribute("type", "button");

      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        showTab(key);
      });

      btn.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          btn.click();
        }
      });
    });

    showTab("Parties");
  }
  if (!(await window.requireAuth())) return;

  initTabs();
  initProfileLoad();

  // Live updates: follower counts and the follow button change without reloading the page.
  // Events only cover the logged-in user, so other profiles are also re-checked every 30 s.
  let liveFollowTimer = null;
  window.addEventListener("partyhub:live", (event) => {
    if (event.detail?.kind && event.detail.kind !== "follows") return;
    clearTimeout(liveFollowTimer);
    liveFollowTimer = setTimeout(() => {
      if (!activeFollowMenu) refreshProfileFollowState();
    }, 500);
  });
  setInterval(() => {
    if (!document.hidden && !activeFollowMenu) refreshProfileFollowState();
  }, 30000);
});
