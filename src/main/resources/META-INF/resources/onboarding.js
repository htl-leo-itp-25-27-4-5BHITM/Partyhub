(() => {
  const panel = document.querySelector("[data-onboarding]");
  if (!panel) return;

  const page = panel.dataset.onboarding;
  const dialog = page === "home" ? panel : null;
  let state;
  let partyLoaded = false;
  let hostStep;
  let parties;
  let parsePartyStart;
  const t = (key, options) => window.partyhubI18n?.t(key, options) ?? key;
  const dateLabel = start => window.partyhubFormat.dateTime(start, { weekday: "short", hour: "numeric", minute: "2-digit" });
  // Interest ids (stored in the session progress) with their label keys and matching patterns.
  // The patterns match party text, which is user content in any language.
  const interests = {
    liveMusic: /\b(live music|live band|concert|gig|acoustic|konzert)\b/i,
    djNights: /\b(dj|techno|house music|rave|club night)\b/i,
    meetups: /\b(meetup|meet-up|board games?|quiz|stammtisch|spielt?abend)\b/i
  };
  const progressKey = "partyhub:onboarding:active";
  let accountId;

  function readProgress() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(progressKey));
      return saved?.accountId === accountId ? saved.progress : null;
    } catch {
      return null;
    }
  }

  function persist(progress) {
    state = progress;
    try {
      sessionStorage.setItem(progressKey, JSON.stringify({ accountId, progress: state }));
    } catch {
      // Keep the guide usable in this tab when storage is unavailable.
    }
  }

  function update(progress, focus = false) {
    persist(progress);
    render(focus);
  }

  function renderResults() {
    const results = panel.querySelector(".onboarding-results");
    if (!results) return;
    function setResultMessage(message) {
      delete results.dataset.ids;
      const row = document.createElement("li");
      row.textContent = message;
      results.replaceChildren(row);
    }
    if (parties === undefined) {
      setResultMessage(t("onboarding.results.loading"));
      return;
    }
    if (parties === null) {
      setResultMessage(t("onboarding.results.failed"));
      return;
    }
    const selected = (state.interests || []).filter(name => Object.hasOwn(interests, name));
    const matches = parties.filter(party => party.id != null && (!selected.length ||
      selected.some(name => interests[name].test([party.title, party.theme, party.description].join(" ")))));
    const visible = matches.slice(0, 3);
    const ids = JSON.stringify(visible.map(party => String(party.id)));
    if (results.dataset.ids === ids) return;
    results.dataset.ids = ids;
    results.replaceChildren();
    if (!visible.length) {
      setResultMessage(t("onboarding.results.empty"));
      return;
    }
    for (const party of visible) {
      const row = document.createElement("li");
      const summary = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = party.title || t("onboarding.results.untitled");
      summary.append(title);
      const location = party.location?.address || party.location_address;
      const start = parsePartyStart?.(party);
      const details = [start ? dateLabel(start) : "", location].filter(Boolean).join(" · ");
      if (details) {
        const metadata = document.createElement("small");
        metadata.textContent = details;
        summary.append(metadata);
      }
      const link = document.createElement("a");
      link.href = `/advancedPartyInfos/advancedPartyInfos.html?id=${encodeURIComponent(String(party.id))}`;
      link.textContent = t("onboarding.results.view");
      link.setAttribute("aria-label", t("onboarding.results.viewNamed", { party: title.textContent }));
      row.append(summary, link);
      results.append(row);
    }
  }

  function render(focus = false) {
    if (!state) return;
    panel.replaceChildren();
    panel.hidden = true;
    if (dialog?.open && ["paused", "finished"].includes(state.step)) dialog.close();
    panel.dataset.step = state.step;

    const actions = document.createElement("div");
    actions.className = "onboarding-actions";
    const footer = document.createElement("div");
    footer.className = "onboarding-actions onboarding-footer";

    function show(title, progress) {
      if (dialog && ["browse", "interests", "date"].includes(state.step)) {
        const reviewingParties = state.step === "browse";
        const back = document.createElement("button");
        back.type = "button";
        back.className = "onboarding-back";
        back.setAttribute("aria-label", t(reviewingParties ? "onboarding.backToInterests" : "onboarding.backToStart"));
        const chevron = document.createElement("span");
        chevron.setAttribute("aria-hidden", "true");
        chevron.textContent = "‹";
        back.append(chevron);
        back.addEventListener("click", () =>
          update({ ...state, step: reviewingParties ? "interests" : "choose" }, true));
        panel.append(back);
      } else if (page === "home") {
        const logo = document.createElement("img");
        logo.className = "onboarding-logo";
        logo.src = "/images/logo-transparent.png";
        logo.alt = "PartyHub";
        logo.width = 46;
        logo.height = 46;
        panel.append(logo);
      }
      if (progress) {
        const status = document.createElement("p");
        status.className = "onboarding-progress";
        status.textContent = progress;
        panel.append(status);
      }
      const heading = document.createElement("h2");
      heading.textContent = title;
      heading.tabIndex = -1;
      panel.append(heading, actions, footer);
      panel.hidden = false;
      if (dialog && !dialog.open) dialog.showModal();
      if (focus || dialog) heading.focus();
    }

    function button(label, run, primary = false) {
      const control = document.createElement("button");
      control.type = "button";
      control.textContent = label;
      if (primary) control.className = "onboarding-primary";
      control.addEventListener("click", run);
      actions.append(control);
      return control;
    }

    function link(label, href, primary = false) {
      const control = document.createElement("a");
      control.href = href;
      control.textContent = label;
      if (primary) control.className = "onboarding-primary";
      actions.append(control);
      return control;
    }

    function forward(label, run) {
      const control = button(label, run, true);
      footer.append(control);
    }

    function skip() {
      const control = button(t("onboarding.skip"), dismiss);
      control.className = "onboarding-skip";
      footer.prepend(control);
    }

    if (state.step === "paused") return;

    if (state.step === "done") {
      if (page !== "home" && page !== "list" && !focus) return;
      show(t(state.messageKey || "onboarding.done.generic"));
      forward(t("onboarding.done.button"), dismiss);
      return;
    }

    if (page === "home") {
      if (state.step === "choose") {
        show(t("onboarding.choose.title"));
        button(t("onboarding.choose.find"), () => update({ ...state, step: "interests" }, true), true);
        button(t("onboarding.choose.host"), () => {
          update({ step: "host" });
          location.assign("/addParty/addParty.html");
        });
      } else if (state.step === "interests" || state.step === "date") {
        show(t("onboarding.interests.title"), t("onboarding.findProgress", { step: 1, total: 3 }));
        const selected = new Set(state.interests || []);
        for (const name of Object.keys(interests)) {
          const control = button(t(`onboarding.interests.${name}`), () => {
            if (selected.has(name)) selected.delete(name);
            else selected.add(name);
            persist({ ...state, interests: [...selected] });
            control.setAttribute("aria-pressed", String(selected.has(name)));
          });
          control.setAttribute("aria-pressed", String(selected.has(name)));
        }
        forward(t("onboarding.interests.show"), () => {
          update({ step: "browse", interests: [...selected] }, true);
        });
      } else if (state.step === "browse") {
        show(t(state.interests?.length ? "onboarding.browse.forYou" : "onboarding.browse.upcoming"),
          t("onboarding.findProgress", { step: 2, total: 3 }));
        const results = document.createElement("ul");
        results.className = "onboarding-results";
        results.setAttribute("aria-live", "polite");
        actions.append(results);
        renderResults();
        forward(t("onboarding.done.button"), dismiss);
      } else if (state.step === "host") {
        show(t("onboarding.host.title"));
        link(t("onboarding.host.create"), "/addParty/addParty.html", true);
        link(t("onboarding.host.drafts"), "/partyDrafts/partyDrafts.html");
      }
    } else if (page === "party" && partyLoaded && state.step === "browse") {
      show(t("onboarding.party.title"), t("onboarding.findProgress", { step: 3, total: 3 }));
      link(t("onboarding.party.save"), "#favoritePartyBtn", true);
      link(t("onboarding.party.join"), "#joinPartyBtn");
      link(t("onboarding.party.back"), "/index.html");
    } else if (page === "host" && hostStep && state.step === "host") {
      show(t("onboarding.hostProgress", { step: hostStep, total: 5 }));
    }
    if (!panel.hidden && !(dialog && state.step === "browse")) skip();
  }

  function dismiss() {
    update({ step: "finished" });
    document.querySelector("#homePartySearch, #favoritePartyBtn, #stepTitle, .create-party-btn")
      ?.focus({ preventScroll: true });
  }

  dialog?.addEventListener("cancel", event => {
    event.preventDefault();
    dismiss();
  });

  window.partyOnboarding = {
    setParties(matches, parseStart) {
      parties = matches;
      parsePartyStart = parseStart;
      renderResults();
    },
    openedParty() {
      partyLoaded = true;
      render();
    },
    hostStep(step) {
      hostStep = step;
      render();
    },
    complete(action) {
      if (!state || String(window.authService.getCurrentUserId()) !== accountId) return;
      if (action === "publish" && state.step === "host") {
        update({ step: "done", messageKey: "onboarding.done.published" }, true);
      } else if (state.step === "browse" && partyLoaded && ["save", "join"].includes(action)) {
        const messageKey = action === "save" ? "onboarding.done.saved" : "onboarding.done.joined";
        update({ step: "done", messageKey }, true);
      }
    }
  };

  async function initialize() {
    try {
      if (!await window.authService?.init()) return;
      await window.partyhubI18n?.ready();
      window.partyhubI18n?.onChange(() => render());
      const userId = window.authService.getCurrentUserId();
      if (userId == null) return;
      accountId = String(userId);
      state = readProgress();
      if (!state && dialog) {
        const response = await window.authService.apiCall("/api/users/me/onboarding/start", { method: "POST" });
        if (response.ok && (await response.json()).started === true) {
          persist({ step: "choose" });
        }
      }
      render();
    } catch {
      // Discovery and party actions remain available if setup cannot load.
    }
  }

  document.addEventListener("DOMContentLoaded", initialize);
  window.addEventListener("pageshow", event => {
    if (event.persisted && accountId) {
      state = readProgress();
      render();
    }
  });
})();
