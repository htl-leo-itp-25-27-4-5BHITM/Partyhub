let languageFilter;
let loadVersion = 0;
const partyListState = {
    parties: [],
    invitations: [],
    filter: 'all',
    search: '',
    sort: 'soonest',
    currentUserId: null
};

const t = (key, options) => window.partyhubI18n.t(key, options);
const format = () => window.partyhubFormat;

/** Replaces the container content with one translated status line. */
function showListMessage(container, key) {
    const message = document.createElement('div');
    message.className = 'loading';
    window.partyhubI18n.bind(message, key);
    container.replaceChildren(message);
}

document.addEventListener('DOMContentLoaded', async function() {
    await window.partyhubI18n.ready();
    window.partyhubI18n.onChange(() => {
        if (partyListState.parties.length) renderParties();
    });
    languageFilter = window.partyLanguages.setupFilter(loadAllParties);
    initFilterControls();
    prepareCreateButton();
    await loadAllParties();
});

function prepareCreateButton() {
    const createBtn = document.querySelector('.create-party-btn');
    if (!createBtn) {
        return;
    }

    createBtn.addEventListener('click', function () {
        try {
            localStorage.removeItem('editingParty');
            localStorage.removeItem('editingFrom');
            localStorage.removeItem('editingPartyId');
        } catch {
            // ignore
        }
    });
}

function initFilterControls() {
    const searchInput = document.getElementById('partySearch');
    const filterSelect = document.getElementById('partyFilter');
    const sortSelect = document.getElementById('partySort');

    if (searchInput) {
        searchInput.addEventListener('input', () => {
            partyListState.search = searchInput.value.trim().toLowerCase();
            renderParties();
        });
    }

    if (filterSelect) {
        filterSelect.addEventListener('change', () => {
            partyListState.filter = filterSelect.value || 'all';
            const previousUrl = partyListUrl();
            languageFilter.setEnabled(!personalView());
            updateRecommendedOption();
            if (previousUrl !== partyListUrl()) return loadAllParties();
            renderParties();
        });
    }

    if (sortSelect) {
        sortSelect.addEventListener('change', () => {
            const previousUrl = partyListUrl();
            partyListState.sort = sortSelect.value;
            if (previousUrl !== partyListUrl()) return loadAllParties();
            renderParties();
        });
    }
}

function personalView() {
    return ['invited', 'hosted'].includes(partyListState.filter);
}

function updateRecommendedOption() {
    const option = document.getElementById('recommendedSort');
    const available = !!window.authService?.isLoggedIn?.() && !personalView();
    option.hidden = option.disabled = !available;
    if (!available && partyListState.sort === 'recommended') {
        document.getElementById('partySort').value = partyListState.sort = 'soonest';
    }
}

function partyListUrl() {
    return partyListState.sort === 'recommended'
        ? languageFilter.url('/api/parties/recommended')
        : languageFilter.url();
}

async function loadAllParties() {
    const version = ++loadVersion;
    const container = document.getElementById('partiesContainer');

    try {
        await window.authService?.init?.({ requireLogin: false });
        const currentUserId = await resolveCurrentUserId();
        if (version !== loadVersion) return;
        partyListState.currentUserId = currentUserId;
        updateRecommendedOption();
        refreshDraftCount();

        const [parties, invitations] = await Promise.all([
            fetchParties(),
            fetchReceivedInvites()
        ]);

        if (version !== loadVersion) return;
        partyListState.parties = parties;
        partyListState.invitations = invitations;
        updateFilterAvailability();
        renderParties();
    } catch (error) {
        if (version !== loadVersion) return;
        partyListState.parties = [];
        console.error('Error loading parties:', error);
        if (container) {
            showListMessage(container, 'parties.list.loadFailed');
        }
    }
}

async function resolveCurrentUserId() {
    const directId = window.authService?.getCurrentUserId?.();
    if (directId != null) {
        return String(directId);
    }

    try {
        const user = await window.authService?.getCurrentUser?.();
        if (user?.id != null) {
            return String(user.id);
        }
    } catch {
        // logged-out users can still browse public parties
    }

    return null;
}

async function fetchParties() {
    const response = await (window.authService?.apiCall || fetch)(partyListUrl(), {
        authRequired: partyListState.sort === 'recommended',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' }
    });

    if (!response.ok) {
        throw new Error('Failed to fetch parties');
    }

    return normalizeArray(await response.json().catch(() => []));
}

async function fetchReceivedInvites() {
    if (!window.authService?.isLoggedIn?.()) {
        return [];
    }

    try {
        const response = await window.authService.apiCall('/api/invitations?direction=received');
        if (!response.ok) {
            return [];
        }
        return normalizeArray(await response.json().catch(() => []));
    } catch {
        return [];
    }
}

function normalizeArray(payload) {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload?.items)) return payload.items;
    if (Array.isArray(payload?.results)) return payload.results;
    if (Array.isArray(payload?.parties)) return payload.parties;
    if (Array.isArray(payload?.invitations)) return payload.invitations;
    return [];
}

function updateFilterAvailability() {
    const loggedInFilters = new Set(['invited', 'hosted']);
    const filterSelect = document.getElementById('partyFilter');

    if (!filterSelect) {
        return;
    }

    Array.from(filterSelect.options).forEach((option) => {
        const needsLogin = loggedInFilters.has(option.value);
        option.disabled = needsLogin && !partyListState.currentUserId;
    });

    if (filterSelect.selectedOptions[0]?.disabled) {
        filterSelect.value = 'all';
        partyListState.filter = 'all';
    }
}

function renderParties() {
    const container = document.getElementById('partiesContainer');
    if (!container) {
        return;
    }

    const parties = getVisibleParties();

    if (parties.length === 0) {
        showListMessage(container, 'parties.list.noMatches');
        return;
    }

    container.innerHTML = '';
    parties.forEach((party) => {
        const card = createPartyCard(party);
        container.appendChild(card);
        window.loadPartyCover(card.querySelector(".party-list-cover img"), party);
    });
}

function getVisibleParties() {
    const invitedPartyIds = getInvitedPartyIds();

    const visible = partyListState.parties
        .filter((party) => matchesFilter(party, invitedPartyIds))
        .filter((party) => matchesSearch(party));
    return partyListState.sort === 'recommended' ? visible : visible.sort(compareParties);
}

function getInvitedPartyIds() {
    return new Set(
        partyListState.invitations
            .filter((invitation) => String(invitation?.status || 'PENDING').toUpperCase() !== 'DECLINED')
            .map((invitation) => invitation?.partyId ?? invitation?.party?.id ?? invitation?.party_id)
            .filter((id) => id != null)
            .map(String)
    );
}

function matchesFilter(party, invitedPartyIds) {
    const filter = partyListState.filter;

    if (filter === 'public') {
        return getVisibility(party) === 'PUBLIC';
    }

    if (filter === 'private') {
        return getVisibility(party) === 'PRIVATE';
    }

    if (filter === 'invited') {
        return getPartyId(party) != null && invitedPartyIds.has(String(getPartyId(party)));
    }

    if (filter === 'hosted') {
        return isOwnParty(party);
    }

    if (filter === 'free') {
        return Number(party.fee || 0) <= 0;
    }

    return true;
}

function matchesSearch(party) {
    if (!partyListState.search) {
        return true;
    }

    const haystack = [
        party.title,
        party.name,
        party.theme,
        party.description,
        getLocationText(party),
        getVisibility(party)
    ].filter(Boolean).join(' ').toLowerCase();

    return haystack.includes(partyListState.search);
}

function compareParties(a, b) {
    if (partyListState.sort === 'title') {
        return String(a.title || a.name || '').localeCompare(String(b.title || b.name || ''));
    }

    const aDate = getPartyDate(a)?.getTime() ?? 0;
    const bDate = getPartyDate(b)?.getTime() ?? 0;

    if (partyListState.sort === 'newest') {
        return bDate - aDate;
    }

    const now = Date.now();
    const aFuture = aDate >= now ? aDate : Number.MAX_SAFE_INTEGER + aDate;
    const bFuture = bDate >= now ? bDate : Number.MAX_SAFE_INTEGER + bDate;
    return aFuture - bFuture;
}

function createPartyCard(party) {
    const card = document.createElement('article');
    card.className = 'party-card-list';
    card.tabIndex = 0;

    const partyId = getPartyId(party);
    if (partyId != null) {
        card.dataset.partyId = partyId;
    }

    card.addEventListener('click', () => {
        if (partyId != null) {
            window.location.href = `/advancedPartyInfos/advancedPartyInfos.html?id=${encodeURIComponent(partyId)}`;
        }
    });

    card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            card.click();
        }
    });

    const partyDate = getPartyDate(party);
    const visibility = getVisibility(party);
    const ownParty = isOwnParty(party);
    if (ownParty) {
        card.classList.add('is-own-party');
    }
    const title = party.title || party.name || t('parties.list.untitled');
    const location = getLocationText(party);

    card.innerHTML = `
        <div class="party-list-cover" aria-hidden="true"><img alt="" hidden></div>
        <header class="party-header-list">
            <div class="party-title-group">
                <h3 class="party-name-list">${escapeHtml(title)}</h3>
                <div class="party-badges">
                    <span class="party-visibility ${visibility.toLowerCase()}">${escapeHtml(t(`enum.partyVisibility.${visibility}`))}</span>
                    ${ownParty ? `<span class="party-own-badge" title="${escapeHtml(t('parties.list.hostingTitle'))}">
                        <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="currentColor"/></svg>
                        ${escapeHtml(t('parties.list.hostedByYou'))}</span>` : ''}
                </div>
            </div>
        </header>

        <div class="party-meta">
            <div class="party-date">
                <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" stroke="currentColor" stroke-width="1.5" fill="none"/>
                    <line x1="16" y1="2" x2="16" y2="6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                    <line x1="8" y1="2" x2="8" y2="6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                    <line x1="3" y1="10" x2="21" y2="10" stroke="currentColor" stroke-width="1.5"/>
                </svg>
                <span>${escapeHtml(formatPartyDateList(partyDate))}</span>
            </div>

            <div class="party-location">
                <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" stroke="currentColor" stroke-width="1.5" fill="none"/>
                    <circle cx="12" cy="10" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/>
                </svg>
                <span>${escapeHtml(location)}</span>
            </div>
        </div>
    `;

    const reason = party.recommendationReason;
    if (partyListState.sort === 'recommended' &&
        ['friends', 'theme', 'nearby', 'host', 'popular', 'discover'].includes(reason)) {
        const caption = document.createElement('div');
        caption.className = 'recommendation-reason';
        caption.textContent = t(`parties.list.reasons.${reason}`);
        card.querySelector('.party-meta').appendChild(caption);
    }

    card.querySelector(".party-name-list").title = title;
    card.querySelector(".party-location span").title = location;
    return card;
}

/** True when the logged-in user hosts this party (same check as the "hosted" filter). */
function isOwnParty(party) {
    return partyListState.currentUserId != null &&
        String(getHostId(party)) === String(partyListState.currentUserId);
}

function getPartyId(party) {
    return party?.id ?? party?.partyId ?? null;
}

function getHostId(party) {
    return (
        party?.host_user?.id ??
        party?.hostUser?.id ??
        party?.host?.id ??
        party?.host_user_id ??
        party?.hostUserId ??
        party?.hostId ??
        party?.ownerId ??
        party?.creatorId ??
        null
    );
}

function getVisibility(party) {
    return String(party?.visibility || 'PUBLIC').toUpperCase() === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
}

function getPartyDate(party) {
    const value = party?.time_start || party?.timeStart || party?.date;
    if (!value) {
        return null;
    }

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function getLocationText(party) {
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

    if (typeof party?.location === 'string') {
        return party.location;
    }

    if (party?.location?.address) {
        return party.location.address;
    }

    if (party?.location?.latitude != null && party?.location?.longitude != null) {
        return coordinates(party.location.latitude, party.location.longitude);
    }

    if (party?.latitude != null && party?.longitude != null) {
        return coordinates(party.latitude, party.longitude);
    }

    return t('parties.list.locationTba');
}

function coordinates(latitude, longitude) {
    const digits = { minimumFractionDigits: 4, maximumFractionDigits: 4 };
    return t('parties.list.coordinates', {
        latitude: format().number(Number(latitude), digits),
        longitude: format().number(Number(longitude), digits)
    });
}

function formatPartyDateList(date) {
    if (!date) {
        return t('parties.list.dateTba');
    }

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const partyDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const time = format().time(date);

    if (isSameDay(partyDate, today)) {
        return t('parties.list.todayAt', { time });
    }

    if (isSameDay(partyDate, tomorrow)) {
        return t('parties.list.tomorrowAt', { time });
    }

    return t('parties.list.dateAt', {
        day: format().date(date, { weekday: 'short' }),
        date: format().numericDate(date),
        time
    });
}

function isSameDay(date1, date2) {
    return date1.getFullYear() === date2.getFullYear() &&
           date1.getMonth() === date2.getMonth() &&
           date1.getDate() === date2.getDate();
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function refreshDraftCount() {
    const link = document.querySelector('.party-drafts-link');
    if (!link || !partyListState.currentUserId || !window.PartyDrafts) return;
    try {
        const count = window.PartyDrafts.forUser(partyListState.currentUserId).list().length;
        if (count) window.partyhubI18n.bind(link, 'parties.list.draftsCount', { count });
        else window.partyhubI18n.bind(link, 'common.ui.drafts');
    } catch { window.partyhubI18n.bind(link, 'common.ui.drafts'); }
}
window.addEventListener('storage', refreshDraftCount);
window.addEventListener('pageshow', refreshDraftCount);
