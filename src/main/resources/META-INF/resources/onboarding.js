(() => {
  const panel = document.querySelector("[data-onboarding]");
  if (!panel) return;

  const page = panel.dataset.onboarding;
  const dialog = page === "home" ? panel : null;
  const resumeButton = document.getElementById("resumeOnboarding");
  const dates = ["all", "today", "weekend"];
  let accountKey;
  let state;
  let partyLoaded = false;
  let hostStep;
  let parties;
  let parsePartyStart;
  const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  const interests = {
    "Live music": /\b(live music|live band|concert|gig|acoustic|konzert)\b/i,
    "DJ nights": /\b(dj|techno|house music|rave|club night)\b/i,
    "Meetups": /\b(meetup|meet-up|board games?|quiz|stammtisch|spielt?abend)\b/i
  };
  const keyPrefix = "partyhub:onboarding:v1:";

  function readProgress() {
    try {
      return JSON.parse(localStorage.getItem(accountKey)) ?? { step: "choose" };
    } catch {
      return { step: "choose" };
    }
  }

  function persist(progress) {
    state = progress;
    try {
      localStorage.setItem(accountKey, JSON.stringify(state));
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
      setResultMessage("Loading parties…");
      return;
    }
    if (parties === null) {
      setResultMessage("Could not load parties. Reload to try again.");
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
      setResultMessage("No matching parties. Try another date or edit your interests.");
      return;
    }
    for (const party of visible) {
      const row = document.createElement("li");
      const summary = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = party.title || "Party";
      summary.append(title);
      const location = party.location?.address || party.location_address;
      const start = parsePartyStart?.(party);
      const details = [start ? dateLabel.format(start) : "", location].filter(Boolean).join(" · ");
      if (details) {
        const metadata = document.createElement("small");
        metadata.textContent = details;
        summary.append(metadata);
      }
      const link = document.createElement("a");
      link.href = `/advancedPartyInfos/advancedPartyInfos.html?id=${encodeURIComponent(String(party.id))}`;
      link.textContent = "View party";
      link.setAttribute("aria-label", `View ${title.textContent}`);
      row.append(summary, link);
      results.append(row);
    }
  }

  function render(focus = false) {
    if (!state) return;
    panel.replaceChildren();
    panel.hidden = true;
    if (resumeButton) resumeButton.hidden = state.step !== "paused";
    if (dialog?.open && ["paused", "finished"].includes(state.step)) dialog.close();
    panel.dataset.step = state.step;

    const actions = document.createElement("div");
    actions.className = "onboarding-actions";

    function show(title, progress) {
      if (page === "home") {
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
      panel.append(heading, actions);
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

    function skip() {
      const control = button("Skip setup", () => update({ step: "paused", resume: state }, true));
      control.className = "onboarding-skip";
      panel.append(control);
    }

    if (state.step === "paused") {
      if (dialog) {
        if (focus) resumeButton?.focus({ preventScroll: true });
      } else if (focus) {
        document.querySelector(page === "party" ? ".party-title" : "#stepTitle")
          ?.focus({ preventScroll: true });
      }
      return;
    }

    if (state.step === "done") {
      if (page !== "home" && page !== "list" && !focus) return;
      show(state.message);
      button("Finish setup", () => {
        update({ step: "finished" });
        const target = document.querySelector("#homePartySearch, #favoritePartyBtn, #stepTitle, .create-party-btn");
        target?.focus({ preventScroll: true });
      }, true);
      return;
    }

    if (page === "home") {
      if (state.step === "choose") {
        show("Get started");
        button("Find a party", () => update({ step: "interests" }, true), true);
        button("Host a party", () => {
          update({ step: "host" });
          location.assign("/addParty/addParty.html");
        });
      } else if (state.step === "interests" || state.step === "date") {
        show("What are you into?", "Find a party · 1 of 3");
        const selected = new Set(state.interests || []);
        for (const name of Object.keys(interests)) {
          const control = button(name, () => {
            if (selected.has(name)) selected.delete(name);
            else selected.add(name);
            persist({ ...state, interests: [...selected] });
            control.setAttribute("aria-pressed", String(selected.has(name)));
          });
          control.setAttribute("aria-pressed", String(selected.has(name)));
        }
        button("Show parties", () => {
          update({ step: "browse", interests: [...selected], date: state.date || "all" }, true);
          restoreDate();
        }, true);
      } else if (state.step === "browse") {
        show(state.interests?.length ? "For you" : "Upcoming parties", "Find a party · 2 of 3");
        document.querySelectorAll(".map-dates [data-date]").forEach(filter => {
          const control = button(filter.textContent.trim(), () => filter.click());
          control.setAttribute("aria-pressed", String((state.date || "all") === filter.dataset.date));
        });
        const results = document.createElement("ul");
        results.className = "onboarding-results";
        results.setAttribute("aria-live", "polite");
        actions.append(results);
        renderResults();
        button("Edit interests", () => update({ ...state, step: "interests" }, true));
        button("See map", () => {
          update({ step: "paused", resume: state, viaMap: true });
          const map = document.getElementById("map");
          map?.focus();
          map?.scrollIntoView({ block: "nearest" });
        });
      } else if (state.step === "host") {
        show("Host a party");
        link("Create a party", "/addParty/addParty.html", true);
        link("Open drafts", "/partyDrafts/partyDrafts.html");
      }
    } else if (page === "party" && partyLoaded && state.step === "browse") {
      show("Save or join", "Find a party · 3 of 3");
      link("Go to Save", "#favoritePartyBtn", true);
      link("Go to Join", "#joinPartyBtn");
      link("Back to parties", "/index.html");
    } else if (page === "host" && hostStep && state.step === "host") {
      show(`Host a party · ${hostStep} of 5`);
    }
    if (!panel.hidden) skip();
  }

  resumeButton?.addEventListener("click", () => {
    update(state.resume ?? { step: "choose" }, true);
    restoreDate();
  });

  dialog?.addEventListener("cancel", event => {
    event.preventDefault();
    update({ step: "paused", resume: state }, true);
  });

  let restoringDate = false;
  document.addEventListener("click", event => {
    const filter = event.target.closest(".map-dates [data-date]");
    if (restoringDate || !filter || !dates.includes(filter.dataset.date)) return;
    if (state?.step === "browse") {
      const focus = panel.contains(document.activeElement);
      update({ ...state, date: filter.dataset.date }, focus);
    }
  });

  window.partyOnboarding = {
    setParties(matches, parseStart) {
      parties = matches;
      parsePartyStart = parseStart;
      renderResults();
    },
    openedParty() {
      partyLoaded = true;
      if (state?.step === "paused" && state.viaMap) persist(state.resume);
      render();
    },
    hostStep(step) {
      hostStep = step;
      render();
    },
    complete(action) {
      if (!state || keyPrefix + window.authService.getCurrentUserId() !== accountKey) return;
      if (action === "publish" && state.step === "host") {
        update({ step: "done", message: "Your first party is published." }, true);
      } else if (state.step === "browse" && partyLoaded && ["save", "join"].includes(action)) {
        const message = action === "save" ? "Party saved to your favorites." : "You’ve joined the party.";
        update({ step: "done", message }, true);
      }
    }
  };

  function restoreDate() {
    if (page !== "home" || state.step !== "browse" || !dates.includes(state.date)) return;
    restoringDate = true;
    document.querySelector(`.map-dates [data-date="${state.date}"]`)?.click();
    restoringDate = false;
  }

  async function initialize() {
    try {
      if (!await window.authService?.init()) return;
      const userId = window.authService.getCurrentUserId();
      if (userId == null) return;
      accountKey = keyPrefix + userId;
      state = readProgress();
      if (partyLoaded && state.step === "paused" && state.viaMap) persist(state.resume);
      render();
      restoreDate();
    } catch {
      // Discovery and party actions remain available if setup cannot load.
    }
  }

  document.addEventListener("DOMContentLoaded", initialize);
  window.addEventListener("pageshow", event => {
    if (event.persisted && accountKey) {
      state = readProgress();
      render();
      restoreDate();
    }
  });
})();
