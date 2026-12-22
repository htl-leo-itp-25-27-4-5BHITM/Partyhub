// Gallery Page JavaScript
const i18n = () => window.partyhubI18n;
const t = (key, options) => window.partyhubI18n.t(key, options);
const formatNumber = value => window.partyhubFormat.number(value);

document.addEventListener("DOMContentLoaded", async function () {
  // Get party ID from URL parameters
  const urlParams = new URLSearchParams(window.location.search);
  const partyId = urlParams.get('id');
  await i18n().ready();
  i18n().onChange(() => {
    if (galleryMedia.length) displayGallery(galleryMedia);
  });

  if (partyId) {
    currentPartyId = partyId;
    try {
      await window.authService?.init({ requireLogin: false });
    } catch (error) {
      console.error('Auth init failed:', error);
    }
    await loadGallery(partyId);
    setupUpload(partyId);
    startGalleryAutoRefresh();
  } else {
    showError('gallery.page.noPartyId');
  }

  // Set up back button
  const backBtn = document.querySelector('.back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', function () {
      window.history.back();
    });
  }

  // Set up modal close functionality
  setupModal();
});

let currentPartyId = null;
let galleryLocked = false;
let uploadInProgress = false;
let lastMediaSignature = null;
let galleryMedia = []; // last rendered list, re-rendered after a language switch
let galleryUploadDeadline = NaN;

// ---------- Live refresh ----------
// New photos come from other guests, so there is no per-user live event: the open gallery
// re-checks every 10 s while visible and only redraws when the set of photos changed. It never
// redraws while a photo is open in the viewer or an upload is running.
function mediaSignature(list) {
  return list.map(media => media.id).join(',');
}

async function refreshGalleryQuietly() {
  updateUploadActions();
  if (!currentPartyId || galleryLocked || uploadInProgress || document.hidden) return;
  if (document.querySelector('.image-modal.active')) return;
  try {
    const response = await (window.authService?.apiCall || fetch)(
      `/api/parties/${encodeURIComponent(currentPartyId)}/media`, { authRequired: false });
    if (response.status === 403) {
      showJoinHint(currentPartyId);
      return;
    }
    if (!response.ok) return;
    const mediaList = await response.json();
    const signature = mediaSignature(mediaList);
    if (signature === lastMediaSignature || document.querySelector('.image-modal.active')) return;
    lastMediaSignature = signature;
    const photoCountElement = document.getElementById('photo-count');
    if (photoCountElement) {
      i18n().bind(photoCountElement, 'gallery.page.photoCount', { count: mediaList.length });
    }
    displayGallery(mediaList);
  } catch (error) {
    console.warn('Background refresh of the gallery failed', error);
  }
}

function startGalleryAutoRefresh() {
  setInterval(refreshGalleryQuietly, 10000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshGalleryQuietly();
  });
}

function showJoinHint(partyId) {
  galleryLocked = true;
  updateUploadActions();

  const photoCountElement = document.getElementById('photo-count');
  if (photoCountElement) i18n().clear(photoCountElement);

  const galleryGrid = document.getElementById('galleryGrid');
  if (!galleryGrid) return;
  const hint = document.createElement('div');
  hint.className = 'gallery-join-hint';
  const text = document.createElement('p');
  text.textContent = t('gallery.page.lockedText');
  const link = document.createElement('a');
  link.className = 'btn-primary gallery-action-btn gallery-join-link';
  link.href = `/advancedPartyInfos/advancedPartyInfos.html?id=${encodeURIComponent(partyId)}`;
  link.textContent = t('gallery.page.joinToSee');
  hint.append(text, link);
  galleryGrid.replaceChildren(hint);
}

async function loadGallery(partyId) {
  try {
    // Load party details for the title
    const partyResponse = await (window.authService?.apiCall || fetch)(`/api/parties/${encodeURIComponent(partyId)}`, {
      authRequired: false,
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' }
    });
    if (!partyResponse.ok) {
      throw new Error('Failed to fetch party details');
    }
    const party = await partyResponse.json();
    galleryUploadDeadline = Date.parse(party.galleryUploadDeadline);

    document.getElementById('party-name').textContent = party.title ? ` / ${party.title}` : '';

    // Load media for this party
    const mediaResponse = await (window.authService?.apiCall || fetch)(`/api/parties/${partyId}/media`, {
      authRequired: false
    });
    if (mediaResponse.status === 403) {
      // Private party the user can see but has not joined yet
      showJoinHint(partyId);
      return;
    }
    if (!mediaResponse.ok) {
      throw new Error('Failed to fetch media');
    }

    const mediaList = await mediaResponse.json();
    galleryLocked = false;
    updateUploadActions();

    // Update photo count
    const photoCountElement = document.getElementById('photo-count');
    if (photoCountElement) {
      i18n().bind(photoCountElement, 'gallery.page.photoCount', { count: mediaList.length });
    }

    // Display the gallery
    displayGallery(mediaList);
    lastMediaSignature = mediaSignature(mediaList);

  } catch (error) {
    console.error('Error loading gallery:', error);
    showError('gallery.page.loadFailed');
  }
}

// Images are fetched with the access token (private-party media requires it,
// and an <img src> cannot send one), then shown through object URLs.
const mediaObjectUrls = new Map();

function loadMediaImage(mediaId, { preview = false } = {}) {
  const url = `/api/media/${encodeURIComponent(mediaId)}${preview ? '?variant=preview' : ''}`;
  if (!mediaObjectUrls.has(url)) {
    const request = (window.authService?.apiCall || fetch)(url, {
      authRequired: false
    })
      .then(response => {
        if (!response.ok) throw new Error(`Image ${mediaId} unavailable (${response.status})`);
        return response.blob();
      })
      .then(blob => URL.createObjectURL(blob));
    // Drop failed requests so a later attempt can retry
    request.catch(() => {
      if (mediaObjectUrls.get(url) === request) mediaObjectUrls.delete(url);
    });
    mediaObjectUrls.set(url, request);
  }
  return mediaObjectUrls.get(url);
}

function revokeMediaImages() {
  mediaObjectUrls.forEach(request => request.then(url => URL.revokeObjectURL(url)).catch(() => {}));
  mediaObjectUrls.clear();
}

window.addEventListener('pagehide', revokeMediaImages);

function loadTilePreview(img, mediaId, showUnavailable) {
  loadMediaImage(mediaId, { preview: true })
    .then(url => { img.src = url; })
    .catch(error => {
      console.error('Error loading image:', error);
      showUnavailable();
    });
}

// The previews are fetched by script, so img.loading = 'lazy' cannot defer them.
// Tiles start their fetch only when they come near the visible area.
let tileObserver = null;

function displayGallery(mediaList) {
  galleryMedia = mediaList;
  const galleryGrid = document.getElementById('galleryGrid');
  if (!galleryGrid) return;

  tileObserver?.disconnect();
  tileObserver = null;
  revokeMediaImages();

  // Clear loading message
  galleryGrid.innerHTML = '';

  if (mediaList.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'no-images';
    empty.textContent = t('gallery.page.empty');
    galleryGrid.replaceChildren(empty);
    return;
  }

  const pendingTiles = new Map();
  if ('IntersectionObserver' in window) {
    tileObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        pendingTiles.get(entry.target)?.();
        pendingTiles.delete(entry.target);
      });
    }, { rootMargin: '300px 0px' });
  }

  // Create gallery items
  mediaList.forEach((media, index) => {
    const galleryItem = document.createElement('div');
    galleryItem.className = 'gallery-item';
    galleryItem.setAttribute('data-media-id', media.id);
    galleryItem.setAttribute('data-index', index);

    const opener = document.createElement('button');
    opener.type = 'button';
    opener.className = 'gallery-open-btn';
    opener.setAttribute('aria-label', t('gallery.page.openPhoto', { number: formatNumber(index + 1) }));

    const img = document.createElement('img');
    img.alt = t('gallery.page.photoAlt', { number: formatNumber(index + 1) });
    img.loading = 'lazy';

    const showUnavailable = () => {
      const unavailable = document.createElement('span');
      unavailable.className = 'gallery-image-unavailable';
      unavailable.textContent = t('gallery.page.imageUnavailable');
      opener.replaceChildren(unavailable);
    };
    img.onerror = showUnavailable;
    const load = () => loadTilePreview(img, media.id, showUnavailable);

    opener.appendChild(img);
    opener.addEventListener('click', () => openModal(mediaList, index, opener));
    galleryItem.appendChild(opener);
    if (media.canDelete) {
      galleryItem.appendChild(createDeleteButton(media.id));
    }
    galleryGrid.appendChild(galleryItem);
    if (tileObserver) {
      pendingTiles.set(galleryItem, load);
      tileObserver.observe(galleryItem);
    } else {
      load();
    }
  });
}

function setupModal() {
  const modal = document.createElement('div');
  modal.className = 'image-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', t('gallery.viewer.label'));
  modal.setAttribute('aria-hidden', 'true');
  modal.tabIndex = -1;
  modal.innerHTML = `
    <div class="modal-content">
      <button class="modal-close">&times;</button>
      <button class="media-delete-btn modal-delete" hidden>${TRASH_ICON}</button>
      <button class="modal-nav modal-prev icon-directional">&larr;</button>
      <img class="modal-image" alt="">
      <button class="modal-nav modal-next icon-directional">&rarr;</button>
      <p class="modal-details">
        <a class="modal-uploader"></a><span class="modal-uploaded-at"></span>
        <button type="button" class="report-link modal-report" hidden></button>
      </p>
    </div>
  `;
  // Bound labels follow a language switch while the viewer stays in the page.
  i18n().bindAttr(modal, 'aria-label', 'gallery.viewer.label');
  i18n().bindAttr(modal.querySelector('.modal-close'), 'aria-label', 'common.ui.close');
  i18n().bindAttr(modal.querySelector('.modal-delete'), 'aria-label', 'gallery.page.deletePhoto');
  i18n().bindAttr(modal.querySelector('.modal-prev'), 'aria-label', 'gallery.viewer.previous');
  i18n().bindAttr(modal.querySelector('.modal-next'), 'aria-label', 'gallery.viewer.next');
  i18n().bind(modal.querySelector('.modal-report'), 'gallery.viewer.report');
  document.body.appendChild(modal);

  // Close modal events
  const closeBtn = modal.querySelector('.modal-close');
  const modalImage = modal.querySelector('.modal-image');

  closeBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      closeModal();
    }
  });

  // Keyboard navigation
  document.addEventListener('keydown', (e) => {
    if (!modal.classList.contains('active')) return;
    if (document.querySelector('dialog.report-dialog[open]')) return;

    switch (e.key) {
      case 'Tab':
        trapModalFocus(e, modal);
        break;
      case 'Escape':
        e.preventDefault();
        closeModal();
        break;
      // Arrow keys follow the visual order, which is mirrored in right-to-left languages.
      case 'ArrowLeft':
        navigateModal(document.documentElement.dir === 'rtl' ? 1 : -1);
        break;
      case 'ArrowRight':
        navigateModal(document.documentElement.dir === 'rtl' ? -1 : 1);
        break;
    }
  });

  // Navigation buttons
  const prevBtn = modal.querySelector('.modal-prev');
  const nextBtn = modal.querySelector('.modal-next');

  prevBtn.addEventListener('click', () => navigateModal(-1));
  nextBtn.addEventListener('click', () => navigateModal(1));

  modal.querySelector('.modal-report').addEventListener('click', () => {
    const media = currentMediaList[currentIndex];
    if (!media) return;
    const targetName = media.uploaderHandle
      ? t('gallery.viewer.photoBy', { handle: media.uploaderHandle })
      : t('gallery.viewer.photo');
    window.openReportDialog({ targetType: 'MEDIA', targetId: Number(media.id), targetName });
  });

  modal.querySelector('.modal-delete').addEventListener('click', () => {
    const media = currentMediaList[currentIndex];
    if (media) deleteMedia(media.id);
  });
}

let currentMediaList = [];
let currentIndex = 0;
let modalOpener = null;
let modalOpenerMediaId = null;
let modalOpenerIndex = 0;
let previousBodyOverflow = '';

function openModal(mediaList, index, opener) {
  const media = mediaList[index];
  const modal = document.querySelector('.image-modal');
  if (!modal || !media) return;

  currentMediaList = mediaList;
  currentIndex = index;
  modalOpener = opener instanceof HTMLElement ? opener : document.activeElement;
  modalOpenerMediaId = String(media.id);
  modalOpenerIndex = index;

  const modalImage = modal.querySelector('.modal-image');
  const prevBtn = modal.querySelector('.modal-prev');
  const nextBtn = modal.querySelector('.modal-next');

  showModalImage(modalImage, mediaList[index].id, index);

  // Show/hide navigation buttons
  prevBtn.hidden = mediaList.length <= 1;
  nextBtn.hidden = mediaList.length <= 1;

  modal.classList.add('active');
  modal.setAttribute('aria-hidden', 'false');

  // Prevent body scroll when modal is open
  previousBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  modal.querySelector('.modal-close').focus({ preventScroll: true });
}

function showModalImage(modalImage, mediaId, index) {
  const deleteBtn = document.querySelector('.image-modal .modal-delete');
  if (deleteBtn) {
    const hideDelete = !currentMediaList[index]?.canDelete;
    const deleteHadFocus = document.activeElement === deleteBtn;
    deleteBtn.hidden = hideDelete;
    if (hideDelete && deleteHadFocus) {
      document.querySelector('.image-modal .modal-close')?.focus({ preventScroll: true });
    }
  }
  showModalDetails(currentMediaList[index]);
  modalImage.alt = t('gallery.page.photoAlt', { number: formatNumber(index + 1) });
  modalImage.removeAttribute('src');
  loadMediaImage(mediaId)
    .then(url => {
      // Ignore late responses after the user moved on to another image
      if (currentMediaList[currentIndex]?.id === mediaId) modalImage.src = url;
    })
    .catch(() => { modalImage.alt = t('gallery.page.imageUnavailable'); });
}

const UPLOAD_TIME_OPTIONS = { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' };

function showModalDetails(media) {
  const uploader = document.querySelector('.image-modal .modal-uploader');
  const uploadedAt = document.querySelector('.image-modal .modal-uploaded-at');

  // textContent only: display names are user input
  if (media?.uploaderHandle) {
    uploader.textContent = media.uploaderDisplayName || media.uploaderHandle;
    uploader.href = `/profile/profile.html?handle=${encodeURIComponent(media.uploaderHandle)}`;
  } else {
    uploader.textContent = t('gallery.viewer.unknownUser');
    uploader.removeAttribute('href');
  }

  const time = media?.uploadedAt ? new Date(media.uploadedAt) : null;
  uploadedAt.textContent = time && !isNaN(time)
    ? t('gallery.viewer.uploadedAt', { date: window.partyhubFormat.dateTime(time, UPLOAD_TIME_OPTIONS) })
    : '';

  // Signed-in viewers may report photos they did not upload.
  const report = document.querySelector('.image-modal .modal-report');
  const viewerId = window.authService?.getCurrentUserId?.();
  if (report) {
    report.hidden = viewerId == null || (media?.uploaderId != null && String(media.uploaderId) === String(viewerId));
  }
}

function isVisibleFocusTarget(element) {
  if (!(element instanceof HTMLElement) || !element.isConnected || element.hidden) return false;
  if (element.matches(':disabled, [aria-hidden="true"]')) return false;
  const style = window.getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

function modalFocusableElements(modal) {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(',');
  return Array.from(modal.querySelectorAll(selector)).filter(isVisibleFocusTarget);
}

function trapModalFocus(event, modal) {
  const focusable = modalFocusableElements(modal);
  if (focusable.length === 0) {
    event.preventDefault();
    modal.focus({ preventScroll: true });
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  const activeIndex = focusable.indexOf(active);

  if (activeIndex === -1 || (event.shiftKey && active === first) || (!event.shiftKey && active === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus({ preventScroll: true });
  }
}

function galleryOpeners() {
  return Array.from(document.querySelectorAll('.gallery-open-btn'));
}

function matchingGalleryOpener(mediaId) {
  if (mediaId === null) return null;
  const item = Array.from(document.querySelectorAll('.gallery-item'))
    .find(candidate => candidate.dataset.mediaId === String(mediaId));
  return item?.querySelector('.gallery-open-btn') || null;
}

function focusGalleryOpener({ preferredElement = null, mediaId = null, index = 0 } = {}) {
  let target = isVisibleFocusTarget(preferredElement) ? preferredElement : matchingGalleryOpener(mediaId);
  if (!isVisibleFocusTarget(target)) {
    const openers = galleryOpeners().filter(isVisibleFocusTarget);
    target = openers[Math.min(Math.max(index, 0), openers.length - 1)] || null;
  }
  if (!isVisibleFocusTarget(target)) {
    target = ['#addPhotosBtn', '#loginToAddBtn', '.back-btn']
      .map(selector => document.querySelector(selector))
      .find(isVisibleFocusTarget) || null;
  }
  target?.focus({ preventScroll: true });
}

function closeModal({ restoreFocus = true } = {}) {
  const modal = document.querySelector('.image-modal');
  if (!modal?.classList.contains('active')) return;

  const opener = modalOpener;
  const openerMediaId = modalOpenerMediaId;
  const openerIndex = modalOpenerIndex;

  modalOpener = null;
  modalOpenerMediaId = null;

  if (restoreFocus) {
    focusGalleryOpener({ preferredElement: opener, mediaId: openerMediaId, index: openerIndex });
  } else {
    document.querySelector('.back-btn')?.focus({ preventScroll: true });
  }

  modal.classList.remove('active');
  modal.setAttribute('aria-hidden', 'true');

  // Restore body scroll
  document.body.style.overflow = previousBodyOverflow;
}

function navigateModal(direction) {
  if (currentMediaList.length <= 1) return;

  currentIndex = (currentIndex + direction + currentMediaList.length) % currentMediaList.length;

  const modal = document.querySelector('.image-modal');
  const modalImage = modal.querySelector('.modal-image');

  showModalImage(modalImage, currentMediaList[currentIndex].id, currentIndex);
}

function showError(key) {
  const galleryGrid = document.getElementById('galleryGrid');
  if (galleryGrid) {
    const error = document.createElement("div");
    error.className = "no-images";
    i18n().bind(error, key);
    galleryGrid.replaceChildren(error);
  }

  const photoCountElement = document.getElementById('photo-count');
  if (photoCountElement) {
    i18n().bind(photoCountElement, 'gallery.page.photoCount', { count: 0 });
  }
}

// ---------- Upload ----------

const ALLOWED_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MiB, same limit as the server
const MAX_UPLOAD_FILES = 20;

function uploadsClosed() {
  return Date.now() >= galleryUploadDeadline;
}

function updateUploadActions() {
  const closed = uploadsClosed();
  const loggedIn = window.authService?.isLoggedIn();
  document.getElementById('addPhotosBtn').hidden = galleryLocked || closed || !loggedIn;
  document.getElementById('loginToAddBtn').hidden = galleryLocked || closed || loggedIn;
  document.getElementById('galleryUploadClosed').hidden = galleryLocked || !closed;
}

function setupUpload(partyId) {
  const addBtn = document.getElementById('addPhotosBtn');
  const loginBtn = document.getElementById('loginToAddBtn');
  const input = document.getElementById('photoInput');
  if (!addBtn || !loginBtn || !input || !window.authService) return;

  loginBtn.addEventListener('click', () => {
    window.authService.login({ redirectTo: window.location.pathname + window.location.search });
  });
  addBtn.addEventListener('click', () => {
    updateUploadActions();
    if (!addBtn.hidden) input.click();
  });
  input.addEventListener('change', async () => {
    const files = Array.from(input.files || []);
    // Reset so selecting the same file again still fires 'change'
    input.value = '';
    if (files.length > 0) {
      uploadInProgress = true;
      try {
        await uploadPhotos(partyId, files);
      } finally {
        uploadInProgress = false;
      }
    }
  });
}

/** The reason a file can't be uploaded, or null if it passes the client-side checks. */
function uploadProblem(file) {
  if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) return t('gallery.upload.wrongType');
  if (file.size === 0) return t('gallery.upload.empty');
  if (file.size > MAX_UPLOAD_BYTES) {
    const size = window.partyhubFormat.number(file.size / 1048576, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return t('gallery.upload.tooLarge', { size, max: formatNumber(5) });
  }
  return null;
}

async function uploadPhotos(partyId, files) {
  if (uploadsClosed()) {
    updateUploadActions();
    return;
  }
  if (files.length > MAX_UPLOAD_FILES) {
    showStatus(t('gallery.upload.tooMany', { max: formatNumber(MAX_UPLOAD_FILES), count: files.length, selected: formatNumber(files.length) }), { error: true });
    return;
  }
  const rejected = files
    .map(file => ({ name: file.name, reason: uploadProblem(file) }))
    .filter(item => item.reason);
  if (rejected.length > 0) {
    showStatus(t('gallery.upload.rejected'), { error: true, items: rejected });
    return;
  }

  const addBtn = document.getElementById('addPhotosBtn');
  addBtn.disabled = true;
  const failed = [];
  let uploaded = 0;

  // One request per photo keeps every request below the server and proxy body limits
  for (let i = 0; i < files.length; i++) {
    const progress = t('gallery.upload.progress', { current: formatNumber(i + 1), total: formatNumber(files.length) });
    addBtn.textContent = progress;
    showStatus(progress);
    const formData = new FormData();
    formData.append('file', files[i], files[i].name);
    try {
      const response = await window.authService.apiCall(
        `/api/parties/${encodeURIComponent(partyId)}/media/upload`,
        { method: 'POST', body: formData }
      );
      if (response.ok) {
        uploaded++;
      } else {
        failed.push({ name: files[i].name, reason: await errorMessage(response) });
      }
    } catch (error) {
      console.error('Upload failed:', error);
      failed.push({ name: files[i].name, reason: t('gallery.upload.networkError') });
    }
  }

  addBtn.disabled = false;
  i18n().bind(addBtn, 'gallery.page.addPhotos');
  await loadGallery(partyId);

  const done = t('gallery.upload.done', { count: uploaded, amount: formatNumber(uploaded) });
  if (failed.length > 0) {
    showStatus(t('gallery.upload.partlyFailed', { done, count: failed.length, amount: formatNumber(failed.length) }), { error: true, items: failed });
  } else {
    showStatus(done);
  }
}

// ---------- Delete ----------

const TRASH_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function createDeleteButton(mediaId) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'media-delete-btn';
  button.setAttribute('aria-label', t('gallery.page.deletePhoto'));
  button.innerHTML = TRASH_ICON;
  button.addEventListener('click', event => {
    event.stopPropagation(); // don't open the photo viewer
    deleteMedia(mediaId);
  });
  return button;
}

async function deleteMedia(mediaId) {
  if (!window.confirm(t('gallery.page.confirmDelete'))) return;

  const modal = document.querySelector('.image-modal');
  const modalWasOpen = Boolean(modal?.classList.contains('active'));
  const galleryItems = Array.from(document.querySelectorAll('.gallery-item'));
  const deletedIndex = modalWasOpen
    ? currentIndex
    : Math.max(galleryItems.findIndex(item => item.dataset.mediaId === String(mediaId)), 0);

  try {
    const response = await window.authService.apiCall(`/api/media/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE'
    });
    if (!response.ok) {
      showStatus(t('gallery.page.deleteFailed', { reason: await errorMessage(response) }), { error: true });
      return;
    }
  } catch (error) {
    console.error('Delete failed:', error);
    showStatus(t('gallery.page.deleteFailed', { reason: t('gallery.upload.networkError') }), { error: true });
    return;
  }

  if (modalWasOpen) {
    closeModal({ restoreFocus: false });
  }
  await loadGallery(currentPartyId);
  focusGalleryOpener({ index: deletedIndex });
  showStatus(t('gallery.page.deleted'));
}

// ---------- Status line ----------

/** Translated reason for a failed request: the API error code, else one per HTTP status. */
async function errorMessage(response) {
  let body = null;
  try {
    body = await response.json();
  } catch (_) {
    // not JSON, fall back to the status code
  }
  const fallback = {
    401: 'gallery.errors.loginAgain',
    403: 'gallery.errors.notAllowed',
    404: 'gallery.errors.notFound',
    413: 'gallery.errors.tooLarge',
  }[response.status] || 'gallery.errors.server';
  return i18n().errorText(body, fallback);
}

/** Shows a message (and optional per-file reasons) under the header; text only, never HTML. */
function showStatus(message, { error = false, items = [] } = {}) {
  const status = document.getElementById('galleryStatus');
  if (!status) return;
  status.replaceChildren(document.createTextNode(message));
  if (items.length > 0) {
    const list = document.createElement('ul');
    items.forEach(item => {
      const entry = document.createElement('li');
      entry.textContent = t('gallery.upload.fileReason', { name: item.name, reason: item.reason });
      list.appendChild(entry);
    });
    status.appendChild(list);
  }
  status.classList.toggle('is-error', error);
  status.hidden = false;
}
