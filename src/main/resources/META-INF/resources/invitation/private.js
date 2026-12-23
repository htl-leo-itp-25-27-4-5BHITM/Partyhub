// The fragment only selects the destination. Party details checks the signed-in viewer.
function openPrivateParty() {
  const partyId = window.location.hash.slice(1);
  if (/^[1-9][0-9]{0,18}$/.test(partyId)) {
    window.location.replace("/advancedPartyInfos/advancedPartyInfos.html?id=" + partyId);
  }
}

window.addEventListener("hashchange", openPrivateParty);
openPrivateParty();
