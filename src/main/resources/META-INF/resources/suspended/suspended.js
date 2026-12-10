// Suspension page: the only page a suspended account can use. Calls only /api/account/suspension; text via textContent.
(function () {
  const $ = (id) => document.getElementById(id);
  const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" });

  // The API HTML-encodes the admin's message and party titles; decode them and only ever insert them as text.
  function decode(value) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = value ?? "";
    return textarea.value;
  }

  document.addEventListener("DOMContentLoaded", async () => {
    $("logoutButton").addEventListener("click", () => window.authService.logout());

    const signedIn = await window.authService.init({ requireLogin: true, redirectTo: "/suspended/suspended.html" });
    if (!signedIn) return;

    try {
      const response = await window.authService.apiCall("/api/account/suspension", { authRequired: true });
      if (!response.ok) throw new Error();
      render(await response.json());
    } catch (error) {
      $("suspendedLead").textContent = "Your suspension details could not be loaded. Please try again later.";
    }
  });

  function render(s) {
    if (!s.suspended) {
      // Lifted or ended: the account works again.
      document.title = "PartyHub";
      $("suspendedTitle").textContent = "Your account is active again";
      $("suspendedLead").textContent = "The suspension has ended. You can use PartyHub as usual.";
      $("backToApp").hidden = false;
      return;
    }

    $("suspendedLead").textContent = s.permanent
      ? "An admin suspended your account permanently."
      : `An admin suspended your account for ${s.durationLabel}.`;
    $("suspendedReason").textContent = s.categoryLabel;
    $("suspendedUntil").textContent = s.permanent || !s.endsAt ? "No end date" : formatDate(s.endsAt);
    $("suspendedDetails").hidden = false;

    if (s.message) {
      $("suspendedMessage").textContent = decode(s.message);
      $("suspendedMessageBox").hidden = false;
    }

    if (Array.isArray(s.canceledParties) && s.canceledParties.length) {
      $("suspendedPartyList").replaceChildren(...s.canceledParties.map((party) => {
        const item = document.createElement("li");
        const when = party.startsAt && party.startsAt !== "null" ? ` · ${formatDate(party.startsAt)}` : "";
        item.textContent = `${decode(party.title)}${when}`;
        return item;
      }));
      $("suspendedParties").hidden = false;
    }
  }

  function formatDate(value) {
    const date = new Date(value);
    return isNaN(date) ? value : DATE.format(date);
  }
})();
