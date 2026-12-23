// The fragment only selects the destination. Party details checks the signed-in viewer.
const partyId = window.location.hash.slice(1);
if (/^[1-9][0-9]{0,18}$/.test(partyId)) {
  document.getElementById("open-party").href = "/advancedPartyInfos/advancedPartyInfos.html?id=" + partyId;
}
