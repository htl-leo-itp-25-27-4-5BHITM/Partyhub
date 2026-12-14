// Initialize map (e.g. Linz)
const map = L.map("map").setView([48.3069, 14.2858], 13);

// OpenStreetMap Layer
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

// Place marker
const marker = L.marker([48.3069, 14.2858]).addTo(map);
window.partyhubI18n.ready().then(() => marker.bindPopup(window.partyhubI18n.t("home.placeholder.startingPoint")).openPopup());

/** Popup content as text nodes, so translations never become markup. */
function coordinates(lat, lng) {
  const t = window.partyhubI18n.t;
  const digits = { minimumFractionDigits: 5, maximumFractionDigits: 5 };
  const box = document.createElement("div");
  box.append(t("home.placeholder.latitude", { value: window.partyhubFormat.number(lat, digits) }),
    document.createElement("br"),
    t("home.placeholder.longitude", { value: window.partyhubFormat.number(lng, digits) }));
  return box;
}

// Click on the map -> new marker
map.on("click", (event) => {
  const lat = event.latlng.lat;
  const lng = event.latlng.lng;

  L.marker([lat, lng])
    .addTo(map)
    .bindPopup(coordinates(lat, lng))
    .openPopup();
});
