(() => {
  const panel = document.querySelector("[data-onboarding]");
  if (!panel) return;

  const page = panel.dataset.onboarding;
  const dates = ["all", "today", "weekend"];
  let accountKey;
  let state;
  let partyLoaded = false;
  let hostStep;
  const keyPrefix = "partyhub:onboarding:v1:";

  function readProgress() {
    try {
      return JSON.parse(localStorage.getItem(accountKey)) ?? { step: "choose" };
    } catch {
      return { step: "choose" };
    }
  }

  function update(progress, focus = false) {
    state = progress;
    try {
      localStorage.setItem(accountKey, JSON.stringify(state));
    } catch {
      // Keep the guide usable in this tab when storage is unavailable.
    }
    render(focus);
  }

  function render(focus = false) {
    if (!state) return;
    panel.replaceChildren();
    panel.hidden = true;

    const actions = document.createElement("div");
    actions.className = "onboarding-actions";

    function show(title, description) {
      const heading = document.createElement("h2");
      heading.textContent = title;
      heading.tabIndex = -1;
      const hint = document.createElement("p");
      hint.textContent = description;
      panel.append(heading, hint, actions);
      panel.hidden = false;
      if (focus) heading.focus();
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
      button("Skip setup", () => update({ step: "paused", resume: state }, true));
    }

    if (state.step === "paused") {
      if (page === "home") {
        panel.append(actions);
        panel.hidden = false;
        button("Resume setup", () => {
          update(state.resume ?? { step: "choose" }, true);
          restoreDate();
        });
        if (focus) actions.firstElementChild.focus();
      } else if (focus) {
        document.querySelector(page === "party" ? ".party-title" : "#stepTitle")
          ?.focus({ preventScroll: true });
      }
      return;
    }

    if (state.step === "done") {
      if (page !== "home" && page !== "list" && !focus) return;
      show(state.message, "You’re ready to keep exploring PartyHub.");
      button("Finish setup", () => {
        update({ step: "finished" });
        const target = document.querySelector("#homePartySearch, #favoritePartyBtn, #stepTitle, .create-party-btn");
        target?.focus({ preventScroll: true });
      }, true);
      return;
    }

    if (page === "home") {
      if (state.step === "choose") {
        show("What would you like to do first?", "Find an event you’d like to attend or get your own party ready to share.");
        button("Find a party", () => update({ step: "date" }, true), true);
        button("Host a party", () => {
          update({ step: "host" });
          location.assign("/addParty/addParty.html");
        });
      } else if (state.step === "date" || state.step === "browse") {
        const choosing = state.step === "date";
        show(choosing ? "1 of 3 · Choose when to go" : "2 of 3 · Open a party",
          choosing ? "Pick a date range to see parties on the map." :
            "Pick a pin and open its party details. If nothing matches, try another date.");
        document.querySelectorAll(".map-dates [data-date]").forEach(filter => {
          const control = button(filter.textContent.trim(), () => filter.click());
          control.setAttribute("aria-pressed", String(state.date === filter.dataset.date));
        });
        if (!choosing) {
          link("Go to the map", "#map", true);
          link("Browse the party list", "/listPartys/listPartys.html");
        }
      } else if (state.step === "host") {
        show("Ready to host?", "Continue to the party wizard or open a draft you saved.");
        link("Create a party", "/addParty/addParty.html", true);
        link("Open drafts", "/partyDrafts/partyDrafts.html");
      }
    } else if (page === "party" && partyLoaded && state.step === "browse") {
      show("3 of 3 · Save or join this party", "Save it to your favorites for later, or join if you’re going.");
      link("Go to Save", "#favoritePartyBtn", true);
      link("Find another party", "/index.html");
    } else if (page === "host" && hostStep && state.step === "host") {
      const hints = [
        "Give your party a name, choose a time and set the address.",
        "Choose who can discover the party. For private invitations, both people must follow each other.",
        "Set the details guests need, then continue.",
        "Add anything guests should bring, or continue to the map.",
        "Check the pin and select Create party to publish."
      ];
      show(`Host your first party · ${hostStep} of 5`, hints[hostStep - 1]);
    }
    if (!panel.hidden) skip();
  }

  let restoringDate = false;
  document.addEventListener("click", event => {
    const filter = event.target.closest(".map-dates [data-date]");
    if (restoringDate || !filter || !dates.includes(filter.dataset.date)) return;
    if (state?.step === "date" || state?.step === "browse") {
      const focus = panel.contains(document.activeElement);
      update({ step: "browse", date: filter.dataset.date }, focus);
    }
  });

  window.partyOnboarding = {
    openedParty() {
      partyLoaded = true;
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
