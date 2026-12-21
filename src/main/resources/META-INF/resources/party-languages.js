// The language of a post is independent of the interface language. Only discovery
// pages use the per-tab filter, never the profile, direct links or invitations.
window.partyLanguages = (() => {
  const i18n = window.partyhubI18n;
  const key = "partyhub:discovery-languages";
  const choices = () => [
    { code: "und", label: "common.contentLanguage.unknown" },
    { code: "mul", label: "common.contentLanguage.multiple" },
    ...i18n.languages(),
  ];

  function label(element, language) {
    if (language.label) return i18n.bind(element, language.label);
    element.lang = language.code;
    element.dir = language.dir;
    element.translate = false;
    element.textContent = language.endonym;
    return element;
  }

  function setupEditor(select) {
    select.replaceChildren(...choices().map(language => {
      const option = label(document.createElement("option"), language);
      option.value = language.code;
      return option;
    }));
  }

  function read() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (Array.isArray(saved)) return choices().map(l => l.code).filter(code => saved.includes(code));
    } catch { /* Storage may be disabled. */ }
    return [];
  }

  function setupFilter(onChange) {
    const container = document.getElementById("partyLanguages");
    let selected = read();
    const open = document.createElement("button");
    open.type = "button";
    open.setAttribute("aria-haspopup", "dialog");
    i18n.bindAttr(open, "title", "common.contentLanguage.filter");
    open.setAttribute("aria-labelledby", "languagePickerTitle languageSummary");
    const summary = document.createElement("span");
    summary.id = "languageSummary";
    const count = document.createElement("span");
    count.className = "language-count";
    count.setAttribute("aria-hidden", "true");
    open.append(summary, count);
    const reset = i18n.bind(document.createElement("button"), "common.contentLanguage.reset");
    reset.type = "button";
    i18n.bindAttr(reset, "title", "common.contentLanguage.reset");
    container.append(open, reset);

    const dialog = document.createElement("dialog");
    dialog.className = "language-picker";
    const title = i18n.bind(document.createElement("h2"), "common.contentLanguage.filter");
    title.id = "languagePickerTitle";
    dialog.setAttribute("aria-labelledby", title.id);
    const list = document.createElement("div");
    const inputs = choices().map(language => {
      const row = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = language.code;
      row.append(input, label(document.createElement("span"), language));
      list.append(row);
      return input;
    });
    const apply = i18n.bind(document.createElement("button"), "common.ui.confirm");
    apply.type = "button";
    const cancel = i18n.bind(document.createElement("button"), "common.ui.cancel");
    cancel.type = "button";
    cancel.addEventListener("click", () => dialog.close());
    const actions = document.createElement("footer");
    actions.append(cancel, apply);
    dialog.append(title, list, actions);
    document.body.append(dialog);

    function render() {
      reset.hidden = !selected.length;
      open.setAttribute("data-active", String(selected.length > 0));
      count.textContent = selected.length || "";
      summary.replaceChildren();
      if (!selected.length) i18n.bind(summary, "common.contentLanguage.all");
      else {
        i18n.clear(summary);
        const languages = choices().filter(l => selected.includes(l.code));
        languages.forEach((language, index) => {
          if (index) summary.append(", ");
          summary.append(label(document.createElement("bdi"), language));
        });
      }
    }

    function save(codes) {
      selected = codes;
      try { sessionStorage.setItem(key, JSON.stringify(selected)); } catch { /* Use in-memory selection. */ }
      render();
      onChange();
    }

    open.addEventListener("click", () => {
      for (const input of inputs) input.checked = selected.includes(input.value);
      dialog.showModal();
    });
    apply.addEventListener("click", () => {
      dialog.close();
      save(inputs.filter(input => input.checked).map(input => input.value));
    });
    reset.addEventListener("click", () => {
      save([]);
      open.focus();
    });
    window.addEventListener("pageshow", event => {
      if (!event.persisted) return;
      const saved = read();
      if (saved.join() !== selected.join()) {
        selected = saved;
        render();
        onChange();
      }
    });
    render();
    return {
      setEnabled(enabled) { container.hidden = !enabled; },
      url() {
        const params = new URLSearchParams();
        if (!container.hidden) for (const code of selected) params.append("language", code);
        return params.size ? "/api/parties?" + params : "/api/parties";
      }
    };
  }
  return { setupEditor, setupFilter };
})();
