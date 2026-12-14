/*
 * Keeps non-sensitive form values across a language switch (keycloak-localization spec). A click
 * on a switcher link stores username, e-mail, first and last name for this page in
 * sessionStorage; the re-rendered page restores them into empty fields and deletes the entry
 * at once. Passwords, OTP and other codes are never read or stored.
 */
(function () {
  const KEY = "partyhub_kc_form";
  const FIELDS = ["username", "email", "firstName", "lastName"];
  const MAX_LENGTH = 256;

  function pageId() {
    return document.body?.dataset.pageId || "";
  }

  function field(name) {
    const input = document.querySelector(`form input[name="${name}"]`);
    if (!input || !["text", "email"].includes(input.type)) return null;
    if (/pass|otp|totp|code/i.test(`${input.name} ${input.id} ${input.autocomplete}`)) return null;
    return input;
  }

  function save() {
    const values = {};
    for (const name of FIELDS) {
      const input = field(name);
      if (input?.value) values[name] = input.value.slice(0, MAX_LENGTH);
    }
    try {
      if (Object.keys(values).length) sessionStorage.setItem(KEY, JSON.stringify({ page: pageId(), values }));
      else sessionStorage.removeItem(KEY);
    } catch {
      // Blocked storage: the switch still works, the fields are just empty.
    }
  }

  function restore() {
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
      sessionStorage.removeItem(KEY);
    } catch {
      return;
    }
    if (!saved || saved.page !== pageId() || typeof saved.values !== "object") return;
    for (const name of FIELDS) {
      const input = field(name);
      const value = saved.values[name];
      if (input && !input.value && typeof value === "string") input.value = value.slice(0, MAX_LENGTH);
    }
  }

  function init() {
    restore();
    document.addEventListener("click", (event) => {
      if (event.target.closest?.(".ph-locale-item")) save();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
