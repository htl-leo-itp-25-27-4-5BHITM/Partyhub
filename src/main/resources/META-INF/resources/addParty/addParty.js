/* addParty.js */

document.addEventListener("DOMContentLoaded", async () => {
  // New parties and parties stored before currencies existed use euros (the backend does the same).
  const DEFAULT_CURRENCY = "EUR";
  // Currencies most hosts need come first; the rest follow by name in the viewer's language.
  const PINNED_CURRENCIES = [DEFAULT_CURRENCY, "USD", "GBP", "CHF", "PLN", "CZK", "HUF", "RON", "BGN", "SEK", "DKK",
    "NOK", "TRY", "UAH", "JPY", "CNY", "KRW", "INR", "ILS", "SAR"];
  if (window.requireAuth && !(await window.requireAuth())) {
    return;
  }
  const i18n = window.partyhubI18n;
  const t = i18n.t;
  const format = window.partyhubFormat;
  await i18n.ready();

  const form = document.querySelector(".party-form");
  const continueBtn = document.getElementById("continueBtn");
  const stepTitle = document.getElementById("stepTitle");
  const backArrow = document.querySelector(".back-arrow");
  const partyFeedback = document.getElementById("partyFeedback");

  const coverInput = document.getElementById("partyCover");
  const coverPreview = document.getElementById("partyCoverPreview");
  let preparedCover;
  let existingCover;
  let coverPreviewUrl;

  let existingFocus;
  let focusRequest;
  const focusStatus = document.getElementById("coverFocusStatus");

  const editor = document.getElementById("coverEditor");
  const frame = document.getElementById("coverFrame");
  const zoom = document.getElementById("coverZoom");
  const angle = document.getElementById("coverAngle");
  const auto = document.getElementById("autoCrop");
  const original = document.getElementById("originalCrop");
  const undo = document.getElementById("undoCrop");
  const redo = document.getElementById("redoCrop");
  const neutral = { x: .5, y: .5, zoom: 1, rotation: 0 };
  const history = [], future = [];
  const pointers = new Map();
  let crop, suggestion, drag, currentPhoto, slider;
  let gestureEdited = false;
  let revision = 0;
  let cropChanged = false;
  let tilt = 0;

  function updateHistory() {
    undo.disabled = !history.length;
    redo.disabled = !future.length;
  }

  function snapshot() {
    return {
      crop,
      cropChanged: cropChanged || currentPhoto !== existingCover,
      status: auto.disabled ? "" : focusStatus.textContent
    };
  }

  function remember() {
    revision++;
    history.push(snapshot());
    if (history.length > 50) history.shift();
    future.length = 0;
  }

  function restore(from, to) {
    if (!from.length) return;
    revision++;
    slider = null;
    to.push(snapshot());
    const state = from.pop();
    cropChanged = state.cropChanged;
    updateHistory();
    renderCrop(state.crop);
    focusStatus.textContent = state.status;
  }

  undo.addEventListener("click", () => restore(history, future));
  redo.addEventListener("click", () => restore(future, history));

  function applySuggestion(next) {
    remember();
    renderCrop(next, true);
    focusStatus.textContent = t("addParty.crop.applied");
  }

  original.addEventListener("click", () => {
    remember();
    renderCrop(neutral, true);
  });
  document.getElementById("centerCrop").addEventListener("click", () => {
    remember();
    renderCrop({ ...crop, x: .5, y: .5 }, true);
  });

  function renderCrop(next, edited = false) {
    crop = next;
    const degrees = next.rotation || 0;
    const fine = degrees - 90 * Math.round(degrees / 90);
    tilt = fine === -45 && angle.value === "45" ? 45 : fine;
    angle.value = String(tilt);
    document.getElementById("angleValue").textContent = angle.value + "°";
    zoom.value = String(next.zoom);
    document.getElementById("zoomValue").textContent = next.zoom.toFixed(2) + "×";
    window.applyImageFocus(coverPreview, next);
    if (edited) {
      updateHistory();
      cropChanged = true;
      focusStatus.textContent = "";
    }
  }

  function bounds() {
    return { ...window.cropGeometry(coverPreview, crop), zoom: crop.zoom };
  }

  // Work in the photo's axes, even when the photo has been rotated.
  function pan(start, dx, dy) {
    const u = (start.c * dx + start.s * dy) / start.width;
    const v = (start.c * dy - start.s * dx) / start.height;
    // At a flush edge, increase zoom just enough for the photo to follow the drag.
    const factor = Math.max(1,
      (start.halfX + u) / start.x, (start.halfX - u) / (1 - start.x),
      (start.halfY + v) / start.y, (start.halfY - v) / (1 - start.y));
    const scale = Math.min(3 / start.zoom, factor);
    const x = start.clamp(start.x - u / scale, start.halfX / scale);
    const y = start.clamp(start.y - v / scale, start.halfY / scale);
    renderCrop({ ...crop, x, y, zoom: start.zoom * scale }, true);
  }

  function rotate(degrees) {
    const rotation = ((degrees + 540) % 360) - 180;
    renderCrop({ ...crop, rotation }, true);
  }
  for (const [id, delta] of [["turnLeft", -90], ["turnRight", 90]]) {
    document.getElementById(id).addEventListener("click", () => {
      remember();
      rotate((crop.rotation || 0) + delta);
    });
  }
  for (const control of [zoom, angle]) {
    control.addEventListener("input", () => {
      if (slider !== control) remember();
      slider = control;
    });
    for (const event of ["change", "blur", "pointerup", "pointercancel"]) {
      control.addEventListener(event, () => { slider = null; });
    }
  }
  angle.addEventListener("input", () => {
    rotate((crop.rotation || 0) - tilt + Number(angle.value));
  });

  function gesture() {
    const [a, b = a] = pointers.values();
    const rect = frame.getBoundingClientRect();
    return {
      x: (a.clientX + b.clientX - rect.left - rect.right) / 2,
      y: (a.clientY + b.clientY - rect.top - rect.bottom) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    };
  }

  function pinch(start, point) {
    const b = start.bounds;
    const level = Math.min(3, Math.max(1, b.zoom * point.distance / Math.max(1, start.distance)));
    const scale = level / b.zoom;
    // Keep the source point between the fingertips anchored during a pinch.
    const dx = start.x - point.x / scale, dy = start.y - point.y / scale;
    const x = b.clamp(b.x + (b.c * dx + b.s * dy) / b.width, b.halfX / scale);
    const y = b.clamp(b.y + (b.c * dy - b.s * dx) / b.height, b.halfY / scale);
    renderCrop({ ...crop, x, y, zoom: level }, true);
  }

  frame.addEventListener("pointerdown", event => {
    if (!crop || event.button !== 0 || pointers.size >= 2) return;
    frame.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
    drag = { ...gesture(), bounds: bounds(), tapped: pointers.size === 1 };
  });
  frame.addEventListener("pointermove", event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, event);
    const point = gesture();
    const dx = point.x - drag.x, dy = point.y - drag.y;
    if (!gestureEdited) {
      if (Math.hypot(dx, dy, point.distance - drag.distance) < 4) return;
      remember();
      gestureEdited = true;
      frame.classList.add("editing");
    }
    if (pointers.size === 2) pinch(drag, point);
    else pan(drag.bounds, dx, dy);
  });

  function endGesture(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size) {
      drag = { ...gesture(), bounds: bounds(), tapped: false };
      return;
    }
    if (event.type === "pointerup" && !gestureEdited && drag.tapped) {
      const b = drag.bounds;
      const x = b.clamp(b.x + (b.c * drag.x + b.s * drag.y) / b.width, 0);
      const y = b.clamp(b.y + (b.c * drag.y - b.s * drag.x) / b.height, 0);
      const factor = Math.max(1, b.halfX / Math.min(x, 1 - x), b.halfY / Math.min(y, 1 - y));
      remember();
      renderCrop({ ...crop, x, y, zoom: Math.min(3, crop.zoom * factor) }, true);
    }
    gestureEdited = false;
    frame.classList.remove("editing");
    drag = null;
  }
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
    frame.addEventListener(event, endGesture);
  }
  frame.addEventListener("keydown", event => {
    const delta = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[event.key];
    if (!crop || !delta) return;
    event.preventDefault();
    remember();
    pan(bounds(), ...delta);
  });
  zoom.addEventListener("input", () => renderCrop({ ...crop, zoom: Number(zoom.value) }, true));

  async function suggestCrop(file) {
    const request = new AbortController();
    focusRequest = request;
    auto.disabled = true;
    const requestedAt = revision;
    focusStatus.textContent = t("addParty.crop.adjusting");
    try {
      const body = new FormData();
      body.append("cover", file);
      const response = await window.authService.apiCall("/api/parties/cover-focus", {
        method: "POST", body, signal: request.signal
      });
      if (!response.ok) throw new Error("Preview unavailable");
      const next = await response.json();
      if (request.signal.aborted) return;
      suggestion = next;
      if (requestedAt !== revision) return;
      applySuggestion(next);
    } catch {
      if (!request.signal.aborted && requestedAt === revision) {
        if (file !== existingCover) cropChanged = true;
        focusStatus.textContent = t("addParty.crop.unavailable");
      }
    } finally {
      if (!request.signal.aborted) auto.disabled = false;
    }
  }

  auto.addEventListener("click", () => {
    if (!suggestion) return suggestCrop(currentPhoto);
    applySuggestion(suggestion);
  });

  async function showCoverPreview(file) {
    focusRequest?.abort();
    coverPreview.focusObserver?.disconnect();
    editor.hidden = true;
    auto.disabled = false;
    crop = suggestion = drag = slider = null;
    pointers.clear();
    gestureEdited = false;
    frame.classList.remove("editing");
    history.length = future.length = 0;
    revision++;
    cropChanged = false;
    currentPhoto = file;
    focusStatus.textContent = "";
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    coverPreviewUrl = file ? URL.createObjectURL(file) : null;
    if (!file) {
      coverPreview.removeAttribute("src");
      return;
    }
    const url = coverPreviewUrl;
    coverPreview.src = url;
    try {
      await coverPreview.decode();
    } catch {
      if (url === coverPreviewUrl) focusStatus.textContent = t("error.image_unreadable");
      return;
    }
    if (url !== coverPreviewUrl) return;
    editor.hidden = false;
    updateHistory();
    renderCrop(file === existingCover ? existingFocus : neutral);
  }

  coverInput.addEventListener("change", async () => {
    const file = coverInput.files[0];
    clearFeedback();
    showCoverPreview(null);
    preparedCover = file ? window.photoUpload.prepare(file) : null;
    if (!file) return showCoverPreview(existingCover);
    focusStatus.textContent = t("addParty.crop.preparing");
    try {
      const photo = await preparedCover;
      if (coverInput.files[0] === file) showCoverPreview(photo);
    } catch (error) {
      if (coverInput.files[0] !== file) return;
      coverInput.value = "";
      preparedCover = null;
      showCoverPreview(existingCover);
      showFeedbackText(window.photoUpload.problem(file) || window.partyhubI18n.t("error.image_unreadable"), "error");
    }
  });

  const addressInput = document.getElementById("location_address");
  const addressSuggestions = document.getElementById("addressSuggestions");

  const userList = document.getElementById("userList");
  const everyoneHint = document.getElementById("everyoneHint");

  const mapElement = document.getElementById("addPartyMap");
  const mapMessage = document.getElementById("mapMessage");

  const visButtons = document.querySelectorAll(".vis-card");

  const steps = document.querySelectorAll(".step");
  const wizardSteps = document.querySelectorAll(".wizard-step");

  const LAST_STEP = 5; // map preview; "Continue" there saves the party
  let currentStep = 1;
  let visibility = "private";
  let selectedUsers = [];
  let invitedUsersById = new Map();

  let addPartyMap = null;
  let addPartyMarker = null;

  let fpStart = null;
  let fpEnd = null;

  let addressSearchTimeout = null;

  const state = {
    id: null,
    title: "",
    description: "",
    time_start: null,
    time_end: null,
    location_address: "",
    latitude: null,
    longitude: null,
    visibility: "private",
    entry_costs: null,
    fee_currency: DEFAULT_CURRENCY,
    theme: null,
    min_age: 18,
    max_age: null,
    website: null,
  };

  const params = new URLSearchParams(window.location.search);

  const editPartyId =
    params.get("id") ||
    params.get("partyId") ||
    params.get("edit") ||
    null;

  const isEditMode = Boolean(editPartyId);

  const stepTitles = {
    1: isEditMode ? "addParty.steps.edit" : "addParty.steps.create",
    2: "addParty.steps.guests",
    3: "addParty.steps.details",
    4: "addParty.steps.bring",
    5: "addParty.steps.map",
  };

  // The hidden inputs keep the machine format ("d.m.Y H:i", also stored in drafts); the visible
  // inputs show the date in the app language and formats. DISPLAY_FORMAT marks that case.
  const INPUT_FORMAT = "d.m.Y H:i";
  const DISPLAY_FORMAT = "partyhub-display";
  const ARIA_FORMAT = "partyhub-aria";

  let draftStore = null;
  let activeDraftId = null;
  let markDraftChanged = () => {};
  init();

  async function init() {
    window.partyLanguages.setupEditor(document.getElementById("contentLanguage"));
    setupCurrencySelect();
    setupFlatpickr();
    setupStepButtons();
    setupVisibilityButtons();
    setupAddressSearch();

    i18n.onChange(() => {
      setupFlatpickr();
      if (userList?.childElementCount) loadUsers();
    });

    if (isEditMode) {
      i18n.bind(continueBtn, "addParty.form.continue");
      await loadPartyForEdit(editPartyId);
      await window.BringAlongStep?.load(editPartyId);
    }

    setupDrafts();
    await loadUsers();

    showStep(currentStep, false);
  }

  function setupCurrencySelect() {
    const select = document.getElementById("feeCurrency");
    if (!select || !window.partyhubFormat) return;
    const fill = () => {
      const selected = select.value || state.fee_currency || DEFAULT_CURRENCY;
      select.replaceChildren(...window.partyhubFormat.currencies(PINNED_CURRENCIES).map(({ code, name }) => {
        const option = document.createElement("option");
        option.value = code;
        // Code first: on narrow screens a cut-off hides part of the name, never the code.
        option.textContent = name === code ? code : `${code} · ${name}`;
        return option;
      }));
      select.value = selected;
      updateFeeStep();
    };
    fill();
    select.addEventListener("change", updateFeeStep);
    // Currency names follow the app language.
    window.addEventListener("partyhub:languagechange", fill);
  }

  /** The fee input accepts exactly the decimals the currency has (none for JPY). */
  function updateFeeStep() {
    const select = document.getElementById("feeCurrency");
    const input = form?.elements?.entry_costs;
    if (!select || !input || !window.partyhubFormat) return;
    const digits = window.partyhubFormat.fractionDigits(select.value || DEFAULT_CURRENCY);
    input.step = digits === 0 ? "1" : (1 / 10 ** digits).toFixed(digits);
  }

  // A new editor is always independent of previously saved drafts.
  function setupDrafts() {
    const save = document.getElementById("saveDraft");
    document.getElementById("draftActions").hidden = isEditMode;
    if (isEditMode) return;
    const userId = getCurrentUserIdSafe();
    if (!userId || !window.PartyDrafts) {
      save.disabled = true;
      return;
    }
    draftStore = window.PartyDrafts.forUser(userId);
    const requestedId = params.get("draft");
    if (requestedId) {
      try {
        const saved = draftStore.get(requestedId);
        if (saved) {
          activeDraftId = saved.id;
          restoreDraft(saved);
        } else {
          showFeedback("addParty.form.draftNotFound", "error");
        }
      } catch (error) {
        console.warn("Draft could not be opened", error);
        // Do not overwrite a draft we could not load.
        save.disabled = true;
        showFeedback("addParty.form.draftUnreadable", "error");
      }
    }
    function showSavedState(saved) {
      save.dataset.saved = String(saved);
      save.setAttribute("aria-disabled", String(saved));
      i18n.bind(document.getElementById("draftSaveLabel"), saved ? "addParty.form.saved" : "addParty.form.saveDraft");
    }
    markDraftChanged = () => showSavedState(false);
    showSavedState(Boolean(activeDraftId) && !save.disabled);
    form.addEventListener("input", () => showSavedState(false));
    form.addEventListener("change", () => showSavedState(false));
    form.addEventListener("click", (event) => {
      if (event.target.closest(".vis-card, .ba-step-btn, .ba-step-link, .suggestion-item")) showSavedState(false);
    });
    save.addEventListener("click", () => {
      if (save.dataset.saved === "true") return;
      readFormIntoState();
      const fields = {};
      for (const input of form.querySelectorAll("input[name], textarea[name], select[name]")) {
        if (input.type !== "checkbox" && input.type !== "file") fields[input.name] = input.value;
      }
      try {
        const saved = draftStore.save({
          fields, step: currentStep, visibility, selectedUsers,
          latitude: state.latitude, longitude: state.longitude,
          bringAlong: window.BringAlongStep?.snapshot(),
        }, activeDraftId);
        activeDraftId = saved.id;
        const url = new URL(window.location.href);
        url.searchParams.set("draft", activeDraftId);
        window.history.replaceState(null, "", url);
        clearFeedback();
        showSavedState(true);
      } catch {
        showSavedState(false);
        showFeedback("addParty.form.draftSaveFailed", "error");
      }
    });
  }

  function restoreDraft(saved) {
    for (const input of form.querySelectorAll("input[name], textarea[name], select[name]")) {
      if (Object.hasOwn(saved.fields, input.name)) input.value = saved.fields[input.name];
    }
    state.latitude = saved.latitude ?? null;
    state.longitude = saved.longitude ?? null;
    visibility = saved.visibility === "public" ? "public" : "private";
    selectedUsers = saved.selectedUsers || [];
    setVisibilityFromParty();
    // Drafts saved before currencies existed have no fee_currency and stay EUR.
    if (!Object.hasOwn(saved.fields, "fee_currency")) setInputValue("fee_currency", DEFAULT_CURRENCY);
    updateFeeStep();
    fpStart?.setDate(saved.fields.time_start || null, false, INPUT_FORMAT);
    fpEnd?.setDate(saved.fields.time_end || null, false, INPUT_FORMAT);
    readFormIntoState();
    window.BringAlongStep?.restore(saved.bringAlong);
    currentStep = Math.min(LAST_STEP, Math.max(1, Number(saved.step) || 1));
  }

  /**
   * flatpickr locale built from the app language (task 8.3): month and weekday names, day
   * periods, clock and first weekday from format.js, control labels from the catalog. This
   * covers every registry language without loading flatpickr's own locale files.
   */
  function pickerLocale() {
    return {
      ...format.calendarNames(),
      firstDayOfWeek: format.weekStart() % 7,
      rangeSeparator: t("addParty.picker.rangeSeparator"),
      weekAbbreviation: t("addParty.picker.weekAbbreviation"),
      scrollTitle: t("addParty.picker.scrollTitle"),
      toggleTitle: t("addParty.picker.toggleTitle"),
      yearAriaLabel: t("addParty.picker.year"),
      monthAriaLabel: t("addParty.picker.month"),
      hourAriaLabel: t("addParty.picker.hour"),
      minuteAriaLabel: t("addParty.picker.minute"),
      time_24hr: !format.hour12(),
      ordinal: () => "",
    };
  }

  function formatPickerDate(date, pattern) {
    if (pattern === DISPLAY_FORMAT) return format.dateTime(date);
    if (pattern === ARIA_FORMAT) return format.date(date, { dateStyle: "long" });
    return flatpickr.formatDate(date, pattern);
  }

  /** Creates the pickers, or re-creates them with the same dates after a language switch. */
  function setupFlatpickr() {
    if (typeof flatpickr === "undefined") {
      console.error("Flatpickr was not loaded.");
      return;
    }

    const earliestDate = isEditMode ? undefined : "today";
    const startDates = fpStart?.selectedDates || [];
    const endDates = fpEnd?.selectedDates || [];
    fpStart?.destroy();
    fpEnd?.destroy();
    const common = {
      enableTime: true,
      dateFormat: INPUT_FORMAT,
      altInput: true,
      altFormat: DISPLAY_FORMAT,
      ariaDateFormat: ARIA_FORMAT,
      formatDate: formatPickerDate,
      locale: pickerLocale(),
      time_24hr: !format.hour12(),
      minDate: earliestDate,
    };

    fpStart = flatpickr("#time_start", {
      ...common,
      onChange: function (selectedDates) {
        state.time_start = selectedDates[0] ?? null;
        fpEnd?.set("minDate", state.time_start ?? earliestDate);
      },
    });

    fpEnd = flatpickr("#time_end", {
      ...common,
      minDate: state.time_start ?? earliestDate,
      onChange: function (selectedDates) {
        if (selectedDates.length > 0) {
          state.time_end = selectedDates[0];
        }
      },
    });

    // The visible inputs are flatpickr's copies; their placeholders follow the language too.
    i18n.bindAttr(fpStart.altInput, "placeholder", "addParty.form.startTime");
    i18n.bindAttr(fpEnd.altInput, "placeholder", "addParty.form.endTime");
    if (startDates.length) fpStart.setDate(startDates, false);
    if (endDates.length) fpEnd.setDate(endDates, false);
  }

  function setupStepButtons() {
    wizardSteps.forEach((step) => {
      step.querySelector("button").addEventListener("click", () => {
        clearFeedback();
        currentStep = Number(step.dataset.stepIndicator);
        showStep(currentStep);
      });
    });

    continueBtn.addEventListener("click", async () => {
      clearFeedback();

      if (currentStep < LAST_STEP) {
        if (!validateStep(currentStep)) {
          return;
        }

        currentStep++;
        showStep(currentStep);
        return;
      }

      if (!validateStep(LAST_STEP)) {
        return;
      }

      await saveParty();
    });

    backArrow.addEventListener("click", () => {
      if (currentStep > 1) {
        currentStep--;
        showStep(currentStep);
      } else {
        window.history.back();
      }
    });
  }

  function setupVisibilityButtons() {
    visButtons.forEach((button) => {
      button.addEventListener("click", () => {
        visButtons.forEach((btn) => btn.classList.remove("active"));
        button.classList.add("active");

        visibility = button.dataset.mode;
        state.visibility = visibility;

        updateVisibilityUI();
      });
    });

    updateVisibilityUI();
  }

  function updateVisibilityUI() {
    if (!userList || !everyoneHint) {
      return;
    }

    if (visibility === "public") {
      userList.style.display = "none";
      everyoneHint.style.display = "block";
      selectedUsers = [];
    } else {
      userList.style.display = "block";
      everyoneHint.style.display = "none";
    }
  }

  function setupAddressSearch() {
    if (!addressInput) {
      console.error("Address field with id='location_address' was not found.");
      return;
    }

    addressInput.addEventListener("input", () => {
      const value = addressInput.value.trim();

      state.location_address = value;
      // Typed text no longer matches the last picked suggestion; geocode it again later.
      state.latitude = null;
      state.longitude = null;

      if (!value) {
        clearAddressSuggestions();
        return;
      }

      clearTimeout(addressSearchTimeout);

      addressSearchTimeout = setTimeout(() => {
        searchAddress(value);
      }, 400);
    });

    document.addEventListener("click", (event) => {
      if (
        addressSuggestions &&
        !addressSuggestions.contains(event.target) &&
        event.target !== addressInput
      ) {
        clearAddressSuggestions();
      }
    });
  }

  async function searchAddress(query) {
    if (!query || query.length < 3) {
      clearAddressSuggestions();
      return;
    }

    try {
      const url =
        "https://nominatim.openstreetmap.org/search?" +
        new URLSearchParams({
          q: query,
          format: "json",
          addressdetails: "1",
          limit: "5",
          countrycodes: "at",
        });

      const response = await fetch(url, {
        headers: {
          "Accept-Language": "en",
        },
      });

      if (!response.ok) {
        throw new Error("Address search failed.");
      }

      const results = await response.json();
      renderAddressSuggestions(results);
    } catch (error) {
      console.error("Error during address search:", error);
    }
  }

  function renderAddressSuggestions(results) {
    if (!addressSuggestions) {
      return;
    }

    clearAddressSuggestions();

    if (!results || results.length === 0) {
      return;
    }

    results.forEach((result) => {
      const item = document.createElement("div");
      item.className = "suggestion-item";
      item.textContent = result.display_name;

      item.addEventListener("click", () => {
        selectAddress(result);
      });

      addressSuggestions.appendChild(item);
    });
  }

  function selectAddress(result) {
    const displayName = result.display_name || "";

    state.location_address = displayName;
    state.latitude = Number(result.lat);
    state.longitude = Number(result.lon);

    if (addressInput) {
      addressInput.value = displayName;
      addressInput.dispatchEvent(new Event("change", { bubbles: true }));
    }

    clearAddressSuggestions();

    console.log("Selected address:", {
      address: state.location_address,
      latitude: state.latitude,
      longitude: state.longitude,
    });

    updateMapMarker();
  }

  function clearAddressSuggestions() {
    if (addressSuggestions) {
      addressSuggestions.innerHTML = "";
    }
  }

  async function loadUsers() {
    if (!userList) {
      return;
    }

    userList.innerHTML = "";

    try {
      const currentUserId = getCurrentUserIdSafe();
      let users = [];

      if (currentUserId) {
        const [followersRaw, followingRaw] = await Promise.all([
          fetchUsers(`/api/users/${encodeURIComponent(currentUserId)}/followers`),
          fetchUsers(`/api/users/${encodeURIComponent(currentUserId)}/following`),
        ]);

        users = getMutualUsers(
          normalizeUsers(followersRaw),
          normalizeUsers(followingRaw),
          currentUserId
        );
      } else {
        users = normalizeUsers(await fetchUsers("/api/users"));
      }

      users = mergeInvitedUsers(users);
      users = uniqueUsersById(users);

      if (!users || users.length === 0) {
        showUserListMessage(currentUserId ? "addParty.form.noFriends" : "addParty.form.noUsers");
        return;
      }

      users.forEach((user) => {
        const id = getUserId(user);
        const username =
          user.distinctName ||
          user.username ||
          user.handle ||
          user.displayName ||
          user.name ||
          user.email ||
          t("addParty.form.userFallback", { id });

        if (!id) {
          return;
        }

        const isSelected = isSelectedUser(id);
        const item = document.createElement("label");
        item.className = "user-card";
        item.dataset.userId = id;

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "user-card-checkbox";
        checkbox.checked = isSelected;

        const name = document.createElement("span");
        name.className = "user-card-name";
        name.textContent = username.startsWith("@") ? username : `@${username}`;

        if (isSelected) {
          item.classList.add("selected");
        }

        checkbox.addEventListener("change", () => {
          setSelectedUser(id, checkbox.checked, item);
        });

        item.append(checkbox, name);
        userList.appendChild(item);
      });
    } catch (error) {
      console.error("Error loading users:", error);
      showUserListMessage("addParty.form.usersFailed");
    }
  }

  function showUserListMessage(key) {
    const message = document.createElement("p");
    i18n.bind(message, key);
    userList.replaceChildren(message);
  }

  async function fetchUsers(url) {
    const response = await window.authService.apiCall(url, { cache: "no-store" });

    if (!response.ok) {
      throw new Error(`Users could not be loaded: ${response.status}`);
    }

    return response.json();
  }

  function getUserId(user) {
    return user?.id ?? user?.userId ?? user?.user_id ?? null;
  }

  function uniqueUsersById(users) {
    const seen = new Set();

    return users.filter((user) => {
      const id = getUserId(user);

      if (id == null || seen.has(String(id))) {
        return false;
      }

      seen.add(String(id));
      return true;
    });
  }

  function mergeInvitedUsers(users) {
    if (!invitedUsersById.size) {
      return users;
    }

    const merged = [...users];
    const userIds = new Set(
      merged
        .map(getUserId)
        .filter((id) => id != null)
        .map(String)
    );

    invitedUsersById.forEach((user, id) => {
      if (!userIds.has(String(id))) {
        merged.push(user);
      }
    });

    return merged;
  }

  function getMutualUsers(followers, following, currentUserId) {
    const followingIds = new Set(
      following
        .map(getUserId)
        .filter((id) => id != null)
        .map(String)
    );

    return followers.filter((user) => {
      const id = getUserId(user);
      return (
        id != null &&
        String(id) !== String(currentUserId) &&
        followingIds.has(String(id))
      );
    });
  }

  function normalizeUsers(users) {
    if (!Array.isArray(users)) {
      return [];
    }

    return users
      .map((entry) => {
        if (entry.follower) {
          return entry.follower;
        }

        if (entry.following) {
          return entry.following;
        }

        if (entry.user) {
          return entry.user;
        }

        return entry;
      })
      .filter(Boolean);
  }

  function isSelectedUser(id) {
    const idAsString = String(id);
    return selectedUsers.map(String).includes(idAsString);
  }

  function setSelectedUser(id, checked, item) {
    const idAsString = String(id);

    if (checked && !isSelectedUser(id)) {
      selectedUsers.push(id);
    }

    if (!checked) {
      selectedUsers = selectedUsers.filter((userId) => String(userId) !== idAsString);
    }

    if (item) {
      item.classList.toggle("selected", checked);
    }

    console.log("Selected users:", selectedUsers);
  }

  async function loadPartyForEdit(id) {
    try {
      let party = null;
      const currentUserId = getCurrentUserIdSafe();
      const headers = { "Cache-Control": "no-cache" };
      const partyUrl = `/api/parties/${encodeURIComponent(id)}`;

      let response = await window.authService.apiCall(partyUrl, { authRequired: false, cache: "no-store", headers });

      if (response.ok) {
        party = await response.json();
      } else {
        console.warn(`${partyUrl} failed, trying the backend party list ...`);
        const listResponse = await window.authService.apiCall("/api/parties", {
          authRequired: false,
          cache: "no-store",
          headers
        });

        if (!listResponse.ok) {
          throw new Error(
            `Party could not be loaded from the backend. Detail status: ${response.status}, list status: ${listResponse.status}`
          );
        }

        const parties = await listResponse.json();
        party = parties.find((p) => String(p.id) === String(id));

        if (!party) {
          throw new Error(`Party with ID ${id} was not found in the visible backend party list.`);
        }
      }

      console.log("Loaded party:", party);
      console.log("All field names:", Object.keys(party));
      console.log("Address location_address:", party.location_address);
      console.log("Address locationAddress:", party.locationAddress);
      console.log("Address address:", party.address);
      console.log("Address location:", party.location);

      fillFormWithParty(party);
      if (party.hasCoverPhoto) {
        window.authService.apiCall(`${partyUrl}/cover`)
          .then(async (coverResponse) => {
            if (!coverResponse.ok) return;
            existingCover = await coverResponse.blob();
            existingFocus = window.coverFocus(coverResponse);
            if (!coverInput.files.length) showCoverPreview(existingCover);
          })
          .catch(() => {});
      }
      await loadExistingInvitesForEdit(id, currentUserId);
    } catch (error) {
      console.error("Error loading party:", error);
      showFeedback("addParty.form.loadFailed", "error");
    }
  }

  async function loadExistingInvitesForEdit(partyId, currentUserId) {
    if (!isEditMode || !partyId || !currentUserId) {
      return;
    }

    invitedUsersById = new Map();

    try {
      const response = await window.authService.apiCall(
        `/api/parties/${encodeURIComponent(partyId)}/invited-members`,
        {
          cache: "no-store",
          headers: {
            "Cache-Control": "no-cache"
          },
        }
      );

      if (!response.ok) {
        console.warn("Existing invitations could not be loaded:", response.status);
        return;
      }

      const invitedMembers = await response.json();
      const activeInvitedIds = [];

      if (Array.isArray(invitedMembers)) {
        invitedMembers.forEach((member) => {
          const userId = getUserId(member);

          if (userId == null) {
            return;
          }

          invitedUsersById.set(String(userId), member);

          if (isActiveInvitationStatus(member.status)) {
            activeInvitedIds.push(userId);
          }
        });
      }

      selectedUsers = uniqueIds(activeInvitedIds);
    } catch (error) {
      console.warn("Existing invitations could not be loaded:", error);
    }
  }

  function isActiveInvitationStatus(status) {
    const normalized = String(status ?? "PENDING").toUpperCase();
    return normalized !== "DECLINED" &&
      normalized !== "REJECTED" &&
      normalized !== "CANCELLED" &&
      normalized !== "CANCELED";
  }

  function uniqueIds(ids) {
    const seen = new Set();

    return ids.filter((id) => {
      const key = String(id);

      if (seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    });
  }

  function fillFormWithParty(party) {
  state.id = party.id ?? editPartyId;

  const title = party.title || "";
  const description = party.description || "";

  let locationAddress =
    party.location_address ||
    party.locationAddress ||
    party.location_adress ||
    party.locationAdress ||
    party.address ||
    party.adress ||
    party.location?.address ||
    party.location?.adress ||
    party.location?.location_address ||
    party.location?.location_adress ||
    party.location?.display_name ||
    party.location?.displayName ||
    "";

  const latitude =
    party.latitude ??
    party.lat ??
    party.location_latitude ??
    party.locationLatitude ??
    party.location?.latitude ??
    null;

  const longitude =
    party.longitude ??
    party.lon ??
    party.lng ??
    party.location_longitude ??
    party.locationLongitude ??
    party.location?.longitude ??
    null;

  state.title = title;
  state.description = description;
  state.location_address = locationAddress;
  state.latitude = latitude !== null ? Number(latitude) : null;
  state.longitude = longitude !== null ? Number(longitude) : null;

  if (!locationAddress && state.latitude && state.longitude) {
    reverseGeocodeAddress(state.latitude, state.longitude);
  }

  // The backend stores "PRIVATE"/"PUBLIC"; the wizard works with lowercase modes.
  state.visibility =
    String(party.visibility || "private").trim().toLowerCase() === "public" ? "public" : "private";
  visibility = state.visibility;

  state.entry_costs =
    party.entry_costs ??
    party.entryCosts ??
    party.fee ??
    null;

  state.theme = party.theme || null;
  state.min_age = party.min_age ?? party.minAge ?? 18;
  state.max_age = party.max_age ?? party.maxAge ?? null;
  state.website = party.website || null;

  setInputValue("title", title);
  setInputValue("description", description);
  setInputValue("contentLanguage", party.contentLanguage || "und");

  const realAddressInput = document.getElementById("location_address");

  if (realAddressInput) {
    realAddressInput.value = locationAddress;
    realAddressInput.setAttribute("value", locationAddress);
  }

  setInputValue("entry_costs", state.entry_costs);
  state.fee_currency = party.feeCurrency || DEFAULT_CURRENCY;
  setInputValue("fee_currency", state.fee_currency);
  updateFeeStep();
  setInputValue("theme", state.theme);
  setInputValue("min_age", state.min_age);
  setInputValue("max_age", state.max_age);
  setInputValue("website", state.website);

  setDateValues(party);
  setVisibilityFromParty();

  console.log("Address written into field:", locationAddress);
  console.log("State after loading:", state);
}

  function setInputValue(name, value) {
    if (!form || !form.elements[name]) {
      console.warn(`Input with name='${name}' was not found.`);
      return;
    }

    form.elements[name].value = value ?? "";
  }


  async function reverseGeocodeAddress(latitude, longitude) {
  try {
    const url =
      "https://nominatim.openstreetmap.org/reverse?" +
      new URLSearchParams({
        lat: latitude,
        lon: longitude,
        format: "json",
        addressdetails: "1",
      });

    const response = await fetch(url, {
      headers: {
        "Accept-Language": "en",
      },
    });

    if (!response.ok) {
      throw new Error("Reverse geocoding failed.");
    }

    const result = await response.json();

    const foundAddress = result.display_name || "";

    console.log("Address found from coordinates:", foundAddress);

    if (foundAddress) {
      state.location_address = foundAddress;

      const realAddressInput = document.getElementById("location_address");

      if (realAddressInput) {
        realAddressInput.value = foundAddress;
        realAddressInput.setAttribute("value", foundAddress);
      }
    }
  } catch (error) {
    console.error("Address could not be loaded from coordinates:", error);
  }
}

 function setDateValues(party) {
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

  console.log("Start time from backend:", startValue);
  console.log("End time from backend:", endValue);

  if (startValue) {
    const startDate = parseBackendDate(startValue);

    console.log("StartDate parsed:", startDate);

    if (startDate && !isNaN(startDate.getTime())) {
      state.time_start = startDate;

      if (fpStart) {
        fpStart.setDate(startDate, true);
      }

      const startInput = document.getElementById("time_start");
      if (startInput) {
        startInput.value = formatDateForInput(startDate);
      }
    }
  }

  if (endValue) {
    const endDate = parseBackendDate(endValue);

    console.log("EndDate parsed:", endDate);

    if (endDate && !isNaN(endDate.getTime())) {
      state.time_end = endDate;

      if (fpEnd) {
        fpEnd.setDate(endDate, true);
      }

      const endInput = document.getElementById("time_end");
      if (endInput) {
        endInput.value = formatDateForInput(endDate);
      }
    }
  }
}

function parseBackendDate(value) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return value;
  }

  if (typeof value === "string") {
    // If the backend sends e.g. "2026-04-08T21:00:00"
    const normalDate = new Date(value);

    if (!isNaN(normalDate.getTime())) {
      return normalDate;
    }

    // If the backend sends e.g. "08.04.2026 21:00"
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

  function setVisibilityFromParty() {
    visButtons.forEach((button) => {
      button.classList.remove("active");

      if (button.dataset.mode === visibility) {
        button.classList.add("active");
      }
    });

    updateVisibilityUI();
  }

  function showStep(stepNumber, markChanged = true) {
    steps.forEach((step) => {
      const number = Number(step.dataset.step);
      step.classList.toggle("active", number === stepNumber);
    });

    if (stepTitle) {
      if (stepTitles[stepNumber]) i18n.bind(stepTitle, stepTitles[stepNumber]);
    }

    updateWizard(stepNumber);
    if (!isEditMode) window.partyOnboarding?.hostStep(stepNumber);
    if (markChanged) markDraftChanged();

    if (stepNumber === LAST_STEP) {
      i18n.bind(continueBtn, isEditMode ? "addParty.form.saveChanges" : "addParty.form.createParty");
      showMapPreview();
    } else {
      i18n.bind(continueBtn, "addParty.form.continue");
    }
  }

  function updateWizard(stepNumber) {
    wizardSteps.forEach((step) => {
      const number = Number(step.dataset.stepIndicator);
      const isActive = number === stepNumber;

      step.classList.toggle("active", isActive);
      step.classList.toggle("done", number < stepNumber);

      if (isActive) {
        step.setAttribute("aria-current", "step");
        step.querySelector("button").setAttribute("aria-current", "step");
      } else {
        step.removeAttribute("aria-current");
        step.querySelector("button").removeAttribute("aria-current");
      }
    });
  }

  function validateStep(stepNumber) {
    readFormIntoState();

    if (stepNumber === 1) {
      if (!state.title.trim()) {
        showFeedback("addParty.validation.name", "error");
        return false;
      }

      if (!state.description.trim()) {
        showFeedback("addParty.validation.description", "error");
        return false;
      }

      if (!state.time_start) {
        showFeedback("addParty.validation.start", "error");
        return false;
      }

      if (!state.time_end) {
        showFeedback("addParty.validation.end", "error");
        return false;
      }

      if (state.time_end <= state.time_start) {
        showFeedback("addParty.validation.endBeforeStart", "error");
        return false;
      }

      if (!state.location_address.trim()) {
        showFeedback("addParty.validation.address", "error");
        return false;
      }

      return true;
    }

    if (stepNumber === 2) {
      if (visibility === "private" && selectedUsers.length === 0) {
        const confirmPrivateWithoutUsers = confirm(t("addParty.validation.noGuests"));

        if (!confirmPrivateWithoutUsers) {
          return false;
        }
      }

      return true;
    }

    if (stepNumber === 3) {
      const minAge = state.min_age;
      const maxAge = state.max_age;

      if (minAge !== null && minAge < 0) {
        showFeedback("addParty.validation.minAgeNegative", "error");
        return false;
      }

      if (maxAge !== null && maxAge < 0) {
        showFeedback("addParty.validation.maxAgeNegative", "error");
        return false;
      }

      if (minAge !== null && maxAge !== null && maxAge < minAge) {
        showFeedback("addParty.validation.maxBelowMin", "error");
        return false;
      }

      return true;
    }

    if (stepNumber === 4) {
      return window.BringAlongStep ? window.BringAlongStep.validate() : true;
    }

    return true;
  }

  function readFormIntoState() {
    state.title = getInputValue("title");
    state.description = getInputValue("description");

    if (addressInput) {
      state.location_address = addressInput.value.trim();
    }

    state.visibility = visibility;

    state.entry_costs = getNumberValue("entry_costs");
    state.fee_currency = getInputValue("fee_currency") || DEFAULT_CURRENCY;
    state.theme = emptyToNull(getInputValue("theme"));
    state.min_age = getNumberValue("min_age");
    state.max_age = getNumberValue("max_age");
    state.website = emptyToNull(getInputValue("website"));

    if (fpStart) state.time_start = fpStart.selectedDates[0] || null;

    if (fpEnd) state.time_end = fpEnd.selectedDates[0] || null;
  }

  function getInputValue(name) {
    if (!form || !form.elements[name]) {
      return "";
    }

    return form.elements[name].value.trim();
  }

  function getNumberValue(name) {
    const value = getInputValue(name);

    if (value === "") {
      return null;
    }

    const number = Number(value);

    if (Number.isNaN(number)) {
      return null;
    }

    return number;
  }

  function emptyToNull(value) {
    if (value === undefined || value === null || value === "") {
      return null;
    }

    return value;
  }

  async function showMapPreview() {
    readFormIntoState();

    if (!state.latitude || !state.longitude) {
      await geocodeTypedAddress();
    }

    if (!state.latitude || !state.longitude) {
      if (mapElement) {
        mapElement.style.display = "none";
      }

      if (mapMessage) {
        mapMessage.style.display = "block";
        i18n.bind(mapMessage, "addParty.form.addressNotOnMap");
      }

      return;
    }

    if (mapElement) {
      mapElement.style.display = "block";
    }

    if (mapMessage) {
      mapMessage.style.display = "none";
    }

    setTimeout(() => {
      initMapIfNeeded();
      updateMapMarker();
    }, 100);
  }

  async function geocodeTypedAddress() {
    if (!state.location_address || state.location_address.length < 3) {
      return;
    }

    try {
      const url =
        "https://nominatim.openstreetmap.org/search?" +
        new URLSearchParams({
          q: state.location_address,
          format: "json",
          addressdetails: "1",
          limit: "1",
          countrycodes: "at",
        });

      const response = await fetch(url, {
        headers: {
          "Accept-Language": "en",
        },
      });

      if (!response.ok) {
        throw new Error("Geocoding failed.");
      }

      const results = await response.json();

      if (results && results.length > 0) {
        state.location_address = results[0].display_name || state.location_address;
        state.latitude = Number(results[0].lat);
        state.longitude = Number(results[0].lon);

        if (addressInput) {
          addressInput.value = state.location_address;
        }
      }
    } catch (error) {
      console.error("Error during geocoding:", error);
    }
  }

  function initMapIfNeeded() {
    if (addPartyMap || !mapElement) {
      return;
    }

    if (typeof L === "undefined") {
      console.error("Leaflet was not loaded.");
      return;
    }

    addPartyMap = L.map("addPartyMap").setView(
      [state.latitude, state.longitude],
      15
    );

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(addPartyMap);
  }

  function updateMapMarker() {
    if (!state.latitude || !state.longitude) {
      return;
    }

    if (!addPartyMap) {
      return;
    }

    const latLng = [state.latitude, state.longitude];

    addPartyMap.setView(latLng, 15);

    if (addPartyMarker) {
      addPartyMarker.setLatLng(latLng);
    } else {
      addPartyMarker = L.marker(latLng).addTo(addPartyMap);
    }

    addPartyMarker.bindPopup(state.location_address || t("addParty.form.partyLocation")).openPopup();

    setTimeout(() => {
      addPartyMap.invalidateSize();
    }, 150);
  }

  function selectedInviteesToSend() {
    if (visibility !== "private") return [];

    // Existing invitations stay on the party. Only new or explicitly renewed ones need validation.
    return selectedUsers.map(String).filter((id) => {
      const existing = invitedUsersById.get(id);
      return !existing || !isActiveInvitationStatus(existing.status);
    });
  }

  async function saveParty() {
  for (const step of [1, 3, 4]) {
    if (!validateStep(step)) {
      currentStep = step;
      showStep(step);
      return;
    }
  }
  readFormIntoState();

  if (!state.latitude || !state.longitude) {
    await geocodeTypedAddress();
  }

  const currentUserId = getCurrentUserIdSafe();

  if (!currentUserId) {
    showFeedback("addParty.form.loggedOut", "error");
    return;
  }

  const payload = {
    title: state.title,
    description: state.description,
    contentLanguage: getInputValue("contentLanguage") || "und",
    time_start: toBackendDate(state.time_start),
    time_end: toBackendDate(state.time_end),

    location_address: state.location_address,
    latitude: state.latitude,
    longitude: state.longitude,

    visibility: state.visibility,
    selectedUsers: selectedInviteesToSend(),

    entry_costs: state.entry_costs,
    fee: state.entry_costs,
    feeCurrency: state.fee_currency,

    theme: state.theme,
    min_age: state.min_age,
    max_age: state.max_age,
    website: state.website,

  };

  console.log("PAYLOAD:", payload);

  try {
    setSavingState(true);

    const url = isEditMode
  ? `/api/parties/${encodeURIComponent(editPartyId)}`
  : "/api/parties";

    const method = isEditMode ? "PUT" : "POST";

    console.log("SAVE URL:", url);
    console.log("SAVE METHOD:", method);

    const cover = (await preparedCover) ?? (cropChanged ? existingCover : null);
    const request = { method };
    if (cover) {
      request.body = new FormData();
      request.body.append("party", new Blob([JSON.stringify(payload)], { type: "application/json" }));
      request.body.append("cover", cover);
      // Always send an explicit crop so saving without AI skips server inference.
      const framing = cover === currentPhoto && crop ? crop : neutral;
      request.body.append("crop", new Blob([JSON.stringify(framing)], { type: "application/json" }));
    } else {
      request.headers = { "Content-Type": "application/json" };
      request.body = JSON.stringify(payload);
    }
    const response = await window.authService.apiCall(url, request);

    const responseText = await response.text();

    console.log("SAVE STATUS:", response.status);
    console.log("SAVE RESPONSE TEXT:", responseText);

    if (!response.ok) {
      console.error("Backend error:", responseText);
      let message;
      try {
        const problem = JSON.parse(responseText);
        if (problem && typeof problem === "object") {
          message = problem.fields?.length ? i18n.fieldErrorText(problem.fields[0].code) : i18n.errorText(problem);
        }
      } catch {}
      if (cover && response.status === 413) message = t("addParty.form.coverTooLarge");
      if (message) {
        if (cover) {
          currentStep = 1;
          showStep(currentStep, false);
        }
        showFeedbackText(message, "error");
        setSavingState(false);
        return;
      }
      throw new Error(`Saving failed. Status: ${response.status}`);
    }

    let savedParty = null;

    if (responseText && responseText.trim() !== "") {
      try {
        savedParty = JSON.parse(responseText);
      } catch (error) {
        console.warn("Response was not JSON:", responseText);
      }
    }

    console.log("Saved party:", savedParty);

    if (!isEditMode) window.partyOnboarding?.complete("publish");

    // A successful create consumes the draft even if later bring-along requests fail.
    if (!isEditMode && draftStore && activeDraftId) {
      try { draftStore.remove(activeDraftId); } catch (error) { console.warn("Draft cleanup failed", error); }
    }
    const partyId = isEditMode ? editPartyId : partyIdFromLocation(response.headers.get("Location"));
    const bringAlong = window.BringAlongStep;

    if (bringAlong?.hasChanges()) {
      if (!partyId) {
        showFeedback("addParty.form.bringAlongNotSaved", "error");
        window.setTimeout(() => {
          window.location.href = "../listPartys/listPartys.html";
        }, 2500);
        return;
      }

      const failed = await bringAlong.apply(partyId);

      if (failed.length > 0) {
        // Send the host to the party page, where the list can be completed.
        showFeedback("addParty.form.itemsNotSaved", "error", { items: format.list(failed), count: failed.length });
        window.setTimeout(() => {
          window.location.href = `../advancedPartyInfos/advancedPartyInfos.html?id=${encodeURIComponent(partyId)}`;
        }, 3000);
        return;
      }
    }

    showFeedback(isEditMode ? "addParty.form.partySaved" : "addParty.form.created", "success");

    window.setTimeout(() => {
      window.location.href = "../listPartys/listPartys.html";
    }, 900);
  } catch (error) {
    console.error("Error while saving:", error);
    showFeedback("addParty.form.saveFailed", "error");
    setSavingState(false);
  }
}

  /** Shows a translated message (bound, so it follows a language switch). */
  function showFeedback(key, type = "success", options) {
    if (!partyFeedback) {
      return;
    }

    partyFeedback.hidden = false;
    i18n.bind(partyFeedback, key, options);
    partyFeedback.className = `party-feedback ${type}`;
  }

  /** Shows an already translated message, e.g. from an API error code. */
  function showFeedbackText(text, type = "success") {
    if (!partyFeedback) {
      return;
    }

    partyFeedback.hidden = false;
    partyFeedback.removeAttribute("data-i18n");
    partyFeedback.textContent = text;
    partyFeedback.className = `party-feedback ${type}`;
  }

  function clearFeedback() {
    if (!partyFeedback) {
      return;
    }

    partyFeedback.hidden = true;
    partyFeedback.removeAttribute("data-i18n");
    partyFeedback.textContent = "";
    partyFeedback.className = "party-feedback";
  }

  function setSavingState(isSaving) {
    if (!continueBtn) {
      return;
    }

    continueBtn.disabled = isSaving;
    document.getElementById("saveDraft").disabled = isSaving;
    i18n.bind(continueBtn, isSaving
      ? "addParty.form.saving"
      : currentStep === LAST_STEP
        ? isEditMode ? "addParty.form.saveChanges" : "addParty.form.createParty"
        : "addParty.form.continue");
  }

  function toBackendDate(date) {
    if (!date) {
      return null;
    }

    if (typeof date === "string") {
      return date;
    }

    /**
     * Sends local time without a UTC offset.
     * Example: 04/09/2026 21:00 becomes 2026-04-09T21:00:00
     */
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    const seconds = pad(date.getSeconds());

    return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
  }

  function partyIdFromLocation(location) {
    const match = /\/api\/parties\/(\d+)\/?$/.exec(location || "");
    return match ? match[1] : null;
  }

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function formatDateForInput(date) {
    return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  async function safeJson(response) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  function getCurrentUserIdSafe() {
    try {
      if (typeof window.getCurrentUserId === "function") {
        const id = window.getCurrentUserId();

        if (id) {
          return id;
        }
      }

      return window.authService?.getCurrentUserId?.() ?? sessionStorage.getItem("loggedInUserId") ?? null;
    } catch (error) {
      console.warn("Current User ID could not be read:", error);
      return null;
    }
  }
});
