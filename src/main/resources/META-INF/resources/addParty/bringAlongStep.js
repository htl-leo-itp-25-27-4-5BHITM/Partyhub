// "Bring-along" step of the add/edit party wizard.
// Items are only staged here; apply(partyId) stores them after the party itself was saved,
// so leaving the wizard without saving never changes the stored list.

(function () {
  const items = []; // { id?, name, quantity, unit, pledged, status: existing|new|changed|removed }
  let editingIndex = null;
  let els = null;
  let pendingDraft = null;
  const t = (key, options) => window.partyhubI18n.t(key, options);
  const number = (value) => window.partyhubFormat.number(value);

  function init() {
    els = {
      list: document.getElementById("baStepList"),
      empty: document.getElementById("baStepEmpty"),
      name: document.getElementById("baStepName"),
      quantity: document.getElementById("baStepQuantity"),
      unit: document.getElementById("baStepUnit"),
      add: document.getElementById("baStepAdd"),
      cancel: document.getElementById("baStepCancel"),
      error: document.getElementById("baStepError"),
    };
    if (!els.list) {
      return;
    }
    window.partyhubI18n.onChange(render);
    els.add.addEventListener("click", submitForm);
    els.cancel.addEventListener("click", resetForm);
    [els.name, els.quantity, els.unit].forEach((input) => {
      input.addEventListener("input", () => {
        input.classList.remove("is-invalid");
        window.partyhubI18n.clear(els.error);
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          submitForm();
        }
      });
    });
    render();
    if (pendingDraft) {
      const draft = pendingDraft;
      pendingDraft = null;
      restore(draft);
    }
  }

  async function load(partyId) {
    try {
      const response = await window.authService.apiCall(
        `/api/parties/${encodeURIComponent(partyId)}/bring-along`
      );
      if (!response.ok) {
        console.warn("Bring-along items could not be loaded:", response.status);
        return;
      }
      const loaded = await response.json();
      items.length = 0;
      for (const item of loaded) {
        items.push({
          id: item.id,
          name: decode(item.name),
          quantity: item.quantity,
          unit: item.unit ? decode(item.unit) : "",
          pledged: item.pledged,
          pledgeCount: item.pledges.length,
          status: "existing",
        });
      }
      render();
    } catch (error) {
      console.warn("Bring-along items could not be loaded:", error);
    }
  }

  // Blocks "Continue" while the item form holds text that was not added yet.
  function validate() {
    const pending = els && (els.name.value.trim() || els.unit.value.trim());
    if (pending) {
      showError(editingIndex === null ? "addParty.bringAlong.pendingNew" : "addParty.bringAlong.pendingEdit");
      return false;
    }
    return true;
  }

  function hasChanges() {
    return items.some((item) => item.status !== "existing");
  }

  // Stores staged changes; resolves to the names of items that could not be saved.
  async function apply(partyId) {
    const base = `/api/parties/${encodeURIComponent(partyId)}/bring-along/items`;
    const failed = [];
    for (const item of items) {
      if (item.status === "existing" || (item.status === "removed" && !item.id)) {
        continue;
      }
      const body = JSON.stringify({ name: item.name, quantity: item.quantity, unit: item.unit || null });
      let request;
      if (item.status === "removed") {
        request = { url: `${base}/${item.id}`, method: "DELETE" };
      } else if (item.status === "changed" && item.id) {
        request = { url: `${base}/${item.id}`, method: "PUT", body };
      } else {
        request = { url: base, method: "POST", body };
      }
      try {
        const response = await window.authService.apiCall(request.url, {
          method: request.method,
          body: request.body,
        });
        const ok = response.ok || (item.status === "removed" && response.status === 404);
        if (!ok) {
          failed.push(item.name);
        }
      } catch (error) {
        console.error("Bring-along item could not be saved:", error);
        failed.push(item.name);
      }
    }
    return failed;
  }

  function submitForm() {
    const name = els.name.value.trim();
    const rawQuantity = els.quantity.value.trim();
    const unit = els.unit.value.trim();

    if (!name) {
      return invalid(els.name, "addParty.bringAlong.nameRequired");
    }
    if (name.length > 100) {
      return invalid(els.name, "addParty.bringAlong.nameTooLong", { max: number(100) });
    }
    if (!/^\d+$/.test(rawQuantity) || Number(rawQuantity) < 1 || Number(rawQuantity) > 10000) {
      return invalid(els.quantity, "addParty.bringAlong.quantityRange", { min: number(1), max: number(10000) });
    }
    if (unit.length > 30) {
      return invalid(els.unit, "addParty.bringAlong.unitTooLong", { max: number(30) });
    }
    if (/[<>]/.test(name) || /[<>]/.test(unit)) {
      return invalid(/[<>]/.test(name) ? els.name : els.unit, "addParty.bringAlong.noAngleBrackets");
    }

    const quantity = Number(rawQuantity);
    if (editingIndex === null) {
      items.push({ name, quantity, unit, pledged: 0, pledgeCount: 0, status: "new" });
    } else {
      const item = items[editingIndex];
      Object.assign(item, { name, quantity, unit });
      if (item.status === "existing") {
        item.status = "changed";
      }
    }
    resetForm();
    els.name.focus();
  }

  function startEdit(index) {
    const item = items[index];
    editingIndex = index;
    els.name.value = item.name;
    els.quantity.value = String(item.quantity);
    els.unit.value = item.unit;
    window.partyhubI18n.bind(els.add, "addParty.bringAlong.saveItem");
    els.cancel.hidden = false;
    window.partyhubI18n.clear(els.error);
    render();
    els.name.focus();
  }

  function remove(index) {
    const item = items[index];
    if (item.pledgeCount > 0) {
      const ok = window.confirm(t("addParty.bringAlong.confirmRemove", {
        name: item.name, count: item.pledgeCount, total: number(item.pledged),
      }));
      if (!ok) {
        return;
      }
    }
    if (editingIndex === index) {
      resetForm();
    }
    if (item.id) {
      item.status = "removed";
    } else {
      items.splice(index, 1);
    }
    render();
  }

  function resetForm() {
    editingIndex = null;
    els.name.value = "";
    els.quantity.value = "1";
    els.unit.value = "";
    window.partyhubI18n.bind(els.add, "addParty.form.add");
    els.cancel.hidden = true;
    window.partyhubI18n.clear(els.error);
    [els.name, els.quantity, els.unit].forEach((input) => input.classList.remove("is-invalid"));
    render();
  }

  function render() {
    if (!els?.list) {
      return; // load() may finish before init(); init() renders the items then
    }
    const visible = items.map((item, index) => ({ item, index })).filter(({ item }) => item.status !== "removed");
    els.empty.hidden = visible.length > 0;
    els.list.replaceChildren(
      ...visible.map(({ item, index }) => {
        const li = document.createElement("li");
        li.className = "ba-step-item";
        li.classList.toggle("is-editing", editingIndex === index);

        const text = document.createElement("div");
        text.className = "ba-step-text";
        const name = document.createElement("span");
        name.className = "ba-step-name";
        name.textContent = item.name;
        const amount = document.createElement("span");
        amount.className = "ba-step-amount";
        amount.textContent = item.unit
          ? t("addParty.bringAlong.amountWithUnit", { quantity: number(item.quantity), unit: item.unit })
          : number(item.quantity);
        text.append(name, amount);
        if (item.pledged > 0) {
          const pledged = document.createElement("span");
          pledged.className = "ba-step-pledged";
          pledged.textContent = t("addParty.bringAlong.pledged", { count: item.pledged, amount: number(item.pledged) });
          text.append(pledged);
        }

        const actions = document.createElement("div");
        actions.className = "ba-step-actions";
        const edit = button(t("addParty.bringAlong.edit"), () => startEdit(index));
        edit.setAttribute("aria-label", t("addParty.bringAlong.editNamed", { name: item.name }));
        const del = button(t("addParty.bringAlong.remove"), () => remove(index), "is-danger");
        del.setAttribute("aria-label", t("addParty.bringAlong.removeNamed", { name: item.name }));
        actions.append(edit, del);

        li.append(text, actions);
        return li;
      })
    );
  }

  function button(label, onClick, extraClass) {
    const node = document.createElement("button");
    node.type = "button";
    node.className = `ba-step-link${extraClass ? ` ${extraClass}` : ""}`;
    node.textContent = label;
    node.addEventListener("click", onClick);
    return node;
  }

  function invalid(input, key, options) {
    input.classList.add("is-invalid");
    input.focus();
    showError(key, options);
  }

  function showError(key, options) {
    window.partyhubI18n.bind(els.error, key, options);
  }

  // The API HTML-encodes user text; decode it and render with textContent only.
  function decode(text) {
    const area = document.createElement("textarea");
    area.innerHTML = text ?? "";
    return area.value;
  }

  document.addEventListener("DOMContentLoaded", init);
  function snapshot() {
    return {
      items: items.map((item) => ({ ...item })),
      editingIndex,
      pending: els ? { name: els.name.value, quantity: els.quantity.value, unit: els.unit.value } : null,
    };
  }

  function restore(draft) {
    if (!els) { pendingDraft = draft; return; }
    items.splice(0, items.length, ...(draft?.items || []));
    resetForm();
    if (draft?.editingIndex != null && items[draft.editingIndex]) {
      startEdit(draft.editingIndex);
    }
    if (draft?.pending && els) {
      els.name.value = draft.pending.name;
      els.quantity.value = draft.pending.quantity;
      els.unit.value = draft.pending.unit;
    }
    render();
  }

  window.BringAlongStep = { load, validate, apply, hasChanges, snapshot, restore };
})();
