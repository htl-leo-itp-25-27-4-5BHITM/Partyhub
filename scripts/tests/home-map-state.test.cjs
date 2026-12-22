// Home map state: the open preview survives a zoom, location does not wait for the party
// request, and tile/party/no-match messages do not overwrite each other.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { englishI18n } = require('../../src/test/js/i18n-test-helper.cjs');
const { createFormatter } = require('../../src/main/resources/META-INF/resources/format.js');
const source = fs.readFileSync(path.join(__dirname, '../../src/main/resources/META-INF/resources/index.js'), 'utf8');

function emitter() {
  const handlers = {};
  return {
    handlers,
    on(names, fn) { for (const name of names.split(' ')) (handlers[name] ||= []).push(fn); return this; },
    fire(name, event = {}) { for (const fn of handlers[name] || []) fn(event); },
  };
}

function boot({ apiCall } = {}) {
  const doc = { activeElement: null };
  const element = (id = '') => {
    const attrs = {}, classes = new Set();
    const el = {
      id, hidden: true, disabled: false, value: '', textContent: '', innerHTML: '', clientWidth: 800, clientHeight: 600,
      dataset: {}, style: {},
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c), toggle() {} },
      setAttribute(k, v) { attrs[k] = String(v); }, getAttribute: k => attrs[k] ?? null, removeAttribute(k) { delete attrs[k]; },
      addEventListener(name, fn) { (el.listeners[name] ||= []).push(fn); }, listeners: {},
      querySelectorAll: () => [], querySelector: () => null, append() {}, appendChild() {},
      focus() { doc.activeElement = el; },
    };
    return el;
  };
  const elements = new Map();
  const byId = id => { if (!elements.has(id)) elements.set(id, element(id)); return elements.get(id); };
  const locate = element('locate');

  const map = Object.assign(emitter(), {
    zoom: 13, views: [],
    addTo() { return this; }, invalidateSize() {}, zoomControl: { setPosition() {} },
    getZoom() { return this.zoom; },
    project([lat, lng], zoom) { const k = 2 ** zoom * 40; return { x: lng * k, y: -lat * k }; },
    created: false,
    setView(center, zoom) {
      // The first call is the default Linz view chained onto L.map(); only later views count.
      if (this.created) this.views.push(['setView', center, zoom]);
      this.created = true;
      if (zoom) this.zoom = zoom;
      return this;
    },
    fitBounds(bounds) { this.views.push(['fitBounds', bounds.length]); return this; },
  });
  const tiles = Object.assign(emitter(), { addTo() { return this; } });
  const markers = [];
  const layer = () => ({ addTo() { return this; }, clearLayers() {} });

  let ready, watch = null;
  const context = vm.createContext({
    document: {
      addEventListener(name, fn) { if (name === 'DOMContentLoaded') ready = fn; },
      getElementById: byId, querySelectorAll: () => [], querySelector: () => locate,
      get activeElement() { return doc.activeElement; },
    },
    window: {
      partyhubI18n: englishI18n(), partyhubFormat: createFormatter(() => ({ language: 'en', region: 'AT', prefs: {} })),
      addEventListener() {}, loadPartyCover() {},
      partyLanguages: { setupFilter: () => ({ url: () => '/api/parties' }) },
      authService: { apiCall: apiCall || (async () => ({ ok: true, json: async () => [] })) },
    },
    navigator: { geolocation: { watchPosition(success) { watch = success; return 1; }, clearWatch() {} } },
    localStorage: { getItem: () => null },
    L: {
      map: () => map, tileLayer: () => tiles, layerGroup: layer, divIcon: o => o, icon: () => ({}),
      Control: { extend: () => class { addTo() { return this; } } }, control: { zoom: () => ({ addTo() { return this; }, remove() {} }) },
      latLngBounds: points => ({ getCenter: () => points[0] }),
      circle: () => ({ addTo() { return this; } }),
      marker(position, options) {
        const el = element('marker');
        const marker = Object.assign(emitter(), {
          position, options, el, addTo() { return this; }, getElement: () => el, setZIndexOffset() {}, bindPopup() { return this; },
        });
        markers.push(marker);
        return marker;
      },
    },
    console: { debug() {}, warn() {} }, requestAnimationFrame() {}, setTimeout() {}, setInterval() {}, Date, Number,
  });
  vm.runInContext(source, context);
  return {
    started: ready(), map, tiles, markers, byId, doc,
    get watching() { return watch !== null; },
    position(latitude, longitude) { watch({ coords: { latitude, longitude, accuracy: 10 } }); },
  };
}

const tomorrow = () => new Date(Date.now() + 86400000).toISOString().slice(0, 19);
const party = (id, lat, lng) => ({ id, title: `Party ${id}`, time_start: tomorrow(), location: { latitude: lat, longitude: lng, address: 'Linz' } });
const partiesResponse = list => async () => ({ ok: true, json: async () => list });

test('zooming keeps the open preview and the selected pin', async () => {
  const app = boot({ apiCall: partiesResponse([party(1, 48.30, 14.28), party(2, 48.40, 14.50)]) });
  await app.started;
  const selection = app.byId('mapSelection');
  const pin = app.markers.find(m => m.options.alt === 'Party 1');
  pin.fire('click');
  assert.equal(selection.hidden, false);
  assert.equal(app.doc.activeElement, app.byId('closeMapSelection'));

  app.map.zoom = 15;
  app.map.fire('zoomend');
  assert.equal(selection.hidden, false, 'preview stays open after zoom');
  assert.equal(app.doc.activeElement, app.byId('closeMapSelection'), 'focus stays in the preview');
  const rebuilt = app.markers.filter(m => m.options.alt === 'Party 1').at(-1);
  assert.notEqual(rebuilt, pin);
  assert.equal(rebuilt.el.getAttribute('aria-expanded'), 'true');
  assert.ok(rebuilt.el.classList.contains('is-selected'));
});

test('the preview closes when its party no longer matches', async () => {
  const app = boot({ apiCall: partiesResponse([party(1, 48.30, 14.28)]) });
  await app.started;
  app.markers.find(m => m.options.alt === 'Party 1').fire('click');
  const search = app.byId('homePartySearch');
  search.value = 'nothing like this';
  search.listeners.input[0]();
  assert.equal(app.byId('mapSelection').hidden, true);
});

test('location starts while the party request is still pending', async () => {
  let release;
  const app = boot({ apiCall: () => new Promise(resolve => { release = resolve; }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.watching, true, 'geolocation is requested before parties arrive');
  app.position(51.5, -0.12);
  assert.equal(app.map.views.length, 0, 'no recentering before the party request settles');
  release({ ok: true, json: async () => [] });
  await app.started;
  assert.deepEqual(JSON.parse(JSON.stringify(app.map.views.at(-1))), ['setView', [51.5, -0.12], 15]);
});

test('party results still choose the first view over an early location', async () => {
  let release;
  const app = boot({ apiCall: () => new Promise(resolve => { release = resolve; }) });
  await new Promise(resolve => setImmediate(resolve));
  app.position(51.5, -0.12);
  release({ ok: true, json: async () => [party(1, 48.30, 14.28)] });
  await app.started;
  assert.deepEqual(app.map.views.map(v => v[0]), ['fitBounds']);
});

test('tile recovery clears the tile message, a load error is not replaced by no-matches', async () => {
  const app = boot({ apiCall: partiesResponse([party(1, 48.30, 14.28)]) });
  await app.started;
  const status = app.byId('mapStatus');
  for (let i = 0; i < 3; i++) app.tiles.fire('tileerror');
  assert.equal(status.hidden, false);
  assert.match(status.textContent, /Map unavailable/);
  app.tiles.fire('tileload');
  assert.equal(status.hidden, true, 'message goes away once tiles load again');

  const failing = boot({ apiCall: async () => ({ ok: false, json: async () => ({}) }) });
  await failing.started;
  const failedStatus = failing.byId('mapStatus');
  assert.match(failedStatus.textContent, /Parties could not load/);
  failing.map.fire('zoomend');
  const search = failing.byId('homePartySearch');
  search.value = 'x';
  search.listeners.input[0]();
  assert.match(failedStatus.textContent, /Parties could not load/, 'filtering keeps the load error');
  for (let i = 0; i < 3; i++) failing.tiles.fire('tileerror');
  failing.tiles.fire('tileload');
  assert.match(failedStatus.textContent, /Parties could not load/);
});
