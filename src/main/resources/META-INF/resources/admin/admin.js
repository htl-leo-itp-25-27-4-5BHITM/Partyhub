// Admin area: platform statistics, rankings, read-only search and the report queue. All data is inserted as text only.
(function () {
  const PAGE_SIZE = 20;
  const RANKING_LIMIT = 10;
  const RANGES = ["7d", "30d", "3m", "6m"];
  const t = (key, options) => window.partyhubI18n.t(key, options);
  const rangeLabel = (range) => (RANGES.includes(range) ? t(`admin.range.${range}`) : range);
  /** "3 parties", "1 guest": admin.count.<noun> with the number in the app's format. */
  const count = (noun, value) => t(`admin.count.${noun}`, { count: Number(value) || 0, amount: formatNumber(value) });

  let currentRange = "30d";
  let shownSeries = null; // drawn again when the width changes
  let requestToken = 0;
  const search = {
    users: { query: "", page: 0, selected: null },
    parties: { query: "", page: 0, selected: null },
  };

  const reports = { page: 0, selected: null, request: 0 };
  const audit = { page: 0 };
  const DURATIONS = ["DAYS_7", "MONTH_1", "MONTHS_6", "YEAR_1", "PERMANENT", "CUSTOM"];
  const CUSTOM_UNITS = ["MINUTES", "HOURS", "DAYS", "MONTHS"];
  const durationOptions = () => DURATIONS.map((value) => [value, t(`admin.durations.${value}`)]);
  const actionLabel = (action) => (window.partyhubI18n.exists(`admin.actions.${action}`) ? t(`admin.actions.${action}`) : action);
  const PRIORITIES = ["HIGH", "NORMAL", "LOW"];
  const priorityLabel = (value) => (PRIORITIES.includes(value) ? t(`admin.priority.${value}`) : value);
  const targetLabel = (type) => (window.partyhubI18n.exists(`admin.targets.${type}`) ? t(`admin.targets.${type}`) : type);
  /** Report reasons from enum.reportCategory, else the server's English label. */
  const reasonLabel = (value, fallback) =>
    (window.partyhubI18n.exists(`enum.reportCategory.${value}`) ? t(`enum.reportCategory.${value}`) : fallback ?? value);
  const reasonOptions = (categories) => categories.map((c) => [c.value, reasonLabel(c.value, c.label)]);

  const $ = (id) => document.getElementById(id);

  document.addEventListener("DOMContentLoaded", async () => {
    await window.partyhubI18n.ready();
    if (!(await window.requireAdmin())) return;
    // Re-render the visible tab in a new language.
    window.partyhubI18n.onChange(() => {
      const tab = document.querySelector(".admin-tabs [role=tab][aria-selected=true]");
      if (!tab || tab.id === "tab-overview") loadOverview();
      else selectTab(tab);
    });

    $("logoutButton").addEventListener("click", () => window.authService.logout());
    document.querySelectorAll(".admin-tabs [role=tab]").forEach((tab) => {
      tab.addEventListener("click", () => selectTab(tab));
      tab.addEventListener("keydown", (event) => moveFocus(event, ".admin-tabs [role=tab]", (next) => selectTab(next)));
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

    // The chart's bars and dates depend on its width.
    let resizeTimer = null;
    let lastWidth = window.innerWidth;
    window.addEventListener("resize", () => {
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { if (shownSeries && !$("panel-overview").hidden) renderSeries(shownSeries); }, 150);
    });

    accountSettings = window.createAdminAccountSettings({ el, button, formatDateTime, setStatus, failureText, requestError });
    alerts = window.createAdminTicketAlerts({ decode, formatNumber,
      openQueue: () => { $("ticketStatusFilter").value = "OPEN"; selectTab($("tab-tickets")); },
      openTicket: (id) => { selectTab($("tab-tickets")); tickets.open(id); } });
    tickets = window.createAdminTickets({ el, button, textarea, formatDateTime, formatNumber, setStatus, failureText, requestError,
      decode, renderPagerFor, openUser: (id) => { selectTab($("tab-users")); showDetail("users", id); },
      changed: (change) => alerts.check(change) });
    if (new URLSearchParams(window.location.search).get("tab") === "settings") selectTab($("tab-settings"), accountSettings.takeResult());
    loadOverview();
    alerts.start();
  });

  // ---------- navigation ----------

  let accountSettings = null;
  let tickets = null;
  let alerts = null;

  function selectTab(tab, message) {
    document.querySelectorAll(".admin-tabs [role=tab]").forEach((other) => {
      const selected = other === tab;
      other.setAttribute("aria-selected", String(selected));
      other.tabIndex = selected ? 0 : -1;
      $(other.getAttribute("aria-controls")).hidden = !selected;
    });
    tab.focus();
    setStatus(null);
    if (tab.id === "tab-users" && !$("userResults").childElementCount) runSearch("users", "", 0);
    if (tab.id === "tab-parties" && !$("partyResults").childElementCount) runSearch("parties", "", 0);
    if (tab.id === "tab-reports") loadReports(reports.page);
    if (tab.id === "tab-overview" && shownSeries) renderSeries(shownSeries);
    if (tab.id === "tab-tickets") tickets.load();
    if (tab.id === "tab-audit") loadAudit(audit.page);
    if (tab.id === "tab-settings") accountSettings.load(message);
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
    // Arrow keys follow the visual order, which is mirrored in right-to-left languages.
    const step = ({ ArrowRight: 1, ArrowLeft: -1 }[event.key] || 0) * (document.documentElement.dir === "rtl" ? -1 : 1);
    const next = step ? items[(index + step + items.length) % items.length] : null;
    if (next) {
      event.preventDefault();
      activate(next);
    }
  }

  // ---------- data ----------

  async function getJson(url) {
    const response = await window.authService.apiCall(url, { authRequired: true });
    if (!response.ok) throw requestError(response.status);
    return response.json();
  }

  /** An Error for a failed request; failureText() turns it into the translated message. */
  function requestError(status, body) {
    return Object.assign(new Error(`request failed (${status})`), { status, body });
  }

  function failureText(error) {
    if (error?.status === 403) return t("admin.errors.forbidden");
    if (error?.status === 409) return t("admin.errors.alreadyResolved");
    if (error?.body?.code) return window.partyhubI18n.errorText(error.body);
    return t("admin.errors.requestFailed", { status: error?.status ?? "?" });
  }

  async function loadOverview() {
    const token = ++requestToken;
    setStatus(t("admin.status.loadingRange", { range: rangeLabel(currentRange) }));
    try {
      const range = encodeURIComponent(currentRange);
      const { overview, topHosts, topParties, mostFollowed } =
        await getJson(`/api/admin/stats/dashboard?range=${range}&limit=${RANKING_LIMIT}`);
      if (token !== requestToken) return;
      renderTiles(overview);
      renderSeries(overview);
      $("overviewTime").textContent = t("admin.overview.asOf", { time: formatDateTime(overview.to) });
      renderRanking($("rankHosts"), topHosts, (e) => userLine(e.user), (e) => count("parties", e.parties));
      renderRanking($("rankParties"), topParties, partyLine, (e) => count("guests", e.guests));
      renderRanking($("rankFollowed"), mostFollowed, (e) => userLine(e.user), (e) => count("followers", e.followers));
      setStatus(null);
    } catch (error) {
      if (token === requestToken) setStatus(failureText(error));
    }
  }

  async function runSearch(kind, query, page) {
    const state = search[kind];
    state.query = query.trim();
    state.page = page;
    const base = kind === "users" ? "/api/admin/users" : "/api/admin/parties";
    setStatus(t("admin.status.searching"));
    try {
      const result = await getJson(`${base}?q=${encodeURIComponent(state.query)}&page=${page}&size=${PAGE_SIZE}`);
      renderResults(kind, result);
      if (result.total === 0) (kind === "users" ? $("userResults") : $("partyResults")).replaceChildren(emptyItem(t("admin.status.nothingFound")));
      setStatus(null);
    } catch (error) {
      setStatus(failureText(error));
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
      revealDetail(target);
      const tools = el("section", "admin-moderation");
      target.append(tools);
      if (kind === "users") await userModeration(tools, detail);
      else await partyModeration(tools, detail);
    } catch (error) {
      target.replaceChildren(el("p", "admin-card-note", failureText(error)));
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
    if (!response.ok) throw requestError(response.status);
    return response.json();
  }

  async function loadReports(page) {
    reports.page = page;
    // Only the newest request may fill the list: a slow older answer must not undo a changed filter.
    const request = ++reports.request;
    const params = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
    if ($("reportType").value) params.set("targetType", $("reportType").value);
    if ($("reportStatus").value) params.set("status", $("reportStatus").value);
    if ($("reportPriority").value) params.set("priority", $("reportPriority").value);
    setStatus(t("admin.status.loadingReports"));
    try {
      const result = await getJson(`/api/admin/reports?${params}`);
      if (request !== reports.request) return;
      renderReportResults(result);
      if (result.total === 0) $("reportResults").replaceChildren(emptyItem(t("admin.status.noReports")));
      setStatus(null);
    } catch (error) {
      if (request === reports.request) setStatus(failureText(error));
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
      const reasons = window.partyhubFormat.list(Object.entries(item.categories)
        .map(([category, times]) => t("admin.reports.reasonTimes", { reason: reasonLabel(category), times: formatNumber(times) })));
      const head = el("span", null, t("admin.reports.targetLine", { type: targetLabel(item.targetType), target: describeTarget(item) }));
      const parts = [count("reports", item.reports), reasons];
      if (item.inReview) parts.push(t("admin.reports.inReviewShort"));
      if (!item.targetExists) parts.push(t("admin.reports.goneShort"));
      const meta = el("span", "admin-meta", parts.join(" · "));
      button.append(priorityChip(item.priority), head, document.createElement("br"), meta);
      button.addEventListener("click", () => showReportDetail(item.targetType, item.targetId));
      li.append(button);
      return li;
    }));
    renderPagerFor($("reportPager"), result, (page) => loadReports(page));
  }

  function priorityChip(priority) {
    const chip = el("span", "admin-chip admin-priority", t("admin.priority.label", { priority: priorityLabel(priority) }));
    chip.dataset.priority = priority;
    return chip;
  }

  /** Sets the priority by hand or back to automatic; saved as soon as it is chosen. */
  function priorityField(d) {
    const automatic = t("admin.priority.automatic", { priority: priorityLabel(d.automaticPriority) });
    const field = select("reportDetailPriority", t("admin.priority.field"),
      [["AUTOMATIC", automatic], ...PRIORITIES.map((value) => [value, priorityLabel(value)])]);
    field.input.value = d.priorityManual ? d.priority : "AUTOMATIC";
    field.input.addEventListener("change", async () => {
      field.input.disabled = true;
      await act(d, () => postJson(`/api/admin/reports/${d.targetType}/${d.targetId}/priority`, { priority: field.input.value }));
      $("reportDetailPriority")?.focus();
    });
    return field.wrap;
  }

  function describeTarget(item) {
    const label = decode(item.label);
    const context = item.context ? decode(item.context) : null;
    if (item.targetType === "USER") return t(context ? "admin.reports.userWithName" : "admin.reports.user", { handle: label, name: context });
    if (item.targetType === "PARTY") return t(context ? "admin.reports.partyWithHost" : "admin.reports.party", { title: label, host: context });
    return t(context ? "admin.reports.photoBy" : "admin.reports.photo", { title: label, uploader: context });
  }

  async function showReportDetail(type, id) {
    const key = reportKey(type, id);
    reports.selected = key;
    $("reportResults").querySelectorAll("button").forEach((b) => b.setAttribute("aria-current", String(b.dataset.key === key)));
    try {
      const detail = await getJson(`/api/admin/reports/${encodeURIComponent(type)}/${encodeURIComponent(id)}`);
      if (reports.selected !== key) return;
      $("reportDetail").replaceChildren(...reportDetail(detail));
      revealDetail($("reportDetail"));
    } catch (error) {
      $("reportDetail").replaceChildren(el("p", "admin-card-note", failureText(error)));
    }
  }

  function reportDetail(d) {
    const nodes = [
      el("h2", "admin-card-title", t("admin.reports.targetLine", { type: targetLabel(d.targetType), target: describeTarget(d) })),
    ];
    if (!d.targetExists) nodes.push(el("span", "admin-chip admin-chip-warning", t("admin.reports.gone")));
    nodes.push(el("p", "admin-meta", t("admin.reports.pendingOfTotal", { pending: formatNumber(d.pending), total: formatNumber(d.reports.length) })));

    if (d.pending > 0) {
      nodes.push(priorityChip(d.priority));
      if (d.priorityManual) nodes.push(el("span", "admin-meta", ` ${t("admin.priority.manual")}`));
      nodes.push(priorityField(d));
    }

    const open = viewLink(d);
    if (open) nodes.push(open);
    if (d.targetType === "MEDIA" && d.targetExists) nodes.push(photoCard(d.targetId, () => showReportDetail(d.targetType, d.targetId)));

    if (d.pending > 0) {
      const noteLabel = el("label", null, t("admin.moderation.internalNoteHidden"));
      noteLabel.htmlFor = "resolutionNote";
      const note = el("textarea", "admin-note-input");
      note.id = "resolutionNote";
      note.rows = 3;
      note.maxLength = 1000;
      const actions = el("div", "admin-report-actions");
      const review = el("button", "admin-button", t("admin.reports.startReview"));
      const dismiss = el("button", "admin-button", t("admin.reportStatus.DISMISSED"));
      const action = el("button", "admin-button admin-button-primary", t("admin.reportStatus.ACTION_TAKEN"));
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
        el("strong", null, reasonLabel(r.category, r.categoryLabel)),
        el("span", "admin-meta", t("admin.reports.reportMeta", {
          handle: decode(r.reporterHandle), date: formatDateTime(r.createdAt), status: statusLabel(r.status),
        })));
      if (r.text) item.append(el("p", "admin-report-text", decode(r.text)));
      if (r.reviewStartedBy && r.status === "IN_REVIEW") {
        item.append(el("p", "admin-meta", t("admin.reports.inReviewBy", { admin: decode(r.reviewStartedBy) })));
      }
      if (r.resolvedAt) {
        item.append(el("p", "admin-meta", t("admin.reports.resolvedBy", {
          status: statusLabel(r.status), admin: decode(r.resolvedBy), date: formatDateTime(r.resolvedAt),
        })));
        if (r.resolutionNote) item.append(el("p", "admin-report-text", t("admin.common.note", { note: decode(r.resolutionNote) })));
      }
      list.append(item);
    });
    nodes.push(el("h3", null, t("admin.page.reports")), list);
    return nodes;
  }

  /** Link to the reported content in the admin views, where it still exists. */
  function viewLink(d) {
    if (!d.targetExists || d.targetType === "MEDIA") return null;
    const button = el("button", "admin-button", t(d.targetType === "USER" ? "admin.reports.openUser" : "admin.reports.openParty"));
    button.type = "button";
    button.addEventListener("click", () => {
      const kind = d.targetType === "USER" ? "users" : "parties";
      selectTab($(d.targetType === "USER" ? "tab-users" : "tab-parties"));
      showDetail(kind, d.targetId);
    });
    return button;
  }

  function statusLabel(status) {
    return window.partyhubI18n.exists(`admin.reportStatus.${status}`) ? t(`admin.reportStatus.${status}`) : status;
  }

  async function resolve(d, outcome, note) {
    const question = t("admin.reports.confirmResolve", { reports: count("reports", d.pending) });
    const explanation = t(outcome === "ACTION_TAKEN" ? "admin.reports.resolveActionNote" : "admin.reports.resolveDismissNote");
    if (!window.confirm([question, explanation].join("\n\n"))) return;
    const body = { outcome };
    if (note && note.trim()) body.note = note.trim();
    await act(d, () => postJson(`/api/admin/reports/${d.targetType}/${d.targetId}/resolve`, body));
  }

  async function act(d, request) {
    try {
      await request();
      setStatus(t("admin.status.saved"));
    } catch (error) {
      setStatus(failureText(error));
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
    if (!response.ok) throw requestError(response.status, data);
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

  /**
   * The suspension length: presets, or a number and a unit. read() returns the request fields, or null
   * after showing what is wrong. The server checks the limits again.
   */
  function lengthField(id, label, current) {
    const { wrap, input } = select(id, label, durationOptions());
    const custom = el("div", "admin-length");
    const amount = el("input", "admin-select admin-length-amount");
    amount.type = "number";
    amount.id = `${id}Amount`;
    amount.min = "1";
    amount.step = "1";
    amount.inputMode = "numeric";
    amount.setAttribute("aria-label", t("admin.moderation.customAmount"));
    const unit = select("", "", CUSTOM_UNITS.map((value) => [value, t(`admin.customUnits.${value}`)])).input;
    unit.id = `${id}Unit`;
    unit.setAttribute("aria-label", t("admin.moderation.customUnit"));
    const error = el("p", "admin-field-error");
    error.id = `${id}Error`;
    error.setAttribute("role", "alert");
    amount.setAttribute("aria-describedby", error.id);
    custom.append(amount, unit);
    wrap.append(custom, error);

    if (current) {
      input.value = current.duration;
      if (current.duration === "CUSTOM") {
        amount.value = current.customAmount;
        unit.value = current.customUnit;
      }
    }
    const showError = (text) => { error.textContent = text; };
    const update = () => {
      custom.hidden = input.value !== "CUSTOM";
      showError("");
    };
    input.addEventListener("change", update);
    amount.addEventListener("input", () => showError(""));
    unit.addEventListener("change", () => showError(""));
    update();

    function read() {
      showError("");
      if (input.value !== "CUSTOM") return { duration: input.value };
      const value = Number(amount.value);
      if (!amount.value || !Number.isInteger(value) || value < 1) {
        showError(t("admin.moderation.customInvalid"));
        amount.focus();
        return null;
      }
      return { duration: "CUSTOM", customAmount: value, customUnit: unit.value };
    }
    return { wrap, read, showError };
  }

  /** Reads the length and loads what it would cancel; null when the length is refused (shown at the field). */
  async function lengthWithPreview(field, userId) {
    const length = field.read();
    if (!length) return null;
    try {
      const response = await window.authService.apiCall(
        `/api/admin/users/${userId}/suspension-preview?${new URLSearchParams(length)}`, { authRequired: true });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw requestError(response.status, data);
      return { length, preview: data };
    } catch (error) {
      field.showError(failureText(error));
      return null;
    }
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
    container.append(el("h3", null, t("admin.moderation.title")));

    if (active) {
      container.append(el("p", "admin-chip admin-chip-warning", t(active.endsAt ? "admin.moderation.suspendedUntil" : "admin.moderation.suspendedNoEnd", {
        duration: lengthText(active), date: active.endsAt ? formatDateTime(active.endsAt) : null,
      })));
      const duration = lengthField(`changeDuration${user.id}`, t("admin.moderation.changeLengthLabel"), active);
      const note = textarea(`liftNote${user.id}`, t("admin.moderation.internalNote"), 1000);
      const actions = el("div", "admin-report-actions");
      actions.append(
        button(t("admin.moderation.changeLength"), false, async () => {
          const chosen = await lengthWithPreview(duration, user.id);
          if (!chosen) return;
          const question = t("admin.moderation.confirmChange", { duration: lengthText(chosen.length) });
          if (!window.confirm([question, previewText(chosen.preview)].join("\n\n"))) return;
          await moderate(() => send("PATCH", `/api/admin/users/${user.id}/suspensions/active`,
            { ...chosen.length, internalNote: optional(note.input.value) }), "users", user.id);
        }),
        button(t("admin.moderation.lift"), true, async () => {
          if (!window.confirm(t("admin.moderation.confirmLift"))) return;
          await moderate(() => send("POST", `/api/admin/users/${user.id}/suspensions/active/lift`,
            { internalNote: optional(note.input.value) }), "users", user.id);
        }));
      container.append(duration.wrap, note.wrap, actions);
    } else {
      const categories = await categoriesFor("USER");
      const duration = lengthField(`suspendDuration${user.id}`, t("admin.moderation.length"));
      const category = select(`suspendCategory${user.id}`, t("admin.moderation.reason"), reasonOptions(categories));
      const message = textarea(`suspendMessage${user.id}`, t("admin.moderation.messageToUser"), 500);
      const note = textarea(`suspendNote${user.id}`, t("admin.moderation.internalNoteHidden"), 1000);
      const suspend = button(t("admin.moderation.suspend"), true, async () => {
        const chosen = await lengthWithPreview(duration, user.id);
        if (!chosen) return;
        const name = decode(user.displayName);
        const lines = [t("admin.moderation.confirmSuspend", { name, duration: lengthText(chosen.length) }), previewText(chosen.preview)];
        if (chosen.length.duration === "PERMANENT") lines.push(t("admin.moderation.keycloakDisabled"));
        if (!window.confirm(lines.join("\n\n"))) return;
        await moderate(() => send("POST", `/api/admin/users/${user.id}/suspensions`, {
          ...chosen.length, category: category.input.value,
          userMessage: optional(message.input.value), internalNote: optional(note.input.value),
        }), "users", user.id);
      });
      const actions = el("div", "admin-report-actions");
      actions.append(suspend);
      container.append(duration.wrap, category.wrap, message.wrap, note.wrap, actions);
    }

    if (history.length) {
      container.append(el("h3", null, t("admin.moderation.history")));
      const list = el("ul", "admin-rank");
      history.forEach((s) => {
        const item = el("li");
        const summary = [lengthText(s), reasonLabel(s.category, s.categoryLabel)];
        if (s.active) summary.push(t("admin.moderation.active"));
        const meta = [t("admin.moderation.startedBy", { date: formatDateTime(s.startsAt), admin: decode(s.createdBy) })];
        if (s.liftedAt) meta.push(t("admin.moderation.liftedBy", { date: formatDateTime(s.liftedAt), admin: decode(s.liftedBy) }));
        item.append(el("span", null, summary.join(" · ")), document.createElement("br"), el("span", "admin-meta", meta.join(" · ")));
        if (s.internalNote) item.append(el("p", "admin-report-text", t("admin.common.note", { note: decode(s.internalNote) })));
        list.append(item);
      });
      container.append(list);
    }
  }

  /** A suspension length as running text ("7 days", "5 minutes", "an unlimited time"). */
  function lengthText({ duration, customAmount, customUnit, durationLabel: fallback }) {
    if (duration === "CUSTOM" && CUSTOM_UNITS.includes(customUnit)) {
      return t(`enum.suspensionCustom.${customUnit}`, { count: customAmount, amount: formatNumber(customAmount) });
    }
    return window.partyhubI18n.exists(`enum.suspensionDuration.${duration}`) ? t(`enum.suspensionDuration.${duration}`) : fallback ?? duration;
  }

  function previewText(preview) {
    if (!preview.parties) return t("admin.moderation.previewNone");
    return t("admin.moderation.previewCancel", { parties: count("parties", preview.parties), people: count("people", preview.people) });
  }

  async function partyModeration(container, party) {
    const categories = await categoriesFor("PARTY");
    container.append(el("h3", null, t("admin.moderation.title")));
    const category = select(`cancelCategory${party.id}`, t("admin.moderation.reason"), reasonOptions(categories));
    const message = textarea(`cancelMessage${party.id}`, t("admin.moderation.messageToGuests"), 500);
    const note = textarea(`cancelNote${party.id}`, t("admin.moderation.internalNoteHidden"), 1000);
    const actions = el("div", "admin-report-actions");
    actions.append(button(t("admin.moderation.cancelParty"), true, async () => {
      const preview = await getJson(`/api/admin/parties/${party.id}/cancel-preview`);
      const question = t("admin.moderation.confirmCancel", { title: decode(party.title) });
      const explanation = t("admin.moderation.cancelExplanation", { people: count("people", preview.people) });
      if (!window.confirm([question, explanation].join("\n\n"))) return;
      try {
        await send("POST", `/api/admin/parties/${party.id}/cancel`, {
          category: category.input.value, userMessage: optional(message.input.value), internalNote: optional(note.input.value),
        });
        setStatus(t("admin.status.partyCanceled"));
        $("partyDetail").replaceChildren(el("p", "admin-card-note", t("admin.moderation.partyWasCanceled")));
        runSearch("parties", search.parties.query, search.parties.page);
      } catch (error) {
        setStatus(failureText(error));
      }
    }));
    container.append(category.wrap, message.wrap, note.wrap, actions);

    const photos = await getJson(`/api/admin/parties/${party.id}/media`);
    container.append(el("h3", null, t("admin.moderation.photos", { count: formatNumber(photos.length) })));
    const grid = el("div", "admin-photos");
    photos.forEach((photo) => grid.append(photoCard(photo.id, () => showDetail("parties", party.id), photo)));
    container.append(grid);
  }

  /** A photo with its uploader and a "Remove" action; the image is loaded with the admin's token. */
  function photoCard(mediaId, onRemoved, info) {
    const card = el("figure", "admin-photo");
    const img = el("img");
    img.alt = t("admin.moderation.photoAlt");
    window.authService.apiCall(`/api/admin/media/${mediaId}/image`, { authRequired: true, headers: { Accept: "image/*" } })
      .then((response) => (response.ok ? response.blob() : Promise.reject()))
      .then((blob) => { img.src = URL.createObjectURL(blob); })
      .catch(() => { img.alt = t("admin.moderation.imageUnavailable"); });
    const caption = el("figcaption", "admin-meta", info?.uploaderHandle ? `@${decode(info.uploaderHandle)}` : "");
    // Removing opens an inline form: reason, internal note, then an explicit confirmation.
    const form = el("div", "admin-photo-form");
    form.hidden = true;
    const toggle = button(t("admin.moderation.removePhotoOpen"), false, async () => {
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
      const category = select(`removeCategory${mediaId}`, t("admin.moderation.reason"), reasonOptions(categories));
      const note = textarea(`removeNote${mediaId}`, t("admin.moderation.internalNoteHidden"), 1000);
      const actions = el("div", "admin-report-actions");
      actions.append(
        button(t("common.ui.cancel"), false, async () => {
          form.hidden = true;
          toggle.setAttribute("aria-expanded", "false");
          toggle.focus();
        }),
        button(t("admin.moderation.removePhoto"), true, async () => {
          const label = category.input.selectedOptions[0]?.textContent ?? "";
          if (!window.confirm(t("admin.moderation.confirmRemovePhoto", { reason: label }))) return;
          try {
            await send("POST", `/api/admin/media/${mediaId}/remove`,
              { category: category.input.value, internalNote: optional(note.input.value) });
            setStatus(t("admin.status.photoRemoved"));
            onRemoved();
          } catch (error) {
            setStatus(failureText(error));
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
      const parts = [t("admin.status.saved")];
      if (result?.canceledParties?.length) {
        parts.push(t("admin.status.partiesCanceled", { parties: count("parties", result.canceledParties.length) }));
      }
      if (result?.keycloak === "FAILED") parts.push(t("admin.status.keycloakFailed"));
      setStatus(parts.join(" "));
    } catch (error) {
      setStatus(failureText(error));
    }
    await showDetail(kind, id);
  }

  // ---------- audit log ----------

  async function loadAudit(page) {
    audit.page = page;
    const params = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
    if ($("auditAction").value) params.set("action", $("auditAction").value);
    if ($("auditTarget").value) params.set("targetType", $("auditTarget").value);
    setStatus(t("admin.status.loadingAudit"));
    try {
      const result = await getJson(`/api/admin/audit?${params}`);
      $("auditList").replaceChildren(...(result.items.length ? result.items.map(auditItem)
        : [emptyItem(t("admin.audit.empty"))]));
      renderPagerFor($("auditPager"), result, (next) => loadAudit(next));
      setStatus(null);
    } catch (error) {
      setStatus(failureText(error));
    }
  }

  function auditItem(a) {
    const item = el("li", "admin-report-item");
    const snapshot = a.snapshot || {};
    const target = a.targetType === "TICKET"
      ? t("admin.audit.ticketTarget", { subject: snapshot.appeal ? t("admin.tickets.appeal") : decode(String(snapshot.title ?? "")), handle: decode(String(snapshot.handle ?? "?")) })
      : decode(String(snapshot.title || snapshot.partyTitle || snapshot.handle || snapshot.label || `#${a.targetId}`));
    const meta = [formatDateTime(a.createdAt), decode(a.admin)];
    if (a.category) meta.push(reasonLabel(a.category));
    item.append(el("strong", "admin-audit-title", t("admin.audit.line", { action: actionLabel(a.action), type: targetLabel(a.targetType), target })),
      el("p", "admin-meta", meta.join(" · ")));
    const affected = a.affected || {};
    const details = [];
    if (affected.duration) {
      const now = lengthText(affected);
      const before = affected.previousDuration && lengthText({
        duration: affected.previousDuration, customAmount: affected.previousCustomAmount, customUnit: affected.previousCustomUnit });
      details.push(before ? t("admin.audit.lengthChanged", { before, now }) : t("admin.audit.length", { duration: now }));
    }
    if (affected.canceledParties?.length) details.push(t("admin.status.partiesCanceled", { parties: count("parties", affected.canceledParties.length) }));
    if (affected.previousPriority) {
      details.push(t("admin.audit.priorityChanged", { before: priorityLabel(affected.previousPriority), now: priorityLabel(affected.priority) }));
      if (!affected.manual) details.push(t("admin.audit.priorityAutomatic"));
    }
    if (affected.previousStatus && affected.status) {
      const ticketStatus = (value) => (window.partyhubI18n.exists(`enum.ticketStatus.${value}`) ? t(`enum.ticketStatus.${value}`) : value);
      details.push(t("admin.audit.statusChanged", { before: ticketStatus(affected.previousStatus), now: ticketStatus(affected.status) }));
    }
    if (affected.resolvedReports) details.push(t("admin.audit.reportsResolved", { reports: count("reports", affected.resolvedReports) }));
    if (affected.notified) details.push(t("admin.audit.notified", { people: count("people", affected.notified) }));
    if (affected.keycloak && affected.keycloak !== "NOT_NEEDED") details.push(t("admin.audit.keycloak", { result: affected.keycloak }));
    if (details.length) item.append(el("p", "admin-meta", details.join(" · ")));
    if (a.userMessage) item.append(el("p", "admin-report-text", t("admin.common.message", { message: decode(a.userMessage) })));
    if (a.internalNote) item.append(el("p", "admin-report-text", t("admin.common.note", { note: decode(a.internalNote) })));
    return item;
  }

  // ---------- rendering ----------

  function renderTiles(o) {
    const totals = o.totals;
    $("tiles").replaceChildren(
      tile(t("admin.tiles.users"), totals.users),
      tile(t("admin.tiles.parties"), totals.parties,
        t("admin.tiles.partiesHint", { public: formatNumber(totals.publicParties), private: formatNumber(totals.privateParties) })),
      tile(t("admin.tiles.activeGuests"), totals.activeGuests, t("admin.tiles.activeGuestsHint", { joins: count("signUps", totals.activeJoins) })),
      tile(t("admin.tiles.partiesCreated"), o.partiesCreated, rangeLabel(o.range)),
      tile(t("admin.tiles.joins"), o.joins, rangeLabel(o.range)),
      tile(t("admin.tiles.waitingTickets"), totals.waitingTickets, t("admin.tiles.waitingTicketsHint"), "waitingTickets"),
    );
  }

  /** `key` names a tile other parts of the page keep up to date (see ticket-alerts.js). */
  function tile(label, value, hint, key) {
    const node = el("div", "admin-tile");
    if (key) node.dataset.tile = key;
    node.append(el("div", "admin-tile-label", label), el("div", "admin-tile-value", formatNumber(value)));
    if (hint) node.append(el("div", "admin-tile-hint", hint));
    return node;
  }

  /**
   * Bars for parties created and joins with a value scale (0, half, top) and dates underneath. Everything fits the
   * width: bars get narrower, and only as many dates are shown as fit side by side, counted back from the newest.
   */
  function renderSeries(o) {
    shownSeries = o;
    // The legend carries the totals of the range, the same numbers as the tiles above.
    $("legendParties").textContent = formatNumber(o.partiesCreated);
    $("legendJoins").textContent = formatNumber(o.joins);
    const points = o.series;
    const top = niceTop(Math.max(1, ...points.map((p) => Math.max(Number(p.partiesCreated) || 0, Number(p.joins) || 0))));
    const weekly = o.bucket === "WEEK";

    const scale = el("div", "admin-yaxis");
    const grid = [];
    [1, 0.5, 0].forEach((share) => {
      const label = el("span", null, formatNumber(top * share));
      label.style.insetBlockEnd = `${share * 100}%`;
      scale.append(label);
      const line = el("div", share === 0 ? "admin-gridline admin-gridline-base" : "admin-gridline");
      line.style.insetBlockEnd = `${share * 100}%`;
      grid.push(line);
    });

    const bars = el("div", "admin-bars");
    bars.append(...points.map((point) => {
      const bucket = el("div", "admin-bucket");
      bucket.title = t(weekly ? "admin.series.week" : "admin.series.day", {
        date: formatDate(point.start), parties: count("partiesCreated", point.partiesCreated), joins: count("joins", point.joins),
      });
      bucket.append(bar("admin-bar-parties", point.partiesCreated, top), bar("admin-bar-joins", point.joins, top));
      return bucket;
    }));
    const plot = el("div", "admin-plot");
    plot.append(...grid, bars);

    const dates = el("div", "admin-dates");
    $("series").replaceChildren(scale, plot, dates);
    const labels = points.map((p) => shortDate(p.start));
    const widest = Math.max(0, ...labels.map(textWidth));
    const width = plot.clientWidth || 600;
    const room = points.length <= 1 ? 1 : Math.max(1, Math.floor(width / (widest * 1.5 + 12)) + 1);
    const every = Math.max(1, Math.ceil((points.length - 1) / Math.max(1, room - 1)));
    dates.append(...labels.map((label, i) => {
      const cell = el("div", "admin-date");
      if ((points.length - 1 - i) % every === 0) {
        const text = el("span", null, label);
        // The outermost dates stay inside the chart instead of being centred on its edge.
        const center = ((i + 0.5) / points.length) * width;
        if (center - widest / 2 < 0) cell.classList.add("admin-date-start");
        else if (center + widest / 2 > width) cell.classList.add("admin-date-end");
        cell.append(text);
      }
      return cell;
    }));
  }

  /** A round top for the value scale: 4, 5, 10, 20, 25, 50, … at or above `value`. */
  function niceTop(value) {
    if (value <= 4) return 4;
    const magnitude = 10 ** Math.floor(Math.log10(value));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => value / s <= 4) ?? 10 * magnitude;
    return Math.ceil(value / step) * step;
  }

  /** "Jul 15" in the reader's language. */
  function shortDate(value) {
    return window.partyhubFormat.date(`${value}T00:00:00`, { day: "numeric", month: "short" });
  }

  /** Width of a date label in pixels, measured with the page's font at the size the CSS gives it. */
  const measure = document.createElement("canvas").getContext("2d");
  function textWidth(text) {
    measure.font = `12px ${getComputedStyle(document.body).fontFamily}`;
    return measure.measureText(text).width;
  }

  function bar(className, value, max) {
    const node = el("div", `admin-bar ${className}`);
    node.style.height = `${(100 * (Number(value) || 0)) / max}%`;
    // A day with nothing shows nothing; a small value stays visible.
    if (!Number(value)) node.classList.add("admin-bar-empty");
    return node;
  }

  function renderRanking(list, entries, describe, value) {
    if (!entries.length) {
      list.replaceChildren(el("li", "admin-meta", t("admin.status.noData")));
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
    node.append(el("span", null, decode(user.displayName || user.handle)), document.createElement("br"),
      el("span", "admin-meta", `@${decode(user.handle)}`));
    return node;
  }

  function partyLine(entry) {
    const node = el("span");
    node.append(el("span", null, decode(entry.title)), document.createElement("br"),
      el("span", "admin-meta", [visibilityLabel(entry.visibility), entry.hostHandle ? `@${decode(entry.hostHandle)}` : t("admin.parties.noHost"), count("favorites", entry.favorites)].join(" · ")));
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
          el("span", "admin-meta", [`@${decode(item.handle)}`, ...(item.privateAccount ? [t("admin.users.privateAccount")] : [])].join(" · ")));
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

  /** The message of an empty list, inside the list where the entries would be. */
  function emptyItem(text) {
    return el("li", "admin-empty", text);
  }

  /** On a narrow screen the detail is below the list: bring it into view after choosing an entry. */
  function revealDetail(detail) {
    if (window.matchMedia("(max-width: 720px)").matches) detail.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderPagerFor(pager, result, go) {
    const pages = Math.max(1, Math.ceil(result.total / result.size));
    // One page needs no paging; the list shows everything.
    pager.hidden = pages <= 1 && result.page === 0;
    const previous = el("button", "admin-button", t("admin.pager.previous"));
    const next = el("button", "admin-button", t("admin.pager.next"));
    previous.type = next.type = "button";
    previous.disabled = result.page <= 0;
    next.disabled = result.page + 1 >= pages;
    previous.addEventListener("click", () => go(result.page - 1));
    next.addEventListener("click", () => go(result.page + 1));
    pager.replaceChildren(previous, el("span", null, t("admin.pager.status", {
      page: formatNumber(result.page + 1), pages: formatNumber(pages), total: formatNumber(result.total),
    })), next);
  }

  function userDetail(u) {
    const heading = el("h2", "admin-card-title", decode(u.displayName));
    const parties = el("ul", "admin-rank");
    parties.replaceChildren(...(u.hostedParties.length
      ? u.hostedParties.map((p) => el("li", null, `${decode(p.title)} · ${visibilityLabel(p.visibility)} · ${formatDateTime(p.timeStart)}`))
      : [el("li", "admin-meta", t("admin.users.noParties"))]));
    return [
      heading,
      el("p", "admin-meta", `@${decode(u.handle)}`),
      definitions([
        [t("admin.users.email"), decode(u.email) || "—"],
        [t("admin.users.account"), t(u.privateAccount ? "admin.users.private" : "admin.users.public")],
        [t("admin.users.partiesHosted"), formatNumber(u.partiesHosted)],
        [t("admin.users.partiesJoined"), formatNumber(u.partiesJoined)],
        [t("admin.users.followers"), formatNumber(u.followers)],
        [t("admin.users.following"), formatNumber(u.following)],
      ]),
      el("h3", null, t("admin.users.hostedParties")),
      parties,
    ];
  }

  function partyDetail(p) {
    return [
      el("h2", "admin-card-title", decode(p.title)),
      el("span", "admin-chip", visibilityLabel(p.visibility)),
      definitions([
        [t("admin.parties.host"), p.host ? t("admin.parties.hostName", { name: decode(p.host.displayName), handle: decode(p.host.handle) }) : "—"],
        [t("admin.parties.starts"), formatDateTime(p.timeStart)],
        [t("admin.parties.ends"), p.timeEnd ? formatDateTime(p.timeEnd) : "—"],
        [t("admin.parties.created"), formatDateTime(p.createdAt)],
        [t("admin.parties.capacity"), p.capacity ? formatNumber(p.capacity) : t("admin.parties.noLimit")],
        [t("admin.parties.guests"), formatNumber(p.guests)],
        [t("admin.parties.favorites"), formatNumber(p.favorites)],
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

  /** Shows an already translated status; null clears it. */
  function setStatus(text) {
    $("status").textContent = text ?? "";
  }

  function visibilityLabel(visibility) {
    return t(String(visibility).toUpperCase() === "PRIVATE" ? "enum.partyVisibility.PRIVATE" : "enum.partyVisibility.PUBLIC");
  }

  function formatNumber(value) {
    // A missing figure is unknown, not zero.
    return typeof value === "number" && Number.isFinite(value) ? window.partyhubFormat.number(value) : "–";
  }

  function formatDate(value) {
    return value ? window.partyhubFormat.date(`${value}T00:00:00`) : "—";
  }

  function formatDateTime(value) {
    return value ? window.partyhubFormat.dateTime(value) : "—";
  }
})();
