// Host dashboard: one request per time range (cached), charts are drawn as plain SVG.
(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const SERIES = {
    gained: { labelKey: "dashboard.series.gained", color: "var(--series-1)" },
    lost: { labelKey: "dashboard.series.lost", color: "var(--series-2)" },
    joins: { labelKey: "dashboard.series.joins", color: "var(--series-3)" },
  };
  const SINGLE_COLOR = "var(--series-1)";
  const RANGES = ["7d", "30d", "3m", "6m"];
  const t = (key, options) => window.partyhubI18n.t(key, options);
  const seriesLabel = (key) => t(SERIES[key].labelKey);

  const cache = new Map();
  let currentRange = "30d";
  let currentMetric = "timeline";
  let requestToken = 0;

  const $ = (id) => document.getElementById(id);

  document.addEventListener("DOMContentLoaded", async () => {
    await window.partyhubI18n.ready();
    if (!(await window.requireAuth())) return;
    window.partyhubI18n.onChange(() => render());

    document.querySelectorAll(".dash-range button").forEach((button) => {
      button.addEventListener("click", () => selectRange(button.dataset.range));
      button.addEventListener("keydown", onRangeKey);
    });
    $("metricSelect").addEventListener("change", (event) => {
      currentMetric = event.target.value;
      render();
    });

    let resizeTimer = null;
    let lastWidth = window.innerWidth;
    window.addEventListener("resize", () => {
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(render, 150);
    });

    selectRange(currentRange);

    // Live updates: new or lost followers and joins update the numbers without reloading the page.
    let liveTimer = null;
    window.addEventListener("partyhub:live", (event) => {
      const kind = event.detail?.kind;
      if (kind && kind !== "follows" && kind !== "attendance") return;
      clearTimeout(liveTimer);
      liveTimer = setTimeout(refreshQuietly, 800);
    });
    // Fallback while no live stream is open, and when the tab becomes visible again.
    setInterval(() => {
      if (!document.hidden && !window.partyhubLive?.connected) refreshQuietly();
    }, 60000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refreshQuietly();
    });
  });

  /** Reloads the shown range in the background; other ranges are reloaded when selected. */
  async function refreshQuietly() {
    const range = currentRange;
    try {
      const response = await window.authService.apiCall(`/api/dashboard?range=${encodeURIComponent(range)}`);
      if (!response.ok) return;
      const data = await response.json();
      cache.clear();
      cache.set(range, data);
      if (range === currentRange) render();
    } catch (error) {
      console.warn("Background refresh of the dashboard failed", error);
    }
  }

  function onRangeKey(event) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const buttons = [...document.querySelectorAll(".dash-range button")];
    const index = buttons.indexOf(event.currentTarget);
    // Arrow keys follow the visual order, which is mirrored in right-to-left languages.
    const step = ({ ArrowRight: 1, ArrowLeft: -1 }[event.key]) * (document.documentElement.dir === "rtl" ? -1 : 1);
    const next = buttons[(index + step + buttons.length) % buttons.length];
    next.focus();
    selectRange(next.dataset.range);
  }

  async function selectRange(range) {
    currentRange = range;
    document.querySelectorAll(".dash-range button").forEach((button) => {
      const active = button.dataset.range === range;
      button.setAttribute("aria-checked", String(active));
      button.tabIndex = active ? 0 : -1;
    });

    if (cache.has(range)) {
      render();
      return;
    }

    const token = ++requestToken;
    setStatus("common.ui.loading");
    try {
      const response = await window.authService.apiCall(`/api/dashboard?range=${encodeURIComponent(range)}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      cache.set(range, data);
      if (token === requestToken) {
        setStatus(null);
        render();
      }
    } catch (error) {
      console.error("Could not load dashboard", error);
      if (token === requestToken) setStatus("dashboard.page.loadFailed", true);
    }
  }

  function setStatus(key, isError = false) {
    const status = $("dashStatus");
    if (key) window.partyhubI18n.bind(status, key);
    else window.partyhubI18n.clear(status);
    status.classList.toggle("error", isError);
  }

  function render() {
    const data = cache.get(currentRange);
    if (!data) return;
    renderTiles(data);
    renderChart(data);
  }

  // ---------- helpers ----------

  // The API HTML-encodes party titles; decode them and only ever insert as text.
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

  function svg(tag, attrs = {}, text) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    if (text != null) node.textContent = text;
    return node;
  }

  const formatNumber = (n) => window.partyhubFormat.number(n);
  // The API sends percentages as 0–100.
  const formatPercent = (n) => window.partyhubFormat.percent(n / 100, { maximumFractionDigits: 1 });
  const formatDay = (iso) => window.partyhubFormat.date(`${iso}T00:00:00`, { day: "numeric", month: "short" });

  // Draw at the real container width so text stays at its intended pixel size on phones.
  /** Width of an axis label in pixels, measured with the chart's font (12px, see dashboard.css). */
  const measure = document.createElement("canvas").getContext("2d");
  function textWidth(text) {
    measure.font = `12px ${getComputedStyle(document.body).fontFamily}`;
    return measure.measureText(text).width;
  }

  function chartWidth() {
    return Math.max(280, Math.round($("chart").clientWidth || 640));
  }

  function niceMax(value) {
    if (value <= 4) return 4;
    const magnitude = 10 ** Math.floor(Math.log10(value));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => value / s <= 4) ?? 10 * magnitude;
    return Math.ceil(value / step) * step;
  }

  // ---------- tiles ----------

  function renderTiles(data) {
    const tiles = [
      { label: t("dashboard.tiles.partiesCreated"), value: formatNumber(data.partiesCreated) },
      { label: t("dashboard.series.gained"), value: formatNumber(data.followersGained) },
      { label: t("dashboard.series.lost"), value: formatNumber(data.followersLost) },
      { label: t("dashboard.tiles.joins"), value: formatNumber(data.joins) },
      {
        label: t("dashboard.tiles.averageCapacity"),
        value: data.capacity.averagePercent == null ? "–" : formatPercent(data.capacity.averagePercent),
        hint: data.capacity.averagePercent == null ? t("dashboard.tiles.noGuestLimit") : null,
      },
      data.topParty
        ? {
            label: t("dashboard.tiles.topParty"),
            value: decode(data.topParty.title),
            small: true,
            hint: t("dashboard.tiles.topPartyHint", {
              guests: t("dashboard.tiles.guests", { count: data.topParty.guests, amount: formatNumber(data.topParty.guests) }),
              favorites: t("dashboard.tiles.favorites", { count: data.topParty.favorites, amount: formatNumber(data.topParty.favorites) }),
            }),
          }
        : { label: t("dashboard.tiles.topParty"), value: "–", hint: t("dashboard.tiles.noParty") },
    ];

    const container = $("dashTiles");
    container.replaceChildren(
      ...tiles.map((tile) => {
        const node = el("article", "dash-tile");
        node.append(el("div", "dash-tile-label", tile.label));
        node.append(el("div", `dash-tile-value${tile.small ? " small" : ""}`, tile.value));
        if (tile.hint) node.append(el("div", "dash-tile-hint", tile.hint));
        return node;
      })
    );
  }

  // ---------- chart dispatch ----------

  function renderChart(data) {
    const period = RANGES.includes(data.range) ? t(`dashboard.range.${data.range}`) : data.range;
    hideTooltip();
    $("chartLegend").replaceChildren();
    $("chart").replaceChildren();
    $("chartTable").replaceChildren();

    switch (currentMetric) {
      case "timeline":
        setTitle(t("dashboard.charts.timeline"),
          t(data.timeline.bucket === "WEEK" ? "dashboard.charts.timelineSubWeek" : "dashboard.charts.timelineSubDay", { period }));
        return lineChart(data.timeline);
      case "visibility":
        setTitle(t("dashboard.charts.visibility"), t("dashboard.charts.visibilitySub", { period }));
        return groupedBars(
          [t("dashboard.charts.parties"), t("dashboard.series.joins")],
          [
            { key: "public", label: t("enum.partyVisibility.PUBLIC"), color: "var(--series-1)", values: [data.visibility.publicParties.parties, data.visibility.publicParties.joins] },
            { key: "private", label: t("enum.partyVisibility.PRIVATE"), color: "var(--series-2)", values: [data.visibility.privateParties.parties, data.visibility.privateParties.joins] },
          ]
        );
      case "invitations": {
        const inv = data.invitations;
        setTitle(t("dashboard.charts.invitations"), t("dashboard.charts.invitationsSub", { period }));
        return horizontalBars(
          [
            { label: t("enum.invitationStatus.ACCEPTED"), value: inv.accepted },
            { label: t("enum.invitationStatus.DECLINED"), value: inv.declined },
            { label: t("enum.invitationStatus.PENDING"), value: inv.pending },
          ],
          { format: formatNumber, emptyText: t("dashboard.charts.invitationsEmpty") }
        );
      }
      case "capacity":
        setTitle(t("dashboard.charts.capacity"), t("dashboard.charts.capacitySub", { period }));
        return horizontalBars(
          data.capacity.parties.map((p) => ({
            label: decode(p.title),
            value: p.percent,
            detail: t("dashboard.charts.guestsOfLimit", { count: p.maxPeople, guests: formatNumber(p.guests), max: formatNumber(p.maxPeople) }),
            // Next to the bar: "75% (6/8)", so the percentage can be checked at a glance.
            short: `${formatNumber(p.guests)}/${formatNumber(p.maxPeople)}`,
          })),
          { format: formatPercent, max: 100, emptyText: t("dashboard.charts.capacityEmpty") }
        );
      case "gender":
        setTitle(t("dashboard.charts.gender"), t("dashboard.charts.guestsSub", { period }));
        return distributionChart(data.gender, (key) => (window.partyhubI18n.exists(`enum.gender.${key}`) ? t(`enum.gender.${key}`) : key));
      case "age":
        setTitle(t("dashboard.charts.age"), t("dashboard.charts.guestsSub", { period }));
        return distributionChart(data.age, (key) => key);
      default:
        return null;
    }
  }

  function setTitle(title, subtitle) {
    $("chartTitle").textContent = title;
    $("chartSub").textContent = subtitle;
  }

  function showEmpty(text) {
    $("chart").replaceChildren(el("p", "dash-empty", text));
  }

  function renderTable(headers, rows) {
    const table = el("table");
    const head = el("tr");
    headers.forEach((h) => head.append(el("th", null, h)));
    table.append(head);
    rows.forEach((row) => {
      const tr = el("tr");
      row.forEach((cell) => tr.append(el("td", null, cell)));
      table.append(tr);
    });
    $("chartTable").replaceChildren(table);
  }

  function renderLegend(items) {
    $("chartLegend").replaceChildren(
      ...items.map((item) => {
        const span = el("span");
        const swatch = el("i");
        swatch.style.background = item.color;
        span.append(swatch, document.createTextNode(item.label));
        if (item.total != null) span.append(el("strong", "dash-legend-total", item.total));
        return span;
      })
    );
  }

  // ---------- tooltip ----------

  function showTooltip(event, title, rows) {
    const tooltip = $("chartTooltip");
    const card = tooltip.parentElement.getBoundingClientRect();
    tooltip.replaceChildren(el("strong", null, title));
    rows.forEach((row) => {
      const line = el("div", "row");
      if (row.color) {
        const swatch = el("i");
        swatch.style.background = row.color;
        line.append(swatch);
      }
      line.append(document.createTextNode(t("dashboard.charts.tooltipRow", { label: row.label, value: row.value })));
      tooltip.append(line);
    });
    tooltip.hidden = false;
    const x = Math.min(event.clientX - card.left + 12, card.width - tooltip.offsetWidth - 8);
    const y = event.clientY - card.top - tooltip.offsetHeight - 12;
    tooltip.style.left = `${Math.max(8, x)}px`;
    tooltip.style.top = `${Math.max(8, y)}px`;
  }

  function hideTooltip() {
    $("chartTooltip").hidden = true;
  }

  // ---------- line chart (timeline) ----------

  function lineChart(timeline) {
    const points = timeline.points;
    const keys = [
      ["gained", "followersGained"],
      ["lost", "followersLost"],
      ["joins", "joins"],
    ];
    // The legend carries each line's total for the range, the same numbers as the tiles above.
    renderLegend(keys.map(([key, field]) => ({ label: seriesLabel(key), color: SERIES[key].color,
      total: formatNumber(points.reduce((sum, p) => sum + (Number(p[field]) || 0), 0)) })));
    renderTable(
      [t(timeline.bucket === "WEEK" ? "dashboard.charts.weekOf" : "dashboard.charts.day"),
        seriesLabel("gained"), seriesLabel("lost"), seriesLabel("joins")],
      points.map((p) => [formatDay(p.start), ...[p.followersGained, p.followersLost, p.joins].map(formatNumber)])
    );

    const width = chartWidth();
    const height = 260;
    const m = { top: 12, right: 12, bottom: 28, left: 32 };
    const innerW = width - m.left - m.right;
    const innerH = height - m.top - m.bottom;
    const maxValue = niceMax(Math.max(1, ...points.flatMap((p) => keys.map(([, field]) => p[field]))));
    const x = (i) => m.left + (points.length === 1 ? innerW / 2 : (i * innerW) / (points.length - 1));
    const y = (v) => m.top + innerH - (v / maxValue) * innerH;

    const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": t("dashboard.charts.lineLabel") });

    for (let i = 0; i <= 4; i++) {
      const value = (maxValue / 4) * i;
      root.append(svg("line", { class: "grid", x1: m.left, x2: width - m.right, y1: y(value), y2: y(value) }));
      root.append(svg("text", { x: m.left - 6, y: y(value) + 4, "text-anchor": "end" }, formatNumber(Math.round(value * 10) / 10)));
    }

    // Dates under the axis: only as many as fit side by side, counted back from the newest so it is always shown.
    const labels = points.map((p) => formatDay(p.start));
    const widest = Math.max(...labels.map(textWidth));
    // 1.5 × the widest date: an edge date may be shifted by half its width towards its neighbour.
    const room = points.length === 1 ? 1 : Math.max(1, Math.floor(innerW / (widest * 1.5 + 12)) + 1);
    const labelEvery = Math.max(1, Math.ceil((points.length - 1) / Math.max(1, room - 1)));
    labels.forEach((label, i) => {
      if ((points.length - 1 - i) % labelEvery !== 0) return;
      // Keep the outermost dates inside the chart instead of centring them on the edge.
      const anchor = x(i) - widest / 2 < 0 ? "start" : x(i) + widest / 2 > width ? "end" : "middle";
      root.append(svg("text", { x: x(i), y: height - 8, "text-anchor": anchor }, label));
    });

    keys.forEach(([key, field]) => {
      const d = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p[field]).toFixed(1)}`).join(" ");
      root.append(svg("path", { d, fill: "none", stroke: SERIES[key].color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    });

    // Crosshair + hover markers on a full-size hit area.
    const crosshair = svg("line", { class: "crosshair", y1: m.top, y2: m.top + innerH, visibility: "hidden" });
    const markers = keys.map(([key]) =>
      svg("circle", { r: 4.5, fill: SERIES[key].color, stroke: "var(--dash-surface)", "stroke-width": 2, visibility: "hidden" })
    );
    root.append(crosshair, ...markers);

    const hit = svg("rect", { x: m.left, y: m.top, width: innerW, height: innerH, fill: "transparent" });
    hit.addEventListener("pointermove", (event) => {
      const box = root.getBoundingClientRect();
      const px = ((event.clientX - box.left) / box.width) * width;
      const i = Math.max(0, Math.min(points.length - 1, Math.round(((px - m.left) / innerW) * (points.length - 1))));
      const p = points[i];
      crosshair.setAttribute("x1", x(i));
      crosshair.setAttribute("x2", x(i));
      crosshair.setAttribute("visibility", "visible");
      keys.forEach(([, field], k) => {
        markers[k].setAttribute("cx", x(i));
        markers[k].setAttribute("cy", y(p[field]));
        markers[k].setAttribute("visibility", "visible");
      });
      showTooltip(
        event,
        timeline.bucket === "WEEK" ? t("dashboard.charts.weekOfDate", { date: formatDay(p.start) }) : formatDay(p.start),
        keys.map(([key, field]) => ({ label: seriesLabel(key), value: formatNumber(p[field]), color: SERIES[key].color }))
      );
    });
    hit.addEventListener("pointerleave", () => {
      crosshair.setAttribute("visibility", "hidden");
      markers.forEach((marker) => marker.setAttribute("visibility", "hidden"));
      hideTooltip();
    });
    root.append(hit);

    $("chart").append(root);
  }

  // ---------- horizontal bars (single series) ----------

  function horizontalBars(rows, { format, max, emptyText }) {
    renderTable(["", t("dashboard.charts.value")], rows.map((r) => [r.label,
      r.detail ? t("dashboard.charts.valueWithDetail", { value: format(r.value), detail: r.detail }) : format(r.value)]));
    if (!rows.length) return showEmpty(emptyText);
    if (rows.every((r) => !r.value) && emptyText) return showEmpty(emptyText);

    const width = chartWidth();
    const rowH = 34;
    const labelW = Math.min(160, Math.round(width * 0.34));
    const valueW = rows.some((r) => r.short) ? 104 : 64;
    const height = rows.length * rowH + 8;
    const scaleMax = Math.max(max ?? 0, niceMax(Math.max(1, ...rows.map((r) => r.value))));
    const barMax = width - labelW - valueW;

    const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": $("chartTitle").textContent });
    rows.forEach((row, i) => {
      const top = 4 + i * rowH;
      const maxChars = Math.floor(labelW / 7);
      const label = row.label.length > maxChars ? `${row.label.slice(0, maxChars - 1)}…` : row.label;
      root.append(svg("text", { x: 0, y: top + rowH / 2 + 4 }, label));
      const w = Math.max(row.value > 0 ? 4 : 0, (row.value / scaleMax) * barMax);
      const bar = svg("rect", { x: labelW, y: top + 7, width: w, height: rowH - 14, rx: 4, fill: SINGLE_COLOR });
      root.append(bar);
      root.append(svg("text", { class: "value-label", x: labelW + w + 6, y: top + rowH / 2 + 4 },
        row.short ? `${format(row.value)} (${row.short})` : format(row.value)));

      const hit = svg("rect", { x: 0, y: top, width, height: rowH, fill: "transparent" });
      hit.addEventListener("pointermove", (event) =>
        showTooltip(event, row.label, [{ label: t("dashboard.charts.value"), value: format(row.value) },
          ...(row.detail ? [{ label: t("dashboard.charts.guests"), value: row.detail }] : [])])
      );
      hit.addEventListener("pointerleave", hideTooltip);
      root.append(hit);
    });
    $("chart").append(root);
  }

  // ---------- grouped vertical bars (visibility) ----------

  function groupedBars(groups, series) {
    renderLegend(series);
    renderTable(["", ...series.map((s) => s.label)], groups.map((g, gi) => [g, ...series.map((s) => formatNumber(s.values[gi]))]));

    const width = chartWidth();
    const height = 240;
    const m = { top: 20, right: 12, bottom: 28, left: 32 };
    const innerW = width - m.left - m.right;
    const innerH = height - m.top - m.bottom;
    const maxValue = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
    const y = (v) => m.top + innerH - (v / maxValue) * innerH;
    const groupW = innerW / groups.length;
    const barW = Math.min(56, (groupW * 0.6) / series.length);

    const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": t("dashboard.charts.barLabel") });
    for (let i = 0; i <= 4; i++) {
      const value = (maxValue / 4) * i;
      root.append(svg("line", { class: "grid", x1: m.left, x2: width - m.right, y1: y(value), y2: y(value) }));
      root.append(svg("text", { x: m.left - 6, y: y(value) + 4, "text-anchor": "end" }, formatNumber(value)));
    }

    groups.forEach((group, gi) => {
      const center = m.left + groupW * gi + groupW / 2;
      root.append(svg("text", { x: center, y: height - 8, "text-anchor": "middle" }, group));
      const start = center - (series.length * barW + (series.length - 1) * 2) / 2;
      series.forEach((s, si) => {
        const value = s.values[gi];
        const bx = start + si * (barW + 2);
        const top = y(value);
        const h = m.top + innerH - top;
        if (h > 0) {
          // Rounded top, square baseline.
          const r = Math.min(4, h, barW / 2);
          const d = `M${bx},${top + h} V${top + r} Q${bx},${top} ${bx + r},${top} H${bx + barW - r} Q${bx + barW},${top} ${bx + barW},${top + r} V${top + h} Z`;
          root.append(svg("path", { d, fill: s.color }));
        }
        root.append(svg("text", { class: "value-label", x: bx + barW / 2, y: top - 6, "text-anchor": "middle" }, formatNumber(value)));
        const hit = svg("rect", { x: bx - 4, y: m.top, width: barW + 8, height: innerH, fill: "transparent" });
        hit.addEventListener("pointermove", (event) => showTooltip(event, t("dashboard.charts.seriesGroup", { series: s.label, group }),
          [{ label: group, value: formatNumber(value), color: s.color }]));
        hit.addEventListener("pointerleave", hideTooltip);
        root.append(hit);
      });
    });
    $("chart").append(root);
  }

  // ---------- distributions (gender, age) ----------

  function distributionChart(distribution, labelFor) {
    if (distribution.withheld) {
      renderTable(["", t("dashboard.charts.value")], [[t("dashboard.charts.sharedBy"), formatNumber(distribution.sampleSize)]]);
      return showEmpty(t("dashboard.charts.notEnoughData", {
        shared: formatNumber(distribution.sampleSize),
        minimum: formatNumber(distribution.minimumSampleSize),
        count: distribution.minimumSampleSize,
      }));
    }
    $("chartSub").textContent = t("dashboard.charts.basedOn", {
      subtitle: $("chartSub").textContent, count: distribution.sampleSize, amount: formatNumber(distribution.sampleSize),
    });
    horizontalBars(
      Object.entries(distribution.percentages).map(([key, value]) => ({ label: labelFor(key), value })),
      { format: formatPercent, max: 100, emptyText: "" }
    );
  }
})();
