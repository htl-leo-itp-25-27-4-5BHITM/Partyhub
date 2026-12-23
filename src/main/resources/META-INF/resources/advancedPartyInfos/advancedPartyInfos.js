// Advanced Party Infos Page JavaScript

const t = (key, options) => window.partyhubI18n.t(key, options);
const bindText = (element, key, options) => window.partyhubI18n.bind(element, key, options);
const format = () => window.partyhubFormat;

document.addEventListener("DOMContentLoaded", async function () {
  const urlParams = new URLSearchParams(window.location.search);
  const partyId = urlParams.get("id");
  await window.partyhubI18n.ready();
  // Dates, labels and member lists follow a language switch.
  window.partyhubI18n.onChange(() => {
    if (!currentParty) return;
    updatePartyDisplay(currentParty);
    checkAttendanceStatus(partyId, currentParty);
    loadPartyMembers(partyId, currentParty);
  });

  if (partyId) {
    loadPartyDetails(partyId);
    startGuestListLive(partyId);
  } else {
    const titleElement = document.querySelector(".party-title");

    if (titleElement) {
      bindText(titleElement, "party.details.notFound");
    }

    console.error("No party ID provided");
  }

  setupInvitedSectionToggle();
  setupPhotosButton();
  setupBackButton();
  setupJoinPartyButton();
  setupFavoriteButton();
});

let currentPartyIsPrivate = false;
let currentParty = null;
let attendanceRequestInFlight = false; // the user's own join/leave request is running

function getCurrentUserIdSafe() {
  try {
    if (typeof window.getCurrentUserId === "function") {
      const id = window.getCurrentUserId();

      if (id) {
        return id;
      }
    }

    return window.authService?.getCurrentUserId?.() ?? null;
  } catch (error) {
    console.warn("Current User ID could not be read:", error);
    return null;
  }
}

function getPartyIdFromUrl() {
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get("id");
}

function setupInvitedSectionToggle() {
  const invitedSection = document.querySelector(".invited-section");
  const toggle =
    invitedSection && invitedSection.querySelector(".invited-toggle");
  const list =
    invitedSection && invitedSection.querySelector(".invited-list");

  if (!toggle || !invitedSection) {
    return;
  }

  toggle.addEventListener("click", function () {
    invitedSection.classList.toggle("open");

    if (list) {
      list.setAttribute(
        "aria-hidden",
        invitedSection.classList.contains("open") ? "false" : "true"
      );
    }
  });
}

function setupPhotosButton() {
  const photosBtn = document.querySelector(".photos-btn");

  if (!photosBtn) {
    return;
  }

  photosBtn.addEventListener("click", function () {
    const partyId = getPartyIdFromUrl();

    if (partyId) {
      window.location.href = `/gallery/gallery.html?id=${encodeURIComponent(partyId)}`;
    }
  });
}

function setupBackButton() {
  const backBtn = document.querySelector(".back-btn");

  if (!backBtn) {
    return;
  }

  backBtn.addEventListener("click", function () {
    window.history.back();
  });
}

function setupJoinPartyButton() {
  const joinBtn = document.getElementById("joinPartyBtn");

  if (!joinBtn) {
    return;
  }

  joinBtn.addEventListener("click", function () {
    const partyId = getPartyIdFromUrl();

    if (partyId) {
      handleJoinParty(partyId);
    }
  });
}

async function loadPartyDetails(partyId) {
  try {
    const response = await (window.authService?.apiCall || fetch)(`/api/parties/${encodeURIComponent(partyId)}`, {
      authRequired: false,
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    });

    if (response.status === 404) {
      // Private and missing parties deliberately have the same anonymous response.
      document.querySelector(".party-card").classList.add("unavailable");
      const title = document.querySelector(".party-title");
      if (window.authService && !window.authService.isLoggedIn()) {
        await window.authService.login({ redirectTo: window.location.pathname + window.location.search });
      } else {
        bindText(title, "party.details.notFound");
      }
      return;
    }

    if (!response.ok) {
      throw new Error(`Failed to fetch party details. Status: ${response.status}`);
    }

    const party = await response.json();


    currentParty = party;
    // Language changes refresh the labels without restarting a pending image decode.
    window.loadPartyCover(document.getElementById("party-cover"), party, { preview: false });
    updatePartyDisplay(party);
    setupPartySharing(party);
    window.partyOnboarding?.openedParty();
    await loadPartyMembers(partyId, party);

    setupReportParty(party);
    await checkAttendanceStatus(partyId, party);
  } catch (error) {
    console.error("Error loading party details:", error);

    const titleElement = document.querySelector(".party-title");

    if (titleElement) {
      bindText(titleElement, "party.details.loadFailed");
    }
  }
}

/** "Report party" for signed-in users who don't host the party. */
function setupReportParty(party) {
  const button = document.getElementById("reportPartyBtn");
  if (!button || !party?.id) return;
  const userId = getCurrentUserIdSafe();
  const hostId = party.host_user?.id ?? party.hostUserId ?? null;
  button.hidden = !userId || String(hostId) === String(userId);
  if (button.dataset.bound) return;
  button.dataset.bound = "true";
  button.addEventListener("click", () => {
    window.openReportDialog({ targetType: "PARTY", targetId: Number(currentParty?.id ?? party.id),
      targetName: currentParty?.title ?? party.title ?? "" });
  });
}

async function checkAttendanceStatus(partyId, party = null) {
  const userId = getCurrentUserIdSafe();
  const partyData = party || currentParty;

  if (!userId) {
    console.warn("No user logged in");

    const joinBtn = document.getElementById("joinPartyBtn");

    if (joinBtn) {
      joinBtn.style.display = "flex";
      joinBtn.classList.remove("joined");

      const text = joinBtn.querySelector(".btn-text");

      if (text) {
        bindText(text, "party.details.joinParty");
      }
    }

    return;
  }

  // Check if current user is the party host
  const isHost = partyData && (partyData.host_user?.id === userId || partyData.hostUserId === userId);

  try {
    const response = await window.authService.apiCall(
      `/api/parties/${encodeURIComponent(partyId)}/join/status`
    );

    if (!response.ok) {
      throw new Error(`Failed to check attendance status. Status: ${response.status}`);
    }

    const status = await response.json();


    const isAttending =
      status.attending ??
      status.isAttending ??
      status.joined ??
      status.attends ??
      false;

    const attendeeCount =
      status.count ??
      status.attendeeCount ??
      status.attendees ??
      null;

    updateJoinButton(Boolean(isAttending), attendeeCount, isHost);
  } catch (error) {
    console.error("Error checking attendance status:", error);

    const joinBtn = document.getElementById("joinPartyBtn");

    if (joinBtn) {
      joinBtn.style.display = "flex";
    }
  }
}

function updateJoinButton(isAttending, attendeeCount, isHost = false) {
  const joinBtn = document.getElementById("joinPartyBtn");

  if (!joinBtn) {
    return;
  }

  joinBtn.style.display = "flex";

  const textElement = joinBtn.querySelector(".btn-text");
  const iconSvg = joinBtn.querySelector(".btn-icon svg");

  if (isHost) {
    // Disable button for party host
    joinBtn.disabled = true;
    joinBtn.classList.add("is-host");

    if (textElement) {
      bindText(textElement, "party.details.youAreHost");
    }

    if (iconSvg) {
      iconSvg.innerHTML =
        '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="currentColor"/>';
    }
  } else if (isAttending) {
    joinBtn.disabled = false;
    joinBtn.classList.remove("is-host");
    joinBtn.classList.add("joined");

    if (textElement) {
      bindText(textElement, "party.details.leaveParty");
    }

    if (iconSvg) {
      iconSvg.innerHTML =
        '<path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
    }
  } else {
    joinBtn.disabled = false;
    joinBtn.classList.remove("is-host");
    joinBtn.classList.remove("joined");

    if (textElement) {
      bindText(textElement, "party.details.joinParty");
    }

    if (iconSvg) {
      iconSvg.innerHTML =
        '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="currentColor"/>';
    }
  }

  if (attendeeCount !== null && attendeeCount !== undefined) {
    joinBtn.dataset.attendeeCount = String(attendeeCount);
  }
}

async function handleJoinParty(partyId) {
  const joinBtn = document.getElementById("joinPartyBtn");

  if (!joinBtn) {
    return;
  }

  if (!window.authService?.isLoggedIn?.()) {
    alert(t("party.details.loginRequired"));
    await window.authService?.login?.({ redirectTo: window.location.pathname + window.location.search });
    return;
  }

  const isCurrentlyJoined = joinBtn.classList.contains("joined");
  const method = isCurrentlyJoined ? "DELETE" : "POST";

  joinBtn.disabled = true;
  attendanceRequestInFlight = true;

  try {
    const response = await window.authService.apiCall(
      `/api/parties/${encodeURIComponent(partyId)}/join`,
      {
        method: method,
        headers: {
          "Content-Type": "application/json"
        },
      }
    );

    if (response.ok) {
      if (method === "POST") window.partyOnboarding?.complete("join");
      await checkAttendanceStatus(partyId, currentParty);
      await loadPartyMembers(partyId, currentParty);
      window.bringAlong?.reload();
      await updateMediaCount(currentParty);
    } else {
      const errorText = await response.text().catch(() => "");
      console.error("Failed to update party attendance:", response.status, errorText);

      alert(t("party.details.attendanceFailed"));
    }
  } catch (error) {
    console.error("Error updating party attendance:", error);
    alert(t("party.details.attendanceError"));
  } finally {
    joinBtn.disabled = false;
    attendanceRequestInFlight = false;
  }
}

function isPrivateParty(party) {
  const visibility =
    party?.visibility ??
    party?.Visibility ??
    party?.partyVisibility ??
    party?.type ??
    "";

  return String(visibility).toUpperCase() === "PRIVATE";
}

async function loadPartyMembers(partyId, party = null) {
  if (party) {
    currentPartyIsPrivate = isPrivateParty(party);
  }

  // Public party details are visible anonymously, member lists are not.
  // Don't let the member request redirect anonymous visitors to the login.
  const loggedIn = await window.authService?.init?.().catch(() => false);
  if (!loggedIn) {
    renderMembersLoginHint();
    return;
  }

  if (currentPartyIsPrivate) {
    await loadInvitedMembers(partyId);
  } else {
    await loadJoinedMembers(partyId);
  }
}

async function loadInvitedMembers(partyId) {
  const list = document.querySelector(".invited-list");

  if (!list) {
    return;
  }

  try {
    const response = await window.authService.apiCall(`/api/parties/${encodeURIComponent(partyId)}/invited-members`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch invited members. Status: ${response.status}`);
    }

    const invitedMembers = await response.json();
    const invited = Array.isArray(invitedMembers) ? invitedMembers : [];
    renderInvitedMembers(invited, await loadGuestsWithoutInvitation(partyId, invited));
  } catch (error) {
    console.error("Error loading invited members:", error);
    renderInvitedMembers([]);
  }
}

/**
 * Guests of a private party who have no invitation, e.g. because they joined while the party was still public. They
 * keep their place, so they are listed too; without them the list would contradict "Leave Party".
 */
async function loadGuestsWithoutInvitation(partyId, invited) {
  try {
    const response = await window.authService.apiCall(`/api/parties/${encodeURIComponent(partyId)}/joined-members`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    });
    if (!response.ok) return [];
    const joined = await response.json();
    const invitedIds = new Set(invited.map((member) => String(member.userId)));
    return (Array.isArray(joined) ? joined : []).filter((member) => !invitedIds.has(String(member.userId)));
  } catch (error) {
    console.error("Error loading joined members:", error);
    return [];
  }
}

async function loadJoinedMembers(partyId) {
  const list = document.querySelector(".invited-list");

  if (!list) {
    return;
  }

  try {
    const response = await window.authService.apiCall(`/api/parties/${encodeURIComponent(partyId)}/joined-members`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch joined members. Status: ${response.status}`);
    }

    const joinedMembers = await response.json();
    renderJoinedMembers(Array.isArray(joinedMembers) ? joinedMembers : []);
  } catch (error) {
    console.error("Error loading joined members:", error);
    renderJoinedMembers([]);
  }
}

function renderInvitedMembers(invitedMembers, otherGuests = []) {
  const list = document.querySelector(".invited-list");
  const toggleText = document.querySelector(".invited-toggle span:first-child");

  if (!list) {
    return;
  }

  list.innerHTML = "";

  if (toggleText) {
    if (invitedMembers.length) bindText(toggleText, "party.details.invitedCount", { count: invitedMembers.length });
    else bindText(toggleText, "party.details.invited");
  }

  if (!invitedMembers.length) {
    const empty = document.createElement("li");
    empty.className = "invited-empty";
    empty.textContent = t("party.details.noInvited");
    list.appendChild(empty);
  }

  invitedMembers.forEach((member) => {
    const normalizedStatus = normalizeInvitationStatus(member.status);
    const item = document.createElement("li");
    item.className = `invited-item ${normalizedStatus.className}`;

    const status = document.createElement("span");
    status.className = `status ${normalizedStatus.className}`;
    status.title = normalizedStatus.label;
    status.setAttribute("aria-label", normalizedStatus.label);
    status.innerHTML = normalizedStatus.icon;

    item.appendChild(createMemberProfileLink(member));
    item.appendChild(status);
    list.appendChild(item);
  });

  if (!otherGuests.length) return;
  const heading = document.createElement("li");
  heading.className = "invited-subheading";
  heading.textContent = t("party.details.joinedCount", { count: otherGuests.length });
  list.appendChild(heading);
  otherGuests.forEach((member) => {
    const item = document.createElement("li");
    item.className = "invited-item joined";
    item.appendChild(createMemberProfileLink(member));
    list.appendChild(item);
  });
}

function renderMembersLoginHint() {
  const list = document.querySelector(".invited-list");
  const toggleText = document.querySelector(".invited-toggle span:first-child");

  if (!list) {
    return;
  }

  list.innerHTML = "";

  if (toggleText) {
    bindText(toggleText, currentPartyIsPrivate ? "party.details.invited" : "party.details.joined");
  }

  const hint = document.createElement("li");
  hint.className = "invited-empty";
  hint.textContent = t("party.details.loginToSeeGuests");
  list.appendChild(hint);
}

function renderJoinedMembers(joinedMembers) {
  const list = document.querySelector(".invited-list");
  const toggleText = document.querySelector(".invited-toggle span:first-child");

  if (!list) {
    return;
  }

  list.innerHTML = "";

  if (toggleText) {
    if (joinedMembers.length) bindText(toggleText, "party.details.joinedCount", { count: joinedMembers.length });
    else bindText(toggleText, "party.details.joined");
  }

  if (!joinedMembers.length) {
    const empty = document.createElement("li");
    empty.className = "invited-empty";
    empty.textContent = t("party.details.noJoined");
    list.appendChild(empty);
    return;
  }

  joinedMembers.forEach((member) => {
    const item = document.createElement("li");
    item.className = "invited-item joined";

    item.appendChild(createMemberProfileLink(member));
    list.appendChild(item);
  });
}

function createMemberProfileLink(member) {
  const link = document.createElement("a");
  link.className = "invited-profile";
  link.href = getInvitedMemberProfileUrl(member);

  const avatar = document.createElement("img");
  avatar.className = "invited-avatar";
  avatar.src = member.userId
    ? `/api/users/${encodeURIComponent(member.userId)}/profile-picture?variant=preview`
    : "/images/default_profile-picture.svg";
  avatar.alt = "";
  avatar.loading = "lazy";
  avatar.onerror = function () {
    this.onerror = null;
    this.src = "/images/default_profile-picture.svg";
  };

  const name = document.createElement("span");
  name.className = "invited-name";
  name.textContent = getInvitedMemberName(member);

  link.appendChild(avatar);
  link.appendChild(name);
  return link;
}

function getInvitedMemberProfileUrl(member) {
  if (member.distinctName) {
    return `/profile/profile.html?handle=${encodeURIComponent(member.distinctName)}`;
  }

  if (member.userId) {
    return `/profile/profile.html?id=${encodeURIComponent(member.userId)}`;
  }

  return "#";
}

function getInvitedMemberName(member) {
  return (
    member.displayName ||
    member.username ||
    member.distinctName ||
    (member.userId ? t("party.details.userFallback", { id: member.userId }) : t("party.details.unknownUser"))
  );
}

function normalizeInvitationStatus(status) {
  const value = String(status || "PENDING").toUpperCase();

  if (value === "ACCEPTED") {
    return {
      className: "accepted",
      label: t("enum.invitationStatus.ACCEPTED"),
      icon: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none"><path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    };
  }

  if (value === "DECLINED") {
    return {
      className: "declined",
      label: t("enum.invitationStatus.DECLINED"),
      icon: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    };
  }

  return {
    className: "pending",
    label: t("enum.invitationStatus.PENDING"),
    icon: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none"><path d="M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  };
}

async function updatePartyDisplay(party) {
  updateWebsite(party);
  updatePartyTitle(party);
  updateHostDisplay(party);
  updateVisibilityDisplay(party);
  updateLocationDisplay(party);

  updateDescription(party);
  updateCategory(party);
  updateTimeDisplay(party);
  updateAgeRestriction(party);
  updateMaxAttendees(party);
  await updateMediaCount(party);

}

function updatePartyTitle(party) {
  const titleElement = document.querySelector(".party-title");

  if (!titleElement) {
    return;
  }

  const lockIcon = titleElement.querySelector(".lock");

  if (lockIcon) {
    lockIcon.remove();
  }

  if (party.title || party.name) {
    titleElement.removeAttribute("data-i18n");
    titleElement.textContent = party.title || party.name;
  } else {
    bindText(titleElement, "common.ui.loading");
  }
}

function updateHostDisplay(party) {
  const hostElement = document.getElementById("party-host");
  const hostLink = document.getElementById("party-host-link");
  const host = party?.host_user ?? party?.hostUser;

  if (!hostElement || !hostLink || !host) {
    return;
  }

  hostLink.textContent = host.displayName || host.distinctName || host.username || t("party.details.unknownUser");

  if (host.distinctName) {
    hostLink.href = `/profile/profile.html?handle=${encodeURIComponent(host.distinctName)}`;
  } else if (host.id != null) {
    hostLink.href = `/profile/profile.html?id=${encodeURIComponent(host.id)}`;
  } else {
    hostLink.removeAttribute("href");
  }

  hostElement.hidden = false;
}

function updateVisibilityDisplay(party) {
  const visibilityElement = document.getElementById("visibility-display");

  if (!visibilityElement) {
    return;
  }

  const isPrivate = isPrivateParty(party);
  visibilityElement.classList.toggle("private", isPrivate);
  visibilityElement.classList.toggle("public", !isPrivate);
  const label = t(isPrivate ? "party.details.privateParty" : "party.details.publicParty");
  visibilityElement.setAttribute("aria-label", label);
  visibilityElement.title = label;
  visibilityElement.innerHTML = isPrivate
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><rect x="5" y="10" width="14" height="10" rx="2" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" stroke-width="2" stroke-linecap="round"/></svg><span></span>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><rect x="5" y="10" width="14" height="10" rx="2" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 7.25-2.34" stroke-width="2" stroke-linecap="round"/></svg><span></span>';
  visibilityElement.querySelector("span").textContent = t(`enum.partyVisibility.${isPrivate ? "PRIVATE" : "PUBLIC"}`);
}

// Non-members of a private party see a disabled gallery button with a join hint instead of the gallery.
function setGalleryLocked(locked) {
  const photosBtn = document.querySelector(".photos-btn");
  if (!photosBtn) return;
  const label = photosBtn.querySelector("span");
  photosBtn.disabled = locked;
  photosBtn.classList.toggle("is-locked", locked);
  if (label) bindText(label, locked ? "party.details.galleryLocked" : "party.details.viewGallery");
  photosBtn.title = locked ? t("party.details.galleryLockedTitle") : "";
}

async function updateMediaCount(party) {
  const mediaCountElement = document.getElementById("media-count");

  if (!mediaCountElement) {
    return;
  }

  if (!party.id) {
    bindText(mediaCountElement, "party.details.photoCount", { count: 0 });
    return;
  }

  try {
    // Send the token when logged in: private-party media is only listed for its viewers
    const mediaResponse = await (window.authService?.apiCall || fetch)(`/api/parties/${encodeURIComponent(party.id)}/media`, {
      authRequired: false
    });

    // 403: private party the user can see but has not joined yet (like the bring-along list)
    setGalleryLocked(mediaResponse.status === 403);
    if (mediaResponse.status === 403) {
      bindText(mediaCountElement, "party.details.photosAfterJoining");
    } else if (mediaResponse.ok) {
      const media = await mediaResponse.json();
      const count = Array.isArray(media) ? media.length : 0;
      bindText(mediaCountElement, "party.details.photoCount", { count });
    } else {
      bindText(mediaCountElement, "party.details.photoCount", { count: 0 });
    }
  } catch (error) {
    console.error("Error fetching media count:", error);
    bindText(mediaCountElement, "party.details.photoCount", { count: 0 });
  }
}

function getPartyAddress(party) {
  const address =
    party.location_address ||
    party.locationAddress ||
    party.location_adress ||
    party.locationAdress ||
    party.address ||
    party.adress ||
    party.place ||
    party.location?.name ||
    party.location?.address ||
    party.location?.adress ||
    party.location?.location_address ||
    party.location?.locationAddress ||
    party.location?.display_name ||
    party.location?.displayName ||
    "";

  if (typeof address === "string" && address.trim()) {
    return address.trim();
  }

  if (party.location && typeof party.location === "string") {
    return party.location;
  }

  return "";
}

function getPartyLatitude(party) {
  return (
    party.latitude ??
    party.lat ??
    party.location_latitude ??
    party.locationLatitude ??
    party.location?.latitude ??
    party.location?.lat ??
    null
  );
}

function getPartyLongitude(party) {
  return (
    party.longitude ??
    party.lon ??
    party.lng ??
    party.location_longitude ??
    party.locationLongitude ??
    party.location?.longitude ??
    party.location?.lon ??
    party.location?.lng ??
    null
  );
}

function updateLocationDisplay(party) {
  const locationElement = document.getElementById("location-display");
  const mapsLink = document.getElementById("party-maps-link");
  const address = getPartyAddress(party).trim();
  const rawLatitude = getPartyLatitude(party);
  const rawLongitude = getPartyLongitude(party);
  const latitude = Number(rawLatitude);
  const longitude = Number(rawLongitude);
  const hasCoordinates = rawLatitude !== null && rawLongitude !== null &&
    String(rawLatitude).trim() !== "" && String(rawLongitude).trim() !== "" &&
    Number.isFinite(latitude) && Number.isFinite(longitude) &&
    latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
  const query = hasCoordinates ? `${latitude},${longitude}` : address;

  if (mapsLink) {
    mapsLink.hidden = !query;
    if (query) {
      const url = new URL("https://www.google.com/maps/search/");
      url.searchParams.set("api", "1");
      url.searchParams.set("query", query);
      mapsLink.href = url.href;
    } else {
      mapsLink.removeAttribute("href");
    }
  }

  if (!locationElement) {
    return;
  }

  if (address) {
    locationElement.textContent = address;
    return;
  }

  if (hasCoordinates) {
    const digits = { minimumFractionDigits: 4, maximumFractionDigits: 4 };
    locationElement.textContent = t("party.details.coordinates", {
      latitude: format().number(Number(latitude), digits),
      longitude: format().number(Number(longitude), digits),
    });
    return;
  }

  locationElement.textContent = t("party.details.locationTba");
}

function updateDescription(party) {
  const descElement = document.getElementById("party-description");

  if (!descElement) {
    return;
  }

  descElement.textContent = party.description || "";
}

function updateWebsite(party) {
  const websiteElement = document.getElementById("party-website");

  if (!websiteElement) {
    return;
  }

  const safeWebsite = window.inputSafety.website(party.website);
  websiteElement.removeAttribute("href");
  if (safeWebsite) {
    websiteElement.href = safeWebsite;
    websiteElement.textContent = party.website;
    websiteElement.style.display = "block";
  } else {
    websiteElement.style.display = "none";
  }
}

function updateCategory(party) {
  const categoryElement = document.getElementById("party-category");

  if (!categoryElement) {
    return;
  }

  categoryElement.textContent =
    party.category?.name ||
    party.categoryName ||
    party.theme ||
    "-";
}

function updateTimeDisplay(party) {
  const partyTimeElement = document.getElementById("party-time");

  if (!partyTimeElement) {
    return;
  }

  const startValue =
    party.time_start ||
    party.timeStart ||
    party.start_time ||
    party.startTime ||
    party.start ||
    null;

  const endValue =
    party.time_end ||
    party.timeEnd ||
    party.end_time ||
    party.endTime ||
    party.end ||
    null;

  if (!startValue) {
    partyTimeElement.textContent = t("party.details.tba");
    return;
  }

  const startTime = parseBackendDate(startValue);
  const endTime = endValue ? parseBackendDate(endValue) : null;

  if (!startTime || isNaN(startTime.getTime())) {
    partyTimeElement.textContent = t("party.details.tba");
    return;
  }

  partyTimeElement.textContent = formatTimeSpan(startTime, endTime);
}

function updateAgeRestriction(party) {
  const ageElement = document.getElementById("age-restriction");

  if (!ageElement) {
    return;
  }

  const minAge = party.min_age ?? party.minAge ?? null;
  const maxAge = party.max_age ?? party.maxAge ?? null;

  let ageText = t("party.details.allAges");

  if (minAge || maxAge) {
    if (minAge && maxAge) {
      ageText = t("party.details.ageRange", { min: format().number(minAge), max: format().number(maxAge), count: Number(maxAge) });
    } else if (minAge) {
      ageText = t("party.details.ageMin", { min: format().number(minAge), count: Number(minAge) });
    } else if (maxAge) {
      ageText = t("party.details.ageMax", { max: format().number(maxAge), count: Number(maxAge) });
    }
  }

  ageElement.textContent = ageText;
}

function updateMaxAttendees(party) {
  const maxAttendeesElement = document.getElementById("max-attendees");

  if (!maxAttendeesElement) {
    return;
  }

  const maxPeople =
    party.max_people ??
    party.maxPeople ??
    party.max_attendees ??
    party.maxAttendees ??
    null;

  if (maxPeople) {
    maxAttendeesElement.textContent = format().number(Number(maxPeople));
  } else {
    maxAttendeesElement.textContent = t("party.details.unlimited");
  }
}

// -----------------------------
// Date and time helper functions
// -----------------------------

function parseBackendDate(value) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return value;
  }

  if (typeof value === "string") {
    const normalDate = new Date(value);

    if (!isNaN(normalDate.getTime())) {
      return normalDate;
    }

    const match = value.match(
      /^(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})$/
    );

    if (match) {
      const [, day, month, year, hour, minute] = match;

      return new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hour),
        Number(minute)
      );
    }
  }

  return null;
}

function formatPartyDate(date) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const partyDate = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );

  if (isSameDay(partyDate, today)) {
    return t("party.time.today");
  }

  if (isSameDay(partyDate, tomorrow)) {
    return t("party.time.tomorrowDay");
  }

  if (isSameDay(partyDate, yesterday)) {
    return t("party.time.yesterday");
  }

  return t("party.time.weekdayDate", {
    day: format().date(date, { weekday: "short" }),
    date: format().numericDate(date),
  });
}

function formatPartyTime(date) {
  return format().time(date);
}

function getLocalCalendarDayDifference(date, referenceDate) {
  const dateDay = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );
  const referenceDay = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  return Math.round((dateDay - referenceDay) / (1000 * 60 * 60 * 24));
}

function formatRelativeTime(date, now = new Date()) {
  const diffMs = date - now;
  const diffHours = diffMs / (1000 * 60 * 60);
  const diffMinutes = Math.abs(diffMs) / (1000 * 60);

  if (diffMs > 0) {
    if (diffMinutes < 60) {
      return compactDuration("future", 0, Math.ceil(diffMinutes));
    }

    if (diffHours < 24) {
      const hours = Math.floor(diffHours);
      return compactDuration("future", hours, Math.floor((diffHours - hours) * 60));
    }

    const calendarDayDifference = getLocalCalendarDayDifference(date, now);

    // Whole days come from Intl ("tomorrow", "in 3 days" with the language's plural forms).
    if (calendarDayDifference >= 1) {
      return format().relative(calendarDayDifference, "day");
    }

    const hours = Math.floor(diffHours);
    return compactDuration("future", hours, Math.floor((diffHours - hours) * 60));
  }

  if (diffMinutes < 60) {
    return compactDuration("past", 0, Math.ceil(diffMinutes));
  }

  if (Math.abs(diffHours) < 24) {
    const hours = Math.floor(Math.abs(diffHours));
    return compactDuration("past", hours, Math.floor((Math.abs(diffHours) - hours) * 60));
  }

  const calendarDayDifference = Math.abs(
    getLocalCalendarDayDifference(date, now)
  );

  if (calendarDayDifference > 0) {
    return format().relative(-calendarDayDifference, "day", { numeric: "always" });
  }

  const hours = Math.floor(Math.abs(diffHours));
  return compactDuration("past", hours, Math.floor((Math.abs(diffHours) - hours) * 60));
}

/** Short hour/minute distance such as "in 1h 30m" or "45 min ago" (party.time.* keys). */
function compactDuration(direction, hours, minutes) {
  const numbers = { hours: format().number(hours), minutes: format().number(minutes) };
  if (hours === 0) return t(`party.time.${direction}.minutes`, { ...numbers, count: minutes });
  if (minutes === 0) return t(`party.time.${direction}.hours`, { ...numbers, count: hours });
  return t(`party.time.${direction}.hoursMinutes`, numbers);
}

function formatTimeSpan(startDate, endDate) {
  const now = new Date();
  const dateStr = formatPartyDate(startDate);
  const startTimeStr = formatPartyTime(startDate);

  const span = endDate && !isNaN(endDate.getTime())
    ? t("party.time.span", { date: dateStr, start: startTimeStr, end: formatPartyTime(endDate) })
    : t("party.time.spanOpen", { date: dateStr, start: startTimeStr });

  if (startDate > now) {
    return t("party.time.upcoming", { span, relative: formatRelativeTime(startDate) });
  }
  if (startDate <= now && (!endDate || endDate > now)) {
    return t("party.time.running", { span, relative: formatRelativeTime(startDate) });
  }
  return span;
}

function isSameDay(date1, date2) {
  return (
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate()
  );
}


async function setupFavoriteButton() {
  const button = document.getElementById("favoritePartyBtn");
  const feedback = document.getElementById("favoriteFeedback");
  const partyId = getPartyIdFromUrl();
  if (!button || !partyId) return;
  let saved = false;
  const endpoint = `/api/parties/${encodeURIComponent(partyId)}/favorite`;
  const updateButton = () => {
    button.setAttribute("aria-pressed", String(saved));
    const label = t(saved ? "party.details.removeFavorite" : "party.details.addToFavorites");
    button.setAttribute("aria-label", label);
    button.title = label;
  };
  window.partyhubI18n.onChange(updateButton);
  const initialize = async () => {
    await window.authService.init({ requireLogin: false });
    if (getCurrentUserIdSafe()) {
      const response = await window.authService.apiCall(endpoint);
      if (!response.ok) throw new Error("Could not load favorite status.");
      saved = (await response.json()).favorite === true;
    }
    updateButton();
    button.disabled = false;
  };
  button.addEventListener("click", async () => {
    if (!getCurrentUserIdSafe()) {
      await window.authService.login({ redirectTo: window.location.pathname + window.location.search });
      return;
    }
    button.disabled = true;
    window.partyhubI18n.clear(feedback);
    try {
      const response = await window.authService.apiCall(endpoint, { method: saved ? "DELETE" : "PUT" });
      if (!response.ok) throw new Error(`favorite update failed (${response.status})`);
      saved = !saved;
      if (saved) window.partyOnboarding?.complete("save");
      updateButton();
    } catch (error) {
      bindText(feedback, "party.details.favoriteFailed");
    } finally {
      button.disabled = false;
    }
  });
  try {
    await initialize();
  } catch (error) {
    bindText(feedback, "party.details.favoriteLoadFailed");
  }
}


// ---------- Live guest list ----------
// While the detail page is open, a stream for this party (/api/live/parties/{id}/events) reports
// joins, leaves and invitation changes; the page then reloads the guest list and the join button.
// Without the stream it re-checks every 15 s. Everything starts from the DOMContentLoaded handler.
const guestListLive = {
  controller: null,
  connected: false,
  backoffMs: 2000,
  reconnectTimer: null,
  refreshTimer: null,
};

function scheduleGuestListRefresh(partyId) {
  clearTimeout(guestListLive.refreshTimer);
  guestListLive.refreshTimer = setTimeout(() => refreshGuestList(partyId), 300);
}

async function refreshGuestList(partyId) {
  if (!currentParty) return;
  // Don't interfere with the user's own join/leave request; try again shortly after.
  if (attendanceRequestInFlight) {
    scheduleGuestListRefresh(partyId);
    return;
  }
  try {
    await checkAttendanceStatus(partyId, currentParty);
    await loadPartyMembers(partyId, currentParty);
  } catch (error) {
    console.warn("Refreshing the guest list failed", error);
  }
}

async function startGuestListLive(partyId) {
  const loggedIn = await window.authService?.init?.().catch(() => false);
  if (!loggedIn) return; // guest lists are only shown to logged-in users

  setInterval(() => {
    if (!document.hidden && !guestListLive.connected) refreshGuestList(partyId);
  }, 15000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshGuestList(partyId);
  });
  window.addEventListener("pagehide", () => {
    clearTimeout(guestListLive.reconnectTimer);
    const controller = guestListLive.controller;
    guestListLive.controller = null;
    controller?.abort();
  });
  connectGuestListStream(partyId);
}

async function connectGuestListStream(partyId) {
  const controller = new AbortController();
  guestListLive.controller = controller;
  try {
    const response = await window.authService.apiCall(
      `/api/live/parties/${encodeURIComponent(partyId)}/events`,
      { headers: { Accept: "text/event-stream" }, signal: controller.signal }
    );
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      guestListLive.controller = null;
      return; // not allowed (anymore); polling stays off because nothing is shown
    }
    if (!response.ok || !response.body) throw new Error(`Guest list stream status ${response.status}`);

    guestListLive.backoffMs = 2000;
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop();
      for (const block of blocks) {
        if (/^event:\s*ready\s*$/m.test(block)) guestListLive.connected = true;
        if (/^event:\s*changed\s*$/m.test(block)) scheduleGuestListRefresh(partyId);
      }
    }
    throw new Error("Guest list stream closed");
  } catch (error) {
    if (guestListLive.controller !== controller) return; // stopped on purpose
    guestListLive.connected = false;
    if (controller.signal.aborted) return;
    console.warn("Live guest list interrupted, reconnecting:", error.message);
    guestListLive.reconnectTimer = setTimeout(() => connectGuestListStream(partyId), guestListLive.backoffMs);
    guestListLive.backoffMs = Math.min(guestListLive.backoffMs * 2, 30000);
  }
}

function setupPartySharing(party) {
  const trigger = document.getElementById("sharePartyBtn");
  if (!trigger || !/^[1-9]\d*$/.test(String(party.id))) return;

  const dialog = document.getElementById("sharePartyDialog");
  const link = document.getElementById("sharePartyLink");
  const language = document.getElementById("sharePartyLanguage");
  for (const entry of window.PARTYHUB_LOCALE_REGISTRY.languages) {
    const option = new Option(entry.endonym, entry.code);
    option.lang = entry.code;
    option.dir = entry.dir;
    language.add(option);
  }
  const feedback = document.getElementById("sharePartyFeedback");
  const native = document.getElementById("sharePartyNative");
  const title = document.getElementById("sharePartyTitle");
  const poster = document.getElementById("sharePartyPoster");
  // Unknown visibility must never share event metadata.
  const isPublic = party.visibility === "PUBLIC";
  const path = isPublic ? `/p/${party.id}` : `/invite#${party.id}`;
  poster.onerror = () => { poster.hidden = true; };
  trigger.hidden = false;
  function updateLink() {
    const url = new URL(path, window.location.origin);
    url.searchParams.set("lang", language.value);
    link.value = url.href;
    feedback.textContent = "";
  }
  language.onchange = updateLink;
  trigger.onclick = () => {
    language.value = window.partyhubI18n.language();
    updateLink();
    poster.hidden = false;
    poster.src = isPublic ? `/og/party/${party.id}.jpg` : "/og/invite.jpg";
    title.textContent = isPublic ? party.title : t("party.details.privateParty");
    document.getElementById("sharePartySummary").textContent = isPublic
      ? document.getElementById("party-time").textContent
      : t("party.share.privateHint");
    dialog.showModal();
  };

  function manualCopy() {
    link.focus();
    link.select();
    feedback.textContent = t("party.share.copyFailed");
  }

  document.getElementById("sharePartyCopy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(link.value);
      feedback.textContent = t("party.share.copied");
    } catch {
      manualCopy();
    }
  };

  native.hidden = typeof navigator.share !== "function";
  native.onclick = async () => {
    feedback.textContent = "";
    try {
      await navigator.share({ title: title.textContent, url: link.value });
    } catch (error) {
      if (error?.name !== "AbortError") manualCopy();
    }
  };
}
