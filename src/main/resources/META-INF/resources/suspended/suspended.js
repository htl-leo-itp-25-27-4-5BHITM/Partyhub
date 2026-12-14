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

  document.addEventListener("DOMContentLoaded", async () => {
    $("logoutButton").addEventListener("click", () => window.authService.logout());

    await i18n()?.ready();
    i18n()?.onChange(() => { if (shown) render(shown); });
    const signedIn = await window.authService.init({ requireLogin: true, redirectTo: "/suspended/suspended.html" });
    if (!signedIn) return;

    try {
      const response = await window.authService.apiCall("/api/account/suspension", { authRequired: true });
      if (!response.ok) throw new Error();
      render(await response.json());
    } catch (error) {
      i18n()?.bind($("suspendedLead"), "auth.suspended.loadFailed");
    }
  });

  /** Translated enum value, or the server's English label for values this app does not know. */
  function label(enumName, value, fallback) {
    return i18n()?.exists(`enum.${enumName}.${value}`) ? t(`enum.${enumName}.${value}`) : fallback;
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
      $("backToApp").hidden = false;
      return;
    }

    $("suspendedLead").removeAttribute("data-i18n");
    $("suspendedLead").textContent = s.permanent
      ? t("auth.suspended.leadPermanent")
      : t("auth.suspended.leadFor", { duration: label("suspensionDuration", s.duration, s.durationLabel) });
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
