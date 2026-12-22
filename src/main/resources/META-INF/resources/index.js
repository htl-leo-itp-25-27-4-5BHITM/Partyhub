document.addEventListener("DOMContentLoaded", async () => {
  const mapEl = document.getElementById("map");
  if (!mapEl) return;
  const i18n = window.partyhubI18n;
  const t = i18n.t;
  const format = window.partyhubFormat;
  await i18n.ready();

  // Map initialisieren
  const map = L.map("map", {
    preferCanvas: true,
    zoomControl: false,
    attributionControl: false,
    inertia: true,
    updateWhenZooming: false,
    updateWhenIdle: true,
  }).setView([48.3069, 14.2858], 13);

  const tiles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    keepBuffer: 2,
    updateWhenIdle: true,
    updateWhenZooming: false,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  }).addTo(map);

  const partyLayer = L.layerGroup().addTo(map);

  // Current user's location layer (different color)
  const currentUserLayer = L.layerGroup().addTo(map);

  const selection = document.getElementById("mapSelection");
  const selectionContent = document.getElementById("mapSelectionContent");
  const status = document.getElementById("mapStatus");
  const fitButton = document.getElementById("fitParties");
  let selectedMarker = null;
  // Party ids in the open preview, so a re-render (zoom, data refresh, language) can keep it.
  let selectedIds = null;
  let matchingBounds = [];
  let dateFilter = "all";
  let hasInitialView = false;
  let latestPosition = null;
  let userNavigated = false;
  map.on("dragstart zoomstart", event => {
    if (event.originalEvent || event.type === "dragstart") userNavigated = true;
  });
  /** Shows a translated status (bound, so it follows language switches); no key hides it. */
  const setStatus = (key, options) => {
    if (key) i18n.bind(status, key, options);
    else { status.removeAttribute("data-i18n"); status.textContent = ""; }
    status.hidden = !key;
  };
  // Tile health, the party request and empty results are tracked separately, so one
  // message never hides or outlives another. A failed party load outranks the others.
  let tileFailures = 0;
  let tilesBroken = false;
  let partiesFailed = false;
  let noMatches = false;
  const updateStatus = () => setStatus(
    partiesFailed ? "home.map.loadFailed"
      : tilesBroken ? "home.map.tilesFailed"
      : noMatches ? "home.map.noMatches" : null);
  tiles.on("tileerror", () => {
    if (++tileFailures >= 3 && !tilesBroken) { tilesBroken = true; updateStatus(); }
  });
  tiles.on("tileload", () => {
    tileFailures = 0;
    if (tilesBroken) { tilesBroken = false; updateStatus(); }
  });
  function closeSelection(restoreFocus = false) {
    selection.hidden = true;
    selectionContent.textContent = "";
    selectedMarker?.getElement()?.classList.remove("is-selected");
    selectedMarker?.getElement()?.setAttribute("aria-expanded", "false");
    if (restoreFocus) selectedMarker?.getElement()?.focus();
    selectedMarker = null;
    selectedIds = null;
  }
  document.getElementById("closeMapSelection").addEventListener("click", () => closeSelection(true));
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !selection.hidden) closeSelection(true); });
  fitButton.addEventListener("click", () => {
    if (matchingBounds.length) map.fitBounds(matchingBounds, {padding:[55,55], maxZoom:15});
  });
  document.querySelectorAll("[data-date]").forEach(button => button.addEventListener("click", () => {
    dateFilter = button.dataset.date;
    document.querySelectorAll("[data-date]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    renderPartiesOnMap();
  }));
  // Leaflet's own zoom labels are English; the control is created with translated ones.
  const zoomTitles = () => ({ zoomInTitle: t("home.map.zoomIn"), zoomOutTitle: t("home.map.zoomOut") });
  let zoomControl = L.control.zoom({ position: "topright", ...zoomTitles() }).addTo(map);
  i18n.onChange(() => {
    zoomControl.remove();
    zoomControl = L.control.zoom({ position: "topright", ...zoomTitles() }).addTo(map);
  });
  const Locate = L.Control.extend({
    options:{position:"topright"},
    onAdd() {
      const box = L.DomUtil.create("div", "leaflet-bar leaflet-control");
      const button = L.DomUtil.create("button", "map-locate", box);
      button.type = "button";
      button.disabled = true;
      i18n.bindAttr(button, "title", "home.map.locate");
      i18n.bindAttr(button, "aria-label", "home.map.locate");
      button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/></svg>';
      button.addEventListener("click", () => { if (latestPosition) map.setView(latestPosition,15); });
      L.DomEvent.disableClickPropagation(box);
      box.append(button);
      return box;
    }
  });
  new Locate().addTo(map);

  // ---------------------------
  // Helpers
  // ---------------------------
  function toNumber(v) {
    if (v === null || v === undefined) return null;
    const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
    return Number.isFinite(n) ? n : null;
  }

  /** First non-null value among `keys`, each also tried capitalized (e.g. "Latitude"). */
  function pick(obj, keys) {
    if (!obj || typeof obj !== "object") return null;
    for (const k of keys.flatMap(key => [key, key[0].toUpperCase() + key.slice(1)])) {
      if (obj[k] !== undefined && obj[k] !== null) return obj[k];
    }
    return null;
  }

  function extractLatLng(party) {
    if (!party || typeof party !== "object") return null;

    // Direkt am Party-Objekt
    const latDirect = toNumber(
      pick(party, ["lat", "latitude", "y"]),
    );
    const lngDirect = toNumber(
      pick(party, ["lng", "lon", "longitude", "x"]),
    );
    if (latDirect !== null && lngDirect !== null)
      return { lat: latDirect, lng: lngDirect };

    // In party.location
    if (party.location && typeof party.location === "object") {
      const loc = party.location;
      const latLoc = toNumber(pick(loc, ["lat", "latitude", "y"]));
      const lngLoc = toNumber(
        pick(loc, ["lng", "lon", "longitude", "x"]),
      );
      if (latLoc !== null && lngLoc !== null)
        return { lat: latLoc, lng: lngLoc };

      // GeoJSON
      if (Array.isArray(loc.coordinates) && loc.coordinates.length >= 2) {
        const a = toNumber(loc.coordinates[0]); // lng
        const b = toNumber(loc.coordinates[1]); // lat
        if (a !== null && b !== null) return { lat: b, lng: a };
      }
    }

    return null;
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function partyTitle(p) {
    return p.title ?? p.name ?? t("home.map.untitledParty", { id: p.id ?? "?" });
  }

  function showSelection(parties, { focus = true } = {}) {
    selectionContent.innerHTML = parties.map(partyPopupHtml).join("");
    selectionContent.querySelectorAll(".map-event__cover").forEach((image, index) => {
      window.loadPartyCover(image, parties[index]);
    });
    selectedIds = parties.map(party => party.id);
    selection.hidden = false;
    if (focus) document.getElementById("closeMapSelection").focus({ preventScroll: true });
  }

  function markSelected(marker) {
    const element = marker.getElement();
    element?.classList.add("is-selected");
    element?.setAttribute("aria-expanded", "true");
    marker.setZIndexOffset(1000);
  }

  function partyPopupHtml(p) {
    const title = escapeHtml(partyTitle(p));
    const description = escapeHtml(p.description ?? "");
    const location = escapeHtml(p.location?.address ?? p.location?.name ?? p.location_address ?? "");
    const start = parsePartyStart(p);
    const date = start ? escapeHtml(format.date(start, {
      weekday: "short", day: "numeric", month: "short", year: "numeric"
    })) : "";
    const time = start ? escapeHtml(format.time(start)) : "";
    const fee = p.fee == null ? null : toNumber(p.fee);
    const price = fee === null ? "" : escapeHtml(fee === 0 ? t("home.map.freeEntry") : format.currency(fee, p.feeCurrency));
    const detailsUrl = `/advancedPartyInfos/advancedPartyInfos.html?id=${encodeURIComponent(String(p.id ?? ""))}`;

    return `
      <article class="map-event">
        <h3 class="map-event__title">${title}</h3>
        <img class="map-event__cover" alt="" hidden>
        <div class="map-event__meta">
          ${date ? `<div class="map-event__row">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 11h16"/></svg>
            <span>${date}<span class="map-event__time">${time}</span></span>
          </div>` : ""}
          ${location ? `<div class="map-event__row">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
            <span>${location}</span>
          </div>` : ""}
        </div>
        ${window.partySocial?.html(p) || ""}
        <footer class="map-event__footer">
          ${price ? `<span class="map-event__price">${price}</span>` : ""}
          ${p.id != null ? `<a class="map-event__link" href="${detailsUrl}">${escapeHtml(t("home.map.viewParty"))} <span aria-hidden="true">↗</span></a>` : ""}
        </footer>
      </article>
    `;
  }

  // ---------------------------
  // Filter: next 14 days only (robust + logs)
  // ---------------------------

  // parsePartyStart: handle ISO, numeric timestamp, and backend format "dd.MM.yyyy HH:mm"
  function parsePartyStart(p) {
    const raw = p?.time_start ?? p?.startDate ?? p?.date ?? null;
    if (!raw) return null;

    // 1) Try native parsing (ISO)
    let d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return d;

    // 2) If it's a numeric timestamp string
    if (/^\d+$/.test(String(raw))) {
      d = new Date(Number(raw));
      if (!Number.isNaN(d.getTime())) return d;
    }

    // 3) Try backend format "dd.MM.yyyy HH:mm" or "dd.MM.yyyy"
    const m = String(raw).match(
      /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ T](\d{1,2}):(\d{2}))?\s*$/,
    );
    if (m) {
      const day = Number(m[1]),
        month = Number(m[2]),
        year = Number(m[3]);
      const hour = m[4] ? Number(m[4]) : 0;
      const minute = m[5] ? Number(m[5]) : 0;
      d = new Date(year, month - 1, day, hour, minute);
      if (!Number.isNaN(d.getTime())) return d;
    }

    // 4) Could not parse
    return null;
  }

  // normalize to start of day (local) to avoid time-of-day excluding same-day events
  function startOfDayLocal(d) {
    const nd = new Date(d);
    nd.setHours(0, 0, 0, 0);
    return nd;
  }

  function isInNext14Days(p) {
    const start = parsePartyStart(p);
    if (!start) return false;

    const now = new Date();
    const today = startOfDayLocal(now);
    const in14 = new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000); // midnight +14d

    const startDay = startOfDayLocal(start);

    // Debug: show raw values if something excluded unexpectedly
    const ok = startDay >= today && startDay <= in14;
    if (!ok) {
      console.debug("isInNext14Days: excluded party", {
        id: p.id ?? p.partyId,
        title: p.title ?? p.name,
        raw_time_start: p?.time_start,
        parsed_iso: start ? start.toISOString() : null,
        startDay: startDay ? startDay.toISOString() : null,
        today: today.toISOString(),
        in14: in14.toISOString(),
      });
    }
    return ok;
  }

  // ---------------------------
  // Load and display parties
  // ---------------------------
  const partySearch = document.getElementById("homePartySearch");
  const searchStatus = document.getElementById("homeSearchStatus");
  let upcomingParties = [];
  let loadVersion = 0;
  const languageFilter = window.partyLanguages.setupFilter(loadAllPartiesToMap);

  partySearch?.addEventListener("input", renderPartiesOnMap);

  async function loadAllPartiesToMap() {
    const version = ++loadVersion;
    let parties;
    try {
      const response = await (window.authService?.apiCall || fetch)(languageFilter.url(), {
        authRequired: false, cache: "no-store"
      });
      if (!response.ok) throw new Error("Cannot load parties");
      parties = await response.json();
      if (!Array.isArray(parties)) throw new Error("Invalid party list");
      if (version !== loadVersion) return;
    } catch (error) {
      if (version !== loadVersion) return;
      upcomingParties = [];
      partiesFailed = true;
      renderPartiesOnMap();
      window.partyOnboarding?.setParties(null);
      return;
    }
    partiesFailed = false;

    const filtered = parties.filter(isInNext14Days);
    console.debug(
      `loadAllPartiesToMap: ${parties.length} total, ${filtered.length} in next 14 days`,
    );

    upcomingParties = filtered;
    window.partyOnboarding?.setParties(filtered, parsePartyStart);
    renderPartiesOnMap({ refreshSelection: true });
  }

  /** refreshSelection rebuilds the open preview from the current data, for new data or a new language. */
  function renderPartiesOnMap({ refreshSelection = false } = {}) {
    const query = (partySearch?.value || "").trim().toLocaleLowerCase();
    const today = startOfDayLocal(new Date());
    const saturday = new Date(today);
    const weekday = today.getDay();
    saturday.setDate(today.getDate() + (weekday === 0 ? -1 : (6 - weekday)));
    const monday = new Date(saturday);
    monday.setDate(saturday.getDate() + 2);
    const matches = upcomingParties.filter(party => {
      const day = startOfDayLocal(parsePartyStart(party));
      const dateMatches = dateFilter === "all" || (dateFilter === "today" ? day.getTime() === today.getTime() : day >= saturday && day < monday);
      return dateMatches && (!query || [party.title, party.description, party.theme, party.location?.address, party.location_address]
        .filter(Boolean).join(" ").toLocaleLowerCase().includes(query));
    });
    // Keep the preview while every party in it still matches; regrouping alone must not close it.
    const keptParties = selectedIds?.map(id => matches.find(party => party.id === id));
    const keepSelection = Boolean(keptParties?.length && keptParties.every(Boolean));
    const markerHadFocus = Boolean(selectedMarker) && document.activeElement === selectedMarker.getElement();
    if (keepSelection) selectedMarker = null;
    else closeSelection();
    partyLayer.clearLayers();
    const bounds = [];
    const markerFor = new Map();

    const groups = new Map();
    for (const party of matches) {
      const ll = extractLatLng(party);
      if (!ll || Math.abs(ll.lat) > 90 || Math.abs(ll.lng) > 180) continue;
      const point = map.project([ll.lat,ll.lng],map.getZoom());
      // Compare actual screen positions so pins across a grid boundary also cluster.
      const nearby = [...groups.entries()].find(([, group]) => {
        const first = extractLatLng(group[0]);
        const anchor = map.project([first.lat,first.lng],map.getZoom());
        return Math.abs(anchor.x-point.x) < 94 && Math.abs(anchor.y-point.y) < 78;
      });
      const key = nearby ? nearby[0] : groups.size;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(party);
    }
    for (const group of groups.values()) {
      if (group.length > 1) {
        const points = group.map(party => { const ll = extractLatLng(party); return [ll.lat,ll.lng]; });
        bounds.push(...points);
        const center = L.latLngBounds(points).getCenter();
        const friendParties = group.filter(party => (window.partySocial?.summary(party).count || 0) > 0).length;
        const clusterLabel = friendParties
          ? t("home.map.clusterWithFriends", { count: group.length, friends: friendParties })
          : t("home.map.cluster", { count: group.length });
        const cluster = L.marker(center, {icon:L.divIcon({className:"event-cluster",html:`<span>${escapeHtml(format.number(group.length))}</span>${friendParties ? `<span class="cluster-friends" aria-hidden="true">${escapeHtml(t("home.map.withFriends", { count: friendParties }))}</span>` : ""}`,iconSize:[48,48],iconAnchor:[24,24]}),title:clusterLabel,keyboard:true}).addTo(partyLayer);
        cluster.getElement()?.setAttribute("aria-label", clusterLabel);
        for (const member of group) markerFor.set(member.id, { marker: cluster, single: false });
        cluster.on("click", () => {
          if (map.getZoom() < 18) map.fitBounds(points, {padding:[70,70],maxZoom:Math.min(18,map.getZoom()+2)});
          else {
            closeSelection();
            selectedMarker = cluster;
            showSelection(group);
          }
        });
        continue;
      }
      const party = group[0];
      const ll = extractLatLng(party);
      if (!ll) {
        console.debug(
          "loadAllPartiesToMap: no coords for party",
          party.id ?? party.title ?? party,
        );
        continue;
      }

      if (Math.abs(ll.lat) > 90 || Math.abs(ll.lng) > 180) continue;
      const start = parsePartyStart(party);
      const time = format.time(start);
      const day = format.date(start, {weekday:"short"});
      const friendCount = window.partySocial?.summary(party).count || 0;
      const markerLabel = friendCount
        ? t("home.map.markerWithFriends", { party: partyTitle(party), day, time, count: friendCount })
        : t("home.map.marker", { party: partyTitle(party), day, time });
      const marker = L.marker([ll.lat, ll.lng], {
        icon:L.divIcon({className:"event-pin",html:`<span class="event-pin__body"><span>${escapeHtml(day)}</span><strong>${escapeHtml(time)}</strong></span>${window.partySocial?.pinHtml(party) || ""}`,iconSize:[76,44],iconAnchor:[38,48]}),
        title:markerLabel, alt:partyTitle(party), keyboard:true
      }).addTo(partyLayer);
      const markerEl = marker.getElement();
      markerEl?.setAttribute("aria-label", markerLabel);
      markerEl?.setAttribute("aria-expanded", "false");
      marker.on("click", () => {
        closeSelection();
        selectedMarker = marker;
        markSelected(marker);
        showSelection([party]);
      });
      markerFor.set(party.id, { marker, single: true });
      bounds.push([ll.lat, ll.lng]);
    }

    if (keepSelection) {
      const owner = markerFor.get(keptParties[0].id);
      selectedMarker = owner?.marker ?? null;
      if (owner?.single && keptParties.length === 1) markSelected(owner.marker);
      if (refreshSelection) showSelection(keptParties, { focus: false });
      // A pin that had focus is rebuilt; move focus to the pin or cluster that now holds the party.
      if (markerHadFocus) selectedMarker?.getElement()?.focus({ preventScroll: true });
    }

    if (searchStatus) {
      searchStatus.textContent = query ? t("home.map.searchResults", { count: bounds.length }) : "";
    }

    matchingBounds = bounds;
    fitButton.disabled = bounds.length === 0;
    noMatches = bounds.length === 0;
    updateStatus();
    if (!hasInitialView && bounds.length) {
      hasInitialView = true;
      map.fitBounds(bounds, {padding:[55,55], maxZoom:14});
    }
  }

  map.on("zoomend", () => { if (hasInitialView) renderPartiesOnMap(); });
  // Pins, labels and the status follow a language switch.
  i18n.onChange(() => renderPartiesOnMap({ refreshSelection: true }));

  // ---------------------------
  // Show device location (client-side only, never sent to the server)
  // ---------------------------
  let centeredOnce = false;
  let geolocationWatchId = null;
  // Location starts before the party request, but only centers once that request has settled:
  // party results still choose the first view, and a view the user picked is never overridden.
  let partiesSettled = false;

  function centerOnLocationOnce() {
    if (centeredOnce || !partiesSettled || !latestPosition) return;
    if (!hasInitialView && !userNavigated) map.setView(latestPosition, 15);
    centeredOnce = true;
  }

  function showUserLocation(lat, lng, accuracy) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    currentUserLayer.clearLayers();
    latestPosition = [lat,lng];
    document.querySelector(".map-locate").disabled = false;
    L.marker([lat, lng], {
      icon:L.divIcon({className:"user-location",html:'<span></span>',iconSize:[22,22],iconAnchor:[11,11]}),
      title:t("home.map.yourLocation"), alt:t("home.map.yourLocation")
    }).addTo(currentUserLayer).bindPopup(t("home.map.yourLocation"));

    if (Number.isFinite(accuracy) && accuracy > 0) {
      L.circle([lat, lng], { radius: accuracy, color:"#1a1040", weight:1, fillColor:"#4f3b9a", fillOpacity:0.08 }).addTo(currentUserLayer);
    }

    centerOnLocationOnce();
  }

  function startGeolocation() {
    const geolocation = navigator.geolocation;
    if (
      geolocationWatchId !== null ||
      !geolocation ||
      typeof geolocation.watchPosition !== "function"
    ) return;

    try {
      geolocationWatchId = geolocation.watchPosition(
        (pos) => {
          showUserLocation(
            pos.coords.latitude,
            pos.coords.longitude,
            pos.coords.accuracy,
          );
        },
        (err) => {
          if (err.code === 1) {
            currentUserLayer.clearLayers();
            latestPosition = null;
            document.querySelector(".map-locate").disabled = true;
          }
          console.warn("Geolocation error:", err.message);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
      );
    } catch (err) {
      geolocationWatchId = null;
      console.warn("Geolocation unavailable:", err.message);
    }
  }

  function stopGeolocation() {
    if (geolocationWatchId === null) return;

    navigator.geolocation?.clearWatch?.(geolocationWatchId);
    geolocationWatchId = null;
  }

  window.addEventListener("pagehide", stopGeolocation);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) startGeolocation();
  });

  // ---------------------------
  // “Tile-Salat”/Layout Fix
  // ---------------------------
  const fixSize = () => map.invalidateSize(true);
  requestAnimationFrame(() => requestAnimationFrame(fixSize));
  setTimeout(fixSize, 200);
  setTimeout(fixSize, 600);
  window.addEventListener("resize", () => setTimeout(fixSize, 100));
  // The onboarding column can change the map width without resizing the window.
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false, debounceMoveend: true }));
    observer.observe(mapEl);
  }

  // ---------------------------
  // Automatisch jeden Tag updaten (Mitternacht)
  // ---------------------------
  function scheduleDailyRefresh() {
    const now = new Date();
    const nextMidnight = new Date(now);
    nextMidnight.setHours(24, 0, 5, 0); // 00:00:05 (kleiner Puffer)

    const ms = nextMidnight.getTime() - now.getTime();

    setTimeout(async () => {
      await loadAllPartiesToMap();
      // then every 24h
      setInterval(loadAllPartiesToMap, 24 * 60 * 60 * 1000);
    }, ms);
  }

  // Start
  startGeolocation();
  await loadAllPartiesToMap();
  partiesSettled = true;
  centerOnLocationOnce();
  scheduleDailyRefresh();
});
