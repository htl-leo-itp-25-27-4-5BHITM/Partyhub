/**
 * Shared "Report" dialog for users, parties and photos.
 *
 *   const result = await window.openReportDialog({ targetType: "USER", targetId: 7, targetName: "@mia", offerBlock: true });
 *   // result: { status: "REPORTED" | "ALREADY_REPORTED" | null, block: boolean }
 *
 * Categories come from the server so the dialog never offers one the backend rejects. All text is inserted
 * with textContent. The dialog never blocks anyone itself: it only reports the user's choice to the caller.
 */
(function () {
  const MAX_TEXT = 500;
  const TITLES = { USER: "Report user", PARTY: "Report party", MEDIA: "Report photo" };
  let categoriesPromise = null;

  function loadCategories() {
    if (!categoriesPromise) {
      categoriesPromise = window.authService.apiCall("/api/reports/categories", { authRequired: true })
        .then((response) => {
          if (!response.ok) throw new Error("Could not load report reasons.");
          return response.json();
        })
        .catch((error) => {
          categoriesPromise = null;
          throw error;
        });
    }
    return categoriesPromise;
  }

  function el(tag, attributes = {}, text) {
    const node = document.createElement(tag);
    Object.entries(attributes).forEach(([key, value]) => {
      if (key === "className") node.className = value;
      else node.setAttribute(key, value);
    });
    if (text != null) node.textContent = text;
    return node;
  }

  window.openReportDialog = async function ({ targetType, targetId, targetName, offerBlock = false }) {
    let categories;
    try {
      categories = (await loadCategories())[targetType] || [];
    } catch (error) {
      window.alert(error.message);
      return { status: null, block: false };
    }

    return new Promise((resolve) => {
      const opener = document.activeElement;
      const dialog = el("dialog", { className: "report-dialog", "aria-labelledby": "reportDialogTitle" });
      const form = el("form", { className: "report-form", novalidate: "" });
      const title = el("h2", { id: "reportDialogTitle", className: "report-title" }, TITLES[targetType] || "Report");
      const subject = el("p", { className: "report-subject" }, targetName || "");
      const note = el("p", { className: "report-note" },
        "Your report goes to the PartyHub team. It is anonymous: nobody you report is told who reported them.");

      const fieldset = el("fieldset", { className: "report-reasons" });
      fieldset.append(el("legend", {}, "What's wrong?"));
      categories.forEach((category, index) => {
        const id = `reportReason${index}`;
        const label = el("label", { className: "report-reason", for: id });
        const radio = el("input", { type: "radio", name: "category", id, value: category.value });
        radio.dataset.requiresText = String(category.requiresText);
        label.append(radio, el("span", {}, category.label));
        fieldset.append(label);
      });

      const textLabel = el("label", { className: "report-text-label", for: "reportText" }, "Details (optional)");
      const text = el("textarea", { id: "reportText", className: "report-text", maxlength: String(MAX_TEXT), rows: "4",
        "aria-describedby": "reportTextCount" });
      const counter = el("p", { id: "reportTextCount", className: "report-count" }, `${MAX_TEXT} characters left`);
      const error = el("p", { className: "report-error", role: "alert" });

      const cancel = el("button", { type: "button", className: "report-button" }, "Cancel");
      const submit = el("button", { type: "submit", className: "report-button report-submit" }, "Send report");
      const actions = el("div", { className: "report-actions" });
      actions.append(cancel, submit);

      form.append(title, subject, note, fieldset, textLabel, text, counter, error, actions);
      dialog.append(form);
      document.body.append(dialog);

      let result = { status: null, block: false };
      const finish = () => dialog.close();
      dialog.addEventListener("close", () => {
        dialog.remove();
        if (opener && typeof opener.focus === "function") opener.focus({ preventScroll: true });
        resolve(result);
      });
      // Keep Escape inside the dialog, so an underlying viewer (e.g. the gallery) stays open.
      dialog.addEventListener("keydown", (event) => {
        if (event.key === "Escape") event.stopPropagation();
      });
      cancel.addEventListener("click", finish);

      const selected = () => form.querySelector("input[name=category]:checked");
      const textRequired = () => selected()?.dataset.requiresText === "true";
      const refresh = () => {
        const left = MAX_TEXT - text.value.length;
        counter.textContent = `${left} ${left === 1 ? "character" : "characters"} left`;
        textLabel.textContent = textRequired() ? "Details (required for “Other”)" : "Details (optional)";
        text.required = textRequired();
      };
      form.addEventListener("change", refresh);
      text.addEventListener("input", refresh);

      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        error.textContent = "";
        const choice = selected();
        if (!choice) {
          error.textContent = "Please choose a reason.";
          fieldset.querySelector("input")?.focus();
          return;
        }
        if (textRequired() && !text.value.trim()) {
          error.textContent = "Please describe the problem.";
          text.focus();
          return;
        }
        submit.disabled = true;
        try {
          const body = { targetType, targetId, category: choice.value };
          if (text.value.trim()) body.text = text.value.trim();
          const response = await window.authService.apiCall("/api/reports", {
            method: "POST",
            authRequired: true,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          if (response.status === 429) throw new Error("You have sent a lot of reports today. Please try again tomorrow.");
          if (response.status === 404) throw new Error("This content is no longer available.");
          if (!response.ok) throw new Error("Your report could not be sent. Please try again.");
          const data = await response.json();
          result = { status: data.status, block: false };
          showDone(data.status === "ALREADY_REPORTED");
        } catch (failure) {
          error.textContent = failure.message;
          submit.disabled = false;
        }
      });

      function showDone(already) {
        const done = el("div", { className: "report-done" });
        done.append(
          el("h2", { id: "reportDialogTitle", className: "report-title" }, already ? "Already reported" : "Thanks for your report"),
          el("p", { className: "report-note" }, already
            ? "You already reported this. The PartyHub team will look at it."
            : "The PartyHub team will review it. We'll let you know in your notifications once we have."));
        const buttons = el("div", { className: "report-actions" });
        if (offerBlock) {
          const block = el("button", { type: "button", className: "report-button report-danger" }, "Block too");
          block.addEventListener("click", () => {
            result = { ...result, block: true };
            finish();
          });
          done.append(el("p", { className: "report-note" },
            "Do you also want to block them? You will unfollow each other and won't see each other anymore."));
          buttons.append(block);
        }
        const close = el("button", { type: "button", className: "report-button report-submit" }, offerBlock ? "Not now" : "Close");
        close.addEventListener("click", finish);
        buttons.prepend(close);
        done.append(buttons);
        form.replaceWith(done);
        close.focus();
      }

      dialog.showModal();
      refresh();
      fieldset.querySelector("input")?.focus();
    });
  };
})();
