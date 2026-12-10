// Admin area: platform statistics, rankings, read-only search and the report queue. All data is inserted as text only.
(function () {
  const PAGE_SIZE = 20;
  const RANKING_LIMIT = 10;
  const RANGE_LABELS = { "7d": "last 7 days", "30d": "last 30 days", "3m": "last 3 months", "6m": "last 6 months" };

  let currentRange = "30d";
  let requestToken = 0;
  const search = {
    users: { query: "", page: 0, selected: null },
    parties: { query: "", page: 0, selected: null },
  };

  const reports = { page: 0, selected: null };
  const audit = { page: 0 };
  const DURATIONS = [
    ["DAYS_7", "7 days"], ["MONTH_1", "1 month"], ["MONTHS_6", "6 months"], ["YEAR_1", "1 year"], ["PERMANENT", "Permanent"],
  ];
  const ACTION_LABELS = {
    SUSPEND_USER: "Suspended user", CHANGE_SUSPENSION: "Changed suspension", LIFT_SUSPENSION: "Lifted suspension",
    CANCEL_PARTY: "Canceled party", DELETE_MEDIA: "Removed photo", START_REPORT_REVIEW: "Started report review",
    RESOLVE_REPORTS: "Resolved reports",
  };
  const TARGET_LABELS = { USER: "User", PARTY: "Party", MEDIA: "Photo" };

  const $ = (id) => document.getElementById(id);

  document.addEventListener("DOMContentLoaded", async () => {
    if (!(await window.requireAdmin())) return;

    $("logoutButton").addEventListener("click", () => window.authService.logout());
    document.querySelectorAll(".admin-tabs [role=tab]").forEach((tab) => {
      tab.addEventListener("click", () => selectTab(tab));
      tab.addEventListener("keydown", (event) => moveFocus(event, ".admin-tabs [role=tab]", selectTab));
    });
    document.querySelectorAll(".admin-range button").forEach((button) => {
      button.addEventListener("click", () => selectRange(button));
      button.addEventListener("keydown", (event) => moveFocus(event, ".admin-range button", selectRange));
    });
    $("userSearch").addEventListener("submit", (event) => {
      event.preventDefault();
      runSearch("users", $("userQuery").value, 0);
    });
    $("partySearch").addEventListener("submit", (event) => {
      event.preventDefault();
      runSearch("parties", $("partyQuery").value, 0);
    });
    $("reportFilters").addEventListener("submit", (event) => {
      event.preventDefault();
      loadReports(0);
    });
    $("auditFilters").addEventListener("submit", (event) => {
      event.preventDefault();
      loadAudit(0);
    });

    loadOverview();
  });

  // ---------- navigation ----------

  function selectTab(tab) {
    document.querySelectorAll(".admin-tabs [role=tab]").forEach((other) => {
      const selected = other === tab;
      other.setAttribute("aria-selected", String(selected));
      other.tabIndex = selected ? 0 : -1;
      $(other.getAttribute("aria-controls")).hidden = !selected;
    });
    tab.focus();
    setStatus("");
    if (tab.id === "tab-users" && !$("userResults").childElementCount) runSearch("users", "", 0);
    if (tab.id === "tab-parties" && !$("partyResults").childElementCount) runSearch("parties", "", 0);
    if (tab.id === "tab-reports") loadReports(reports.page);
    if (tab.id === "tab-audit") loadAudit(audit.page);
  }

  function selectRange(button) {
    document.querySelectorAll(".admin-range button").forEach((other) => {
      other.setAttribute("aria-checked", String(other === button));
    });
    button.focus();
    currentRange = button.dataset.range;
    loadOverview();
  }

  function moveFocus(event, selector, activate) {
    const items = [...document.querySelectorAll(selector)];
    const index = items.indexOf(event.currentTarget);
    let next = null;
    if (event.key === "ArrowRight") next = items[(index + 1) % items.length];
    if (event.key === "ArrowLeft") next = items[(index - 1 + items.length) % items.length];
    if (next) {
      event.preventDefault();
      activate(next);
    }
  }

  // ---------- data ----------

  async function getJson(url) {
    const response = await window.authService.apiCall(url, { authRequired: true });
    if (response.status === 403) throw new Error("This account is not allowed to use the admin area.");
    if (!response.ok) throw new Error(`Request failed (${response.status}).`);
    return response.json();
  }

  async function loadOverview() {
    const token = ++requestToken;
    setStatus(`Loading ${RANGE_LABELS[currentRange]}…`);
    try {
      const range = encodeURIComponent(currentRange);
      const [overview, hosts, parties, followed] = await Promise.all([
        getJson(`/api/admin/stats/overview?range=${range}`),
        getJson(`/api/admin/rankings/hosts?range=${range}&limit=${RANKING_LIMIT}`),
        getJson(`/api/admin/rankings/parties?range=${range}&limit=${RANKING_LIMIT}`),
        getJson(`/api/admin/rankings/followed?limit=${RANKING_LIMIT}`),
      ]);
      if (token !== requestToken) return;
      renderTiles(overview);
      renderSeries(overview);
      renderRanking($("rankHosts"), hosts.entries, (e) => userLine(e.user), (e) => `${e.parties} ${plural(e.parties, "party", "parties")}`);
      renderRanking($("rankParties"), parties.entries, partyLine, (e) => `${e.guests} ${plural(e.guests, "guest", "guests")}`);
      renderRanking($("rankFollowed"), followed.entries, (e) => userLine(e.user), (e) => `${e.followers} ${plural(e.followers, "follower", "followers")}`);
      setStatus("");
    } catch (error) {
      if (token === requestToken) setStatus(error.message);
    }
  }

  async function runSearch(kind, query, page) {
    const state = search[kind];
    state.query = query.trim();
    state.page = page;
    const base = kind === "users" ? "/api/admin/users" : "/api/admin/parties";
    setStatus("Searching…");
    try {
      const result = await getJson(`${base}?q=${encodeURIComponent(state.query)}&page=${page}&size=${PAGE_SIZE}`);
      renderResults(kind, result);
      setStatus(result.total === 0 ? "Nothing found." : "");
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function showDetail(kind, id) {
    search[kind].selected = id;
    const list = kind === "users" ? $("userResults") : $("partyResults");
    list.querySelectorAll("button").forEach((b) => b.setAttribute("aria-current", String(Number(b.dataset.id) === id)));
    const target = kind === "users" ? $("userDetail") : $("partyDetail");
    try {
      const detail = await getJson(`/api/admin/${kind}/${id}`);
      if (search[kind].selected !== id) return;
      target.replaceChildren(...(kind === "users" ? userDetail(detail) : partyDetail(detail)));
      const tools = el("section", "admin-moderation");
      target.append(tools);
      if (kind === "users") await userModeration(tools, detail);
      else await partyModeration(tools, detail);
    } catch (error) {
      target.replaceChildren(el("p", "admin-card-note", error.message));
    }
  }

  // ---------- reports ----------

  async function postJson(url, body) {
    const response = await window.authService.apiCall(url, {
      method: "POST",
      authRequired: true,
      headers: { "Content-Type": "application/json" },
      body: body == null ? undefined : JSON.stringify(body),
    });
    if (response.status === 409) throw new Error("These reports were already resolved. The list has been refreshed.");
    if (!response.ok) throw new Error(`Request failed (${response.status}).`);
    return response.json();
  }

  async function loadReports(page) {
    reports.page = page;
    const params = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
    if ($("reportType").value) params.set("targetType", $("reportType").value);
    if ($("reportStatus").value) params.set("status", $("reportStatus").value);
    setStatus("Loading reports…");
    try {
      const result = await getJson(`/api/admin/reports?${params}`);
      renderReportResults(result);
      setStatus(result.total === 0 ? "No open reports." : "");
    } catch (error) {
      setStatus(error.message);
    }
  }

  function reportKey(type, id) {
    return `${type}:${id}`;
  }

  function renderReportResults(result) {
    $("reportResults").replaceChildren(...result.items.map((item) => {
      const li = el("li");
      const button = el("button");
      button.type = "button";
      button.dataset.key = reportKey(item.targetType, item.targetId);
      button.setAttribute("aria-current", String(reports.selected === button.dataset.key));
      const reasons = Object.entries(item.categories).map(([category, count]) => `${categoryLabel(category)} ×${count}`).join(", ");
      const head = el("span", null, `${TARGET_LABELS[item.targetType]}: ${describeTarget(item)}`);
      const meta = el("span", "admin-meta",
        `${item.reports} ${plural(item.reports, "report", "reports")} · ${reasons}${item.inReview ? " · in review" : ""}`
        + `${item.targetExists ? "" : " · no longer exists"}`);
      button.append(head, document.createElement("br"), meta);
      button.addEventListener("click", () => showReportDetail(item.targetType, item.targetId));
      li.append(button);
      return li;
    }));
    renderPagerFor($("reportPager"), result, (page) => loadReports(page));
  }

  function describeTarget(item) {
    const label = decode(item.label);
    if (item.targetType === "USER") return `@${label}${item.context ? ` (${decode(item.context)})` : ""}`;
    if (item.targetType === "PARTY") return `${label}${item.context ? ` · host @${decode(item.context)}` : ""}`;
    return `photo in ${label}${item.context ? ` · by @${decode(item.context)}` : ""}`;
  }

  function categoryLabel(category) {
    return String(category).toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  }

  async function showReportDetail(type, id) {
    const key = reportKey(type, id);
    reports.selected = key;
    $("reportResults").querySelectorAll("button").forEach((b) => b.setAttribute("aria-current", String(b.dataset.key === key)));
    try {
      const detail = await getJson(`/api/admin/reports/${encodeURIComponent(type)}/${encodeURIComponent(id)}`);
      if (reports.selected !== key) return;
      $("reportDetail").replaceChildren(...reportDetail(detail));
    } catch (error) {
      $("reportDetail").replaceChildren(el("p", "admin-card-note", error.message));
    }
  }

  function reportDetail(d) {
    const nodes = [
      el("h2", "admin-card-title", `${TARGET_LABELS[d.targetType]}: ${describeTarget(d)}`),
    ];
    if (!d.targetExists) nodes.push(el("span", "admin-chip admin-chip-warning", "No longer exists"));
    nodes.push(el("p", "admin-meta", `${d.pending} pending · ${d.reports.length} in total`));

    const open = viewLink(d);
    if (open) nodes.push(open);
    if (d.targetType === "MEDIA" && d.targetExists) nodes.push(photoCard(d.targetId, () => showReportDetail(d.targetType, d.targetId)));

    if (d.pending > 0) {
      const noteLabel = el("label", null, "Internal note (never shown to users)");
      noteLabel.htmlFor = "resolutionNote";
      const note = el("textarea", "admin-note-input");
      note.id = "resolutionNote";
      note.rows = 3;
      note.maxLength = 1000;
      const actions = el("div", "admin-report-actions");
      const review = el("button", "admin-button", "Start review");
      const dismiss = el("button", "admin-button", "No violation");
      const action = el("button", "admin-button admin-button-primary", "Action taken");
      [review, dismiss, action].forEach((b) => { b.type = "button"; });
      review.disabled = d.reports.every((r) => r.status !== "OPEN");
      review.addEventListener("click", () => act(d, () =>
        postJson(`/api/admin/reports/${d.targetType}/${d.targetId}/review`)));
      dismiss.addEventListener("click", () => resolve(d, "DISMISSED", note.value));
      action.addEventListener("click", () => resolve(d, "ACTION_TAKEN", note.value));
      actions.append(review, dismiss, action);
      nodes.push(noteLabel, note, actions);
    }

    const list = el("div");
    d.reports.forEach((r) => {
      const item = el("div", "admin-report-item");
      item.append(
        el("strong", null, r.categoryLabel),
        el("span", "admin-meta", ` · @${decode(r.reporterHandle)} · ${formatDateTime(r.createdAt)} · ${statusLabel(r.status)}`));
      if (r.text) item.append(el("p", "admin-report-text", decode(r.text)));
      if (r.reviewStartedBy && r.status === "IN_REVIEW") item.append(el("p", "admin-meta", `In review by ${decode(r.reviewStartedBy)}`));
      if (r.resolvedAt) {
        item.append(el("p", "admin-meta", `${statusLabel(r.status)} by ${decode(r.resolvedBy)} on ${formatDateTime(r.resolvedAt)}`));
        if (r.resolutionNote) item.append(el("p", "admin-report-text", `Note: ${decode(r.resolutionNote)}`));
      }
      list.append(item);
    });
    nodes.push(el("h3", null, "Reports"), list);
    return nodes;
  }

  /** Link to the reported content in the admin views, where it still exists. */
  function viewLink(d) {
    if (!d.targetExists || d.targetType === "MEDIA") return null;
    const button = el("button", "admin-button", d.targetType === "USER" ? "Open user details" : "Open party details");
    button.type = "button";
    button.addEventListener("click", () => {
      const kind = d.targetType === "USER" ? "users" : "parties";
      selectTab($(d.targetType === "USER" ? "tab-users" : "tab-parties"));
      showDetail(kind, d.targetId);
    });
    return button;
  }

  function statusLabel(status) {
    return { OPEN: "Open", IN_REVIEW: "In review", DISMISSED: "No violation", ACTION_TAKEN: "Action taken" }[status] || status;
  }

  async function resolve(d, outcome, note) {
    const what = outcome === "ACTION_TAKEN" ? "action was taken" : "no violation was found";
    if (!window.confirm(`Resolve ${d.pending} ${plural(d.pending, "report", "reports")}?\n\n`
        + `Each reporter will be told that ${what}. The internal note is not shared.`)) return;
    const body = { outcome };
    if (note && note.trim()) body.note = note.trim();
    await act(d, () => postJson(`/api/admin/reports/${d.targetType}/${d.targetId}/resolve`, body));
  }

  async function act(d, request) {
    try {
      await request();
      setStatus("Saved.");
    } catch (error) {
      setStatus(error.message);
    }
    await loadReports(reports.page);
    await showReportDetail(d.targetType, d.targetId);
  }

  // ---------- moderation ----------

  let categoriesPromise = null;
  function categoriesFor(targetType) {
    categoriesPromise ??= getJson("/api/reports/categories").catch((error) => {
      categoriesPromise = null;
      throw error;
    });
    return categoriesPromise.then((all) => all[targetType] || []);
  }

  /** POST/PATCH with the server's own error message on failure. */
  async function send(method, url, body) {
    const response = await window.authService.apiCall(url, {
      method,
      authRequired: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    let data = null;
    try { data = await response.json(); } catch (error) { /* empty body */ }
    if (!response.ok) throw new Error(data?.message || `Request failed (${response.status}).`);
    return data;
  }

  function select(id, label, options) {
    const wrap = el("div", "admin-field");
    const labelEl = el("label", null, label);
    labelEl.htmlFor = id;
    const input = el("select", "admin-select");
    input.id = id;
    options.forEach(([value, text]) => {
      const option = el("option", null, text);
      option.value = value;
      input.append(option);
    });
    wrap.append(labelEl, input);
    return { wrap, input };
  }

  function textarea(id, label, max) {
    const wrap = el("div", "admin-field");
    const labelEl = el("label", null, label);
    labelEl.htmlFor = id;
    const input = el("textarea", "admin-note-input");
    input.id = id;
    input.rows = 2;
    input.maxLength = max;
    wrap.append(labelEl, input);
    return { wrap, input };
  }

  function button(text, primary, onClick) {
    const node = el("button", primary ? "admin-button admin-button-primary" : "admin-button", text);
    node.type = "button";
    node.addEventListener("click", async () => {
      node.disabled = true;
      try { await onClick(); } finally { node.disabled = false; }
    });
    return node;
  }

  function optional(value) {
    return value && value.trim() ? value.trim() : undefined;
  }

  async function userModeration(container, user) {
    const history = await getJson(`/api/admin/users/${user.id}/suspensions`);
    const active = history.find((s) => s.active);
    container.append(el("h3", null, "Moderation"));

    if (active) {
      container.append(el("p", "admin-chip admin-chip-warning",
        `Suspended for ${active.durationLabel} · ${active.endsAt ? `until ${formatDateTime(active.endsAt)}` : "no end date"}`));
      const duration = select(`changeDuration${user.id}`, "Change length (counted from the start)", DURATIONS);
      duration.input.value = active.duration;
      const note = textarea(`liftNote${user.id}`, "Internal note", 1000);
      const actions = el("div", "admin-report-actions");
      actions.append(
        button("Change length", false, async () => {
          const value = duration.input.value;
          const preview = await getJson(`/api/admin/users/${user.id}/suspension-preview?duration=${value}`);
          if (!window.confirm(`Change the suspension to ${labelOf(value)}?\n\n${previewText(preview)}`)) return;
          await moderate(() => send("PATCH", `/api/admin/users/${user.id}/suspensions/active`,
            { duration: value, internalNote: optional(note.input.value) }), "users", user.id);
        }),
        button("Lift suspension", true, async () => {
          if (!window.confirm("Lift the suspension now? Canceled parties stay canceled.")) return;
          await moderate(() => send("POST", `/api/admin/users/${user.id}/suspensions/active/lift`,
            { internalNote: optional(note.input.value) }), "users", user.id);
        }));
      container.append(duration.wrap, note.wrap, actions);
    } else {
      const categories = await categoriesFor("USER");
      const duration = select(`suspendDuration${user.id}`, "Length", DURATIONS);
      const category = select(`suspendCategory${user.id}`, "Reason", categories.map((c) => [c.value, c.label]));
      const message = textarea(`suspendMessage${user.id}`, "Message to the user (shown on their suspension page)", 500);
      const note = textarea(`suspendNote${user.id}`, "Internal note (never shown to users)", 1000);
      const suspend = button("Suspend user", true, async () => {
        const value = duration.input.value;
        const preview = await getJson(`/api/admin/users/${user.id}/suspension-preview?duration=${value}`);
        const name = decode(user.displayName);
        if (!window.confirm(`Suspend ${name} for ${labelOf(value)}?\n\n${previewText(preview)}`
            + `${value === "PERMANENT" ? "\nThe Keycloak account will also be disabled." : ""}`)) return;
        await moderate(() => send("POST", `/api/admin/users/${user.id}/suspensions`, {
          duration: value, category: category.input.value,
          userMessage: optional(message.input.value), internalNote: optional(note.input.value),
        }), "users", user.id);
      });
      const actions = el("div", "admin-report-actions");
      actions.append(suspend);
      container.append(duration.wrap, category.wrap, message.wrap, note.wrap, actions);
    }

    if (history.length) {
      container.append(el("h3", null, "Suspension history"));
      const list = el("ul", "admin-rank");
      history.forEach((s) => {
        const item = el("li");
        item.append(el("span", null, `${s.durationLabel} · ${s.categoryLabel}${s.active ? " · active" : ""}`), document.createElement("br"),
          el("span", "admin-meta", `${formatDateTime(s.startsAt)} by ${decode(s.createdBy)}`
            + `${s.liftedAt ? ` · lifted ${formatDateTime(s.liftedAt)} by ${decode(s.liftedBy)}` : ""}`));
        if (s.internalNote) item.append(el("p", "admin-report-text", `Note: ${decode(s.internalNote)}`));
        list.append(item);
      });
      container.append(list);
    }
  }

  function labelOf(duration) {
    return (DURATIONS.find(([value]) => value === duration)?.[1] ?? duration).toLowerCase();
  }

  function previewText(preview) {
    if (!preview.parties) return "No upcoming parties of this user are affected.";
    return `${preview.parties} ${plural(preview.parties, "party", "parties")} during the suspension will be canceled `
      + `and ${preview.people} ${plural(preview.people, "person", "people")} notified (without the reason).`;
  }

  async function partyModeration(container, party) {
    const categories = await categoriesFor("PARTY");
    container.append(el("h3", null, "Moderation"));
    const category = select(`cancelCategory${party.id}`, "Reason", categories.map((c) => [c.value, c.label]));
    const message = textarea(`cancelMessage${party.id}`, "Message to the host and guests", 500);
    const note = textarea(`cancelNote${party.id}`, "Internal note (never shown to users)", 1000);
    const actions = el("div", "admin-report-actions");
    actions.append(button("Cancel party", true, async () => {
      const preview = await getJson(`/api/admin/parties/${party.id}/cancel-preview`);
      if (!window.confirm(`Cancel "${decode(party.title)}"?\n\nThe party and its gallery will be deleted and `
          + `${preview.people} ${plural(preview.people, "person", "people")} notified, including the host.`)) return;
      try {
        await send("POST", `/api/admin/parties/${party.id}/cancel`, {
          category: category.input.value, userMessage: optional(message.input.value), internalNote: optional(note.input.value),
        });
        setStatus("Party canceled.");
        $("partyDetail").replaceChildren(el("p", "admin-card-note", "This party was canceled."));
        runSearch("parties", search.parties.query, search.parties.page);
      } catch (error) {
        setStatus(error.message);
      }
    }));
    container.append(category.wrap, message.wrap, note.wrap, actions);

    const photos = await getJson(`/api/admin/parties/${party.id}/media`);
    container.append(el("h3", null, `Photos (${photos.length})`));
    const grid = el("div", "admin-photos");
    photos.forEach((photo) => grid.append(photoCard(photo.id, () => showDetail("parties", party.id), photo)));
    container.append(grid);
  }

  /** A photo with its uploader and a "Remove" action; the image is loaded with the admin's token. */
  function photoCard(mediaId, onRemoved, info) {
    const card = el("figure", "admin-photo");
    const img = el("img");
    img.alt = "Party photo";
    window.authService.apiCall(`/api/admin/media/${mediaId}/image`, { authRequired: true, headers: { Accept: "image/*" } })
      .then((response) => (response.ok ? response.blob() : Promise.reject()))
      .then((blob) => { img.src = URL.createObjectURL(blob); })
      .catch(() => { img.alt = "Image unavailable"; });
    const caption = el("figcaption", "admin-meta", info?.uploaderHandle ? `@${decode(info.uploaderHandle)}` : "");
    // Removing opens an inline form: reason, internal note, then an explicit confirmation.
    const form = el("div", "admin-photo-form");
    form.hidden = true;
    const toggle = button("Remove photo…", false, async () => {
      if (!form.hidden) {
        form.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
        return;
      }
      if (!form.childElementCount) await buildRemoveForm();
      form.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      form.querySelector("select")?.focus();
    });
    toggle.setAttribute("aria-expanded", "false");

    async function buildRemoveForm() {
      const categories = await categoriesFor("MEDIA");
      const category = select(`removeCategory${mediaId}`, "Reason", categories.map((c) => [c.value, c.label]));
      const note = textarea(`removeNote${mediaId}`, "Internal note (never shown to users)", 1000);
      const actions = el("div", "admin-report-actions");
      actions.append(
        button("Cancel", false, async () => {
          form.hidden = true;
          toggle.setAttribute("aria-expanded", "false");
          toggle.focus();
        }),
        button("Remove photo", true, async () => {
          const label = category.input.selectedOptions[0]?.textContent ?? "";
          if (!window.confirm(`Remove this photo (${label})? The uploader will be notified. This cannot be undone.`)) return;
          try {
            await send("POST", `/api/admin/media/${mediaId}/remove`,
              { category: category.input.value, internalNote: optional(note.input.value) });
            setStatus("Photo removed.");
            onRemoved();
          } catch (error) {
            setStatus(error.message);
          }
        }));
      form.append(category.wrap, note.wrap, actions);
    }

    card.append(img, caption, toggle, form);
    return card;
  }

  async function moderate(request, kind, id) {
    try {
      const result = await request();
      const parts = ["Saved."];
      if (result?.canceledParties?.length) parts.push(`${result.canceledParties.length} ${plural(result.canceledParties.length, "party", "parties")} canceled.`);
      if (result?.keycloak === "FAILED") parts.push("Keycloak could not be updated: the suspension still applies in PartyHub. Check the account in the Keycloak Admin Console.");
      setStatus(parts.join(" "));
    } catch (error) {
      setStatus(error.message);
    }
    await showDetail(kind, id);
  }

  // ---------- audit log ----------

  async function loadAudit(page) {
    audit.page = page;
    const params = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
    if ($("auditAction").value) params.set("action", $("auditAction").value);
    if ($("auditTarget").value) params.set("targetType", $("auditTarget").value);
    setStatus("Loading audit log…");
    try {
      const result = await getJson(`/api/admin/audit?${params}`);
      $("auditList").replaceChildren(...(result.items.length ? result.items.map(auditItem)
        : [el("li", "admin-meta", "No admin actions yet.")]));
      renderPagerFor($("auditPager"), result, (next) => loadAudit(next));
      setStatus("");
    } catch (error) {
      setStatus(error.message);
    }
  }

  function auditItem(a) {
    const item = el("li", "admin-report-item");
    const snapshot = a.snapshot || {};
    const target = snapshot.title || snapshot.partyTitle || snapshot.handle || snapshot.label || `#${a.targetId}`;
    item.append(el("strong", null, `${ACTION_LABELS[a.action] || a.action}: ${TARGET_LABELS[a.targetType]} ${decode(String(target))}`),
      el("span", "admin-meta", ` · ${formatDateTime(a.createdAt)} · ${decode(a.admin)}${a.category ? ` · ${a.category}` : ""}`));
    const affected = a.affected || {};
    const details = [];
    if (affected.canceledParties?.length) details.push(`${affected.canceledParties.length} parties canceled`);
    if (affected.resolvedReports) details.push(`${affected.resolvedReports} reports resolved`);
    if (affected.notified) details.push(`${affected.notified} people notified`);
    if (affected.keycloak && affected.keycloak !== "NOT_NEEDED") details.push(`Keycloak: ${affected.keycloak}`);
    if (details.length) item.append(el("p", "admin-meta", details.join(" · ")));
    if (a.userMessage) item.append(el("p", "admin-report-text", `Message: ${decode(a.userMessage)}`));
    if (a.internalNote) item.append(el("p", "admin-report-text", `Note: ${decode(a.internalNote)}`));
    return item;
  }

  // ---------- rendering ----------

  function renderTiles(o) {
    const t = o.totals;
    $("tiles").replaceChildren(
      tile("Users", t.users),
      tile("Parties", t.parties, `${t.publicParties} public · ${t.privateParties} private`),
      tile("Current guests", t.joins, "Across all parties"),
      tile("Parties created", o.partiesCreated, RANGE_LABELS[o.range]),
      tile("Joins", o.joins, RANGE_LABELS[o.range]),
    );
  }

  function tile(label, value, hint) {
    const node = el("div", "admin-tile");
    node.append(el("div", "admin-tile-label", label), el("div", "admin-tile-value", formatNumber(value)));
    if (hint) node.append(el("div", "admin-tile-hint", hint));
    return node;
  }

  function renderSeries(o) {
    const max = Math.max(1, ...o.series.map((p) => Math.max(p.partiesCreated, p.joins)));
    const weekly = o.bucket === "WEEK";
    $("series").replaceChildren(...o.series.map((point) => {
      const bucket = el("div", "admin-bucket");
      const label = `${weekly ? "Week of " : ""}${formatDate(point.start)}: ${point.partiesCreated} parties created, ${point.joins} joins`;
      bucket.title = label;
      bucket.append(bar("admin-bar-parties", point.partiesCreated, max), bar("admin-bar-joins", point.joins, max));
      return bucket;
    }));
  }

  function bar(className, value, max) {
    const node = el("div", `admin-bar ${className}`);
    node.style.height = `${(100 * value) / max}%`;
    return node;
  }

  function renderRanking(list, entries, describe, value) {
    if (!entries.length) {
      list.replaceChildren(el("li", "admin-meta", "No data in this range."));
      return;
    }
    list.replaceChildren(...entries.map((entry) => {
      const item = el("li");
      const line = el("div", "admin-rank-line");
      line.append(describe(entry), el("span", "admin-rank-value", value(entry)));
      item.append(line);
      return item;
    }));
  }

  function userLine(user) {
    const node = el("span");
    node.append(el("span", null, decode(user.displayName)), document.createElement("br"),
      el("span", "admin-meta", `@${decode(user.handle)}`));
    return node;
  }

  function partyLine(entry) {
    const node = el("span");
    node.append(el("span", null, decode(entry.title)), document.createElement("br"),
      el("span", "admin-meta", `${visibilityLabel(entry.visibility)} · @${decode(entry.hostHandle)} · ${entry.favorites} ${plural(entry.favorites, "favorite", "favorites")}`));
    return node;
  }

  function renderResults(kind, result) {
    const list = kind === "users" ? $("userResults") : $("partyResults");
    list.replaceChildren(...result.items.map((item) => {
      const li = el("li");
      const button = el("button");
      button.type = "button";
      button.dataset.id = String(item.id);
      button.setAttribute("aria-current", String(search[kind].selected === item.id));
      if (kind === "users") {
        button.append(el("span", null, decode(item.displayName)), document.createElement("br"),
          el("span", "admin-meta", `@${decode(item.handle)}${item.privateAccount ? " · private account" : ""}`));
      } else {
        button.append(el("span", null, decode(item.title)), document.createElement("br"),
          el("span", "admin-meta", `${visibilityLabel(item.visibility)} · @${decode(item.hostHandle)} · ${formatDateTime(item.timeStart)}`));
      }
      button.addEventListener("click", () => showDetail(kind, item.id));
      li.append(button);
      return li;
    }));
    renderPager(kind, result);
  }

  function renderPager(kind, result) {
    const pager = kind === "users" ? $("userPager") : $("partyPager");
    renderPagerFor(pager, result, (page) => runSearch(kind, search[kind].query, page));
  }

  function renderPagerFor(pager, result, go) {
    const pages = Math.max(1, Math.ceil(result.total / result.size));
    const previous = el("button", "admin-button", "Previous");
    const next = el("button", "admin-button", "Next");
    previous.type = next.type = "button";
    previous.disabled = result.page <= 0;
    next.disabled = result.page + 1 >= pages;
    previous.addEventListener("click", () => go(result.page - 1));
    next.addEventListener("click", () => go(result.page + 1));
    pager.replaceChildren(previous, el("span", null, `Page ${result.page + 1} of ${pages} · ${result.total} total`), next);
  }

  function userDetail(u) {
    const heading = el("h2", "admin-card-title", decode(u.displayName));
    const parties = el("ul", "admin-rank");
    parties.replaceChildren(...(u.hostedParties.length
      ? u.hostedParties.map((p) => el("li", null, `${decode(p.title)} · ${visibilityLabel(p.visibility)} · ${formatDateTime(p.timeStart)}`))
      : [el("li", "admin-meta", "No parties hosted.")]));
    return [
      heading,
      el("p", "admin-meta", `@${decode(u.handle)}`),
      definitions([
        ["E-mail", decode(u.email) || "—"],
        ["Account", u.privateAccount ? "Private" : "Public"],
        ["Parties hosted", formatNumber(u.partiesHosted)],
        ["Parties joined", formatNumber(u.partiesJoined)],
        ["Followers", formatNumber(u.followers)],
        ["Following", formatNumber(u.following)],
      ]),
      el("h3", null, "Hosted parties"),
      parties,
    ];
  }

  function partyDetail(p) {
    return [
      el("h2", "admin-card-title", decode(p.title)),
      el("span", "admin-chip", visibilityLabel(p.visibility)),
      definitions([
        ["Host", p.host ? `${decode(p.host.displayName)} (@${decode(p.host.handle)})` : "—"],
        ["Starts", formatDateTime(p.timeStart)],
        ["Ends", p.timeEnd ? formatDateTime(p.timeEnd) : "—"],
        ["Created", formatDateTime(p.createdAt)],
        ["Capacity", p.capacity ? formatNumber(p.capacity) : "No limit"],
        ["Guests", formatNumber(p.guests)],
        ["Favorites", formatNumber(p.favorites)],
      ]),
    ];
  }

  function definitions(rows) {
    const dl = el("dl");
    rows.forEach(([term, value]) => dl.append(el("dt", null, term), el("dd", null, value)));
    return dl;
  }

  // ---------- helpers ----------

  // The API HTML-encodes user text; decode it and only ever insert it as text.
  function decode(value) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = value ?? "";
    return textarea.value;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function setStatus(text) {
    $("status").textContent = text;
  }

  function plural(count, one, many) {
    return count === 1 ? one : many;
  }

  function visibilityLabel(visibility) {
    return String(visibility).toUpperCase() === "PRIVATE" ? "Private" : "Public";
  }

  function formatNumber(value) {
    return new Intl.NumberFormat().format(value ?? 0);
  }

  function formatDate(value) {
    return value ? new Date(`${value}T00:00:00`).toLocaleDateString() : "—";
  }

  function formatDateTime(value) {
    return value ? new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "—";
  }
})();
