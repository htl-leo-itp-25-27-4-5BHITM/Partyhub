// Progress of a support ticket as steps: sent → in progress → answered → closed. Text only, no HTML.
(function () {
  const STEPS = ["OPEN", "IN_PROGRESS", "ANSWERED", "CLOSED"];

  /** An <ol> with one item per step; the current one has aria-current="step". */
  window.partyhubTicketProgress = function (status) {
    const t = window.partyhubI18n.t;
    const current = Math.max(0, STEPS.indexOf(status));
    const list = document.createElement("ol");
    list.className = "ticket-progress";
    list.setAttribute("aria-label", t("common.ticketProgress.label"));
    STEPS.forEach((step, index) => {
      const item = document.createElement("li");
      const name = t(`common.ticketProgress.${step}`);
      item.className = index < current ? "done" : index === current ? "current" : "todo";
      const dot = document.createElement("span");
      dot.className = "ticket-progress-dot";
      dot.setAttribute("aria-hidden", "true");
      // Closed is the last step: it is reached and finished at once.
      const finished = index < current || status === "CLOSED";
      if (finished) item.classList.add("done");
      dot.textContent = finished ? "✓" : String(index + 1);
      const label = document.createElement("span");
      label.className = "ticket-progress-label";
      label.textContent = name;
      item.append(dot, label);
      if (index === current) {
        item.setAttribute("aria-current", "step");
        item.setAttribute("aria-label", t("common.ticketProgress.current", { step: name }));
      } else if (index < current) {
        item.setAttribute("aria-label", t("common.ticketProgress.done", { step: name }));
      }
      list.append(item);
    });
    return list;
  };
})();
