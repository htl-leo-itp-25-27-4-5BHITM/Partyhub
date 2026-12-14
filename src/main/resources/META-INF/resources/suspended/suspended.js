// Suspension page: the only page a suspended account can use. Calls only /api/account/suspension; text via textContent.
(function () {
  const $ = (id) => document.getElementById(id);
  const i18n = () => window.partyhubI18n;
  const t = (key, options) => i18n()?.t(key, options) ?? key;
  let shown = null;

  // The API HTML-encodes the admin's message and party titles; decode them and only ever insert them as text.
  function decode(value) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = value ?? "";
    return textarea.value;
  }

  const MAX_TIMER_MS = 6 * 60 * 60 * 1000; // Browsers cannot time more than about 24 days; long waits are split.
  const RETRY_MS = 30 * 1000;
  let timer = null;

  document.addEventListener("DOMContentLoaded", async () => {
    $("logoutButton").addEventListener("click", () => window.authService.logout());

    await i18n()?.ready();
    i18n()?.onChange(() => { if (shown) render(shown); });
    const signedIn = await window.authService.init({ requireLogin: true, redirectTo: "/suspended/suspended.html" });
    if (!signedIn) return;

    try {
      show(await load());
    } catch (error) {
      i18n()?.bind($("suspendedLead"), "auth.suspended.loadFailed");
      return;
    }
    // Timers pause while a device sleeps, so also check when the page is looked at again.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && timer !== null) refresh();
    });
  });

  /** Translated enum value, or the server's English label for values this app does not know. */
  function label(enumName, value, fallback) {
    return i18n()?.exists(`enum.${enumName}.${value}`) ? t(`enum.${enumName}.${value}`) : fallback;
  }

  /** "7 days" or "5 minutes" in the reader's language. */
  function lengthText(s) {
    if (s.duration === "CUSTOM" && i18n()?.exists(`enum.suspensionCustom.${s.customUnit}_other`)) {
      return t(`enum.suspensionCustom.${s.customUnit}`, { count: s.customAmount, amount: window.partyhubFormat.number(s.customAmount) });
    }
    return label("suspensionDuration", s.duration, s.durationLabel);
  }

  async function load() {
    const response = await window.authService.apiCall("/api/account/suspension", { authRequired: true });
    if (!response.ok) throw new Error();
    return response.json();
  }

  function show(s) {
    render(s);
    clearTimeout(timer);
    timer = null;
    // The server says how long is left, so the device's clock and time zone do not matter.
    if (s.suspended && s.remainingSeconds) waitFor(s.remainingSeconds * 1000);
  }

  function waitFor(ms) {
    clearTimeout(timer);
    const step = Math.min(ms, MAX_TIMER_MS);
    timer = setTimeout(refresh, step);
  }

  /** Asks again: shows the end of the suspension, or the new end when an admin changed it. */
  async function refresh() {
    try {
      show(await load());
    } catch (error) {
      waitFor(RETRY_MS);
    }
  }

  function render(s) {
    shown = s;
    if (!s.suspended) {
      // Lifted or ended: the account works again.
      const title = document.querySelector("title");
      title?.removeAttribute("data-i18n");
      document.title = "PartyHub";
      i18n()?.bind($("suspendedTitle"), "auth.suspended.activeTitle");
      i18n()?.bind($("suspendedLead"), "auth.suspended.activeLead");
      ["suspendedDetails", "suspendedMessageBox", "suspendedParties"].forEach((id) => { $(id).hidden = true; });
      $("backToApp").hidden = false;
      return;
    }

    $("suspendedLead").removeAttribute("data-i18n");
    $("suspendedLead").textContent = s.permanent
      ? t("auth.suspended.leadPermanent")
      : t("auth.suspended.leadFor", { duration: lengthText(s) });
    $("suspendedReason").textContent = label("reportCategory", s.category, s.categoryLabel);
    $("suspendedUntil").textContent = s.permanent || !s.endsAt ? t("auth.suspended.noEndDate") : formatDate(s.endsAt);
    $("suspendedDetails").hidden = false;

    if (s.message) {
      $("suspendedMessage").textContent = decode(s.message);
      $("suspendedMessageBox").hidden = false;
    }

    if (Array.isArray(s.canceledParties) && s.canceledParties.length) {
      $("suspendedPartyList").replaceChildren(...s.canceledParties.map((party) => {
        const item = document.createElement("li");
        item.textContent = party.startsAt && party.startsAt !== "null"
          ? t("auth.suspended.partyWithDate", { party: decode(party.title), date: formatDate(party.startsAt) })
          : decode(party.title);
        return item;
      }));
      $("suspendedParties").hidden = false;
    }
  }

  function formatDate(value) {
    const date = new Date(value);
    return isNaN(date) ? value : window.partyhubFormat.dateTime(date, { dateStyle: "long", timeStyle: "short" });
  }
})();
