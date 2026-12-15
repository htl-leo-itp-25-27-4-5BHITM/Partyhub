const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const web = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');
const sources = ['vendor/i18next/i18next.min.js', 'i18n/resolve.js', 'i18n/i18n.js']
  .map(rel => fs.readFileSync(path.join(web, rel), 'utf8'));

const registry = {
  defaultLocale: 'en',
  languages: [
    { code: 'en', endonym: 'English', dir: 'ltr', status: 'complete', aliases: [] },
    { code: 'de', endonym: 'Deutsch', dir: 'ltr', status: 'complete', aliases: [] },
    { code: 'he', dir: 'rtl', status: 'complete', aliases: [] },
    { code: 'ar', dir: 'rtl', status: 'complete', aliases: [] },
    { code: 'ko', dir: 'ltr', status: 'incomplete', aliases: [] },
  ],
  catalogs: {},
};
const CATALOGS = {
  en: { common: { nav: { inbox: 'Inbox', search: 'Search parties', onlyEnglish: 'Only in English' },
    party: { card: { guests_one: '{{count}} guest', guests_other: '{{count}} guests', host: 'Hosted by {{name}}' } },
    evil: { text: '<img src=x onerror=alert(1)>' } } },
  de: { common: { nav: { inbox: 'Posteingang', search: 'Partys suchen' },
    party: { card: { guests_one: '{{count}} Gast', guests_other: '{{count}} Gäste', host: 'Veranstaltet von {{name}}' } },
    evil: { text: '<img src=x onerror=alert(1)>' } } },
  he: { common: { nav: { inbox: 'תיבת דואר' } } },
  ar: { common: { party: { card: { guests_zero: 'zero', guests_one: 'one', guests_two: 'two', guests_few: 'few',
    guests_many: 'many', guests_other: 'other' } } } },
};

/** Minimal element: attributes, textContent, and an innerHTML that must never be used. */
function element(attrs = {}) {
  const attributes = new Map(Object.entries(attrs));
  return {
    attributes, textContent: '',
    getAttribute: name => (attributes.has(name) ? attributes.get(name) : null),
    setAttribute: (name, value) => attributes.set(name, String(value)),
    removeAttribute: name => attributes.delete(name),
    matches: () => false,
    set innerHTML(_) { throw new Error('innerHTML must not be used'); },
  };
}

/** Objects from the VM realm compare by value only after a JSON round trip. */
const plain = value => JSON.parse(JSON.stringify(value));

/** localStorage stand-in backed by a Map. */
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
  };
}

async function load({ locale = 'en', elements = [], hostname = 'example.org', storage, authService, links = [] } = {}) {
  const warnings = [];
  const events = [];
  const root = { lang: locale, dir: 'ltr' };
  const document = {
    documentElement: root,
    querySelectorAll: selector => (selector.includes('data-language-link') ? links
      : elements.filter(e => e.getAttribute('data-i18n') !== null || e.getAttribute('data-i18n-attr') !== null)),
  };
  let revealed = false;
  const context = {
    document, navigator: { languages: ['en-US'], language: 'en-US' },
    location: { hostname, pathname: '/index.html', search: '?q=1', hash: '' },
    localStorage: storage, authService,
    console: { warn: (...a) => warnings.push(a.join(' ')), error: (...a) => warnings.push(a.join(' ')), log() {} },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    dispatchEvent: e => events.push(e),
    addEventListener() {},
    setTimeout, clearTimeout, Intl, Promise,
  };
  context.window = context;
  context.self = context;
  context.PARTYHUB_LOCALE_REGISTRY = registry;
  const pick = code => structuredClone({ ...(CATALOGS[code] || {}) });
  context.partyhubI18nBoot = {
    locale, dir: registry.languages.find(l => l.code === locale).dir, formatRegion: null, prefs: {},
    namespaces: ['common'],
    catalogs: Promise.resolve(Object.fromEntries([...new Set([locale, 'en'])].map(code => [code, pick(code)]))),
    loadCatalogs: async code => pick(code),
    reveal() { revealed = true; },
    storageKeys: { guest: 'partyhub_locale_guest', cache: 'partyhub_locale_cache' },
  };
  vm.createContext(context);
  for (const source of sources) vm.runInContext(source, context);
  await context.partyhubI18n.ready();
  return { api: context.partyhubI18n, root, warnings, events, revealed: () => revealed };
}

test('translates data-i18n text and whitelisted attributes, then reveals the page', async () => {
  const heading = element({ 'data-i18n': 'nav.inbox' });
  const input = element({ 'data-i18n-attr': 'placeholder:nav.search; aria-label:nav.inbox' });
  const page = await load({ locale: 'de', elements: [heading, input] });
  assert.equal(heading.textContent, 'Posteingang');
  assert.equal(input.getAttribute('placeholder'), 'Partys suchen');
  assert.equal(input.getAttribute('aria-label'), 'Posteingang');
  assert.ok(page.revealed());
});

test('translates data-label attributes that CSS shows via attr()', async () => {
  const counter = element({ 'data-i18n-attr': 'data-label:nav.inbox;data-empty-label:nav.search' });
  await load({ locale: 'de', elements: [counter] });
  assert.equal(counter.getAttribute('data-label'), 'Posteingang');
  assert.equal(counter.getAttribute('data-empty-label'), 'Partys suchen');
});

test('a key missing in German falls back to English and warns in development', async () => {
  const el = element({ 'data-i18n': 'nav.onlyEnglish' });
  const dev = await load({ locale: 'de', elements: [el], hostname: 'localhost' });
  assert.equal(el.textContent, 'Only in English');
  assert.ok(dev.warnings.some(w => w.includes('nav.onlyEnglish') && w.includes('de')), dev.warnings.join('\n'));
  const prod = await load({ locale: 'de', elements: [element({ 'data-i18n': 'nav.onlyEnglish' })] });
  assert.deepEqual(prod.warnings, []);
});

test('an unknown key never renders as an empty string', async () => {
  const { api } = await load();
  assert.equal(api.t('does.not.exist'), 'does.not.exist');
});

test('markup in a translation is rendered as literal text', async () => {
  const el = element({ 'data-i18n': 'evil.text' });
  await load({ locale: 'de', elements: [el] });
  assert.equal(el.textContent, '<img src=x onerror=alert(1)>');
});

test('interpolated values are inserted as text, not HTML-escaped twice', async () => {
  const { api } = await load({ locale: 'de' });
  assert.equal(api.t('party.card.host', { name: 'Tom & <Jerry>' }), 'Veranstaltet von \u2068Tom & <Jerry>\u2069');
  assert.equal(api.t('party.card.guests', { count: 1 }), '1 Gast');
  assert.equal(api.t('party.card.guests', { count: 3 }), '3 Gäste');
});

test('interpolated strings are bidi-isolated, numbers and option names are not', async () => {
  const { api } = await load({ locale: 'ar' });
  const text = api.t('party.card.host', { name: 'Tom', context: undefined, defaultValue: 'x' });
  assert.ok(text.includes('\u2068Tom\u2069'), JSON.stringify(text));
  assert.equal(api.t('party.card.guests', { count: 2 }), 'two');
});

test('Arabic selects all six CLDR plural forms', async () => {
  const { api } = await load({ locale: 'ar' });
  const forms = [0, 1, 2, 5, 11, 100].map(count => api.t('party.card.guests', { count }));
  assert.deepEqual(forms, ['zero', 'one', 'two', 'few', 'many', 'other']);
});

test('bind() keeps script-rendered text bound across language switches', async () => {
  const count = element();
  const button = element({ 'data-i18n-attr': 'title:nav.inbox' });
  const page = await load({ locale: 'en', elements: [count, button] });
  page.api.bind(count, 'party.card.guests', { count: 3 });
  page.api.bindAttr(button, 'aria-label', 'nav.search');
  page.api.bindAttr(button, 'onclick', 'nav.search');
  assert.equal(count.textContent, '3 guests');
  assert.equal(button.getAttribute('aria-label'), 'Search parties');
  assert.equal(button.getAttribute('data-i18n-attr'), 'title:nav.inbox;aria-label:nav.search');
  assert.equal(button.getAttribute('onclick'), null);
  await page.api.setLanguage('de');
  assert.equal(count.textContent, '3 Gäste');
  assert.equal(button.getAttribute('aria-label'), 'Partys suchen');
  page.api.clear(count);
  await page.api.setLanguage('en');
  assert.equal(count.textContent, '');
});

test('non-whitelisted attributes are ignored', async () => {
  const el = element({ 'data-i18n-attr': 'onclick:nav.inbox;href:nav.inbox;title:nav.inbox' });
  await load({ elements: [el] });
  assert.equal(el.getAttribute('onclick'), null);
  assert.equal(el.getAttribute('href'), null);
  assert.equal(el.getAttribute('title'), 'Inbox');
});

test('setLanguage switches text, lang and dir without a reload and fires an event', async () => {
  const el = element({ 'data-i18n': 'nav.inbox' });
  const page = await load({ elements: [el] });
  const seen = [];
  page.api.onChange(detail => seen.push(detail.locale));
  assert.equal(await page.api.setLanguage('he'), true);
  assert.equal(el.textContent, 'תיבת דואר');
  assert.equal(page.root.lang, 'he');
  assert.equal(page.root.dir, 'rtl');
  assert.equal(page.events.at(-1).type, 'partyhub:languagechange');
  assert.deepEqual(seen, ['he']);
});

test('setLanguage refuses incomplete and unknown languages', async () => {
  const page = await load();
  assert.equal(await page.api.setLanguage('ko'), false);
  assert.equal(await page.api.setLanguage('../../admin'), false);
  assert.equal(page.api.language(), 'en');
});

test('language links show the current endonym with its lang and return to the page', async () => {
  const name = element();
  const link = { ...element({ 'data-language-link': '' }), querySelector: () => name };
  const page = await load({ links: [link] });
  assert.equal(link.getAttribute('href'), '/settings/language.html?return=%2Findex.html%3Fq%3D1');
  assert.equal(name.textContent, 'English');
  assert.equal(name.getAttribute('lang'), 'en');
  await page.api.setLanguage('de');
  assert.equal(name.textContent, 'Deutsch');
  assert.equal(name.getAttribute('lang'), 'de');
});

test('guest: nothing is stored until an explicit choice; Automatic removes the entry', async () => {
  const storage = memoryStorage();
  const page = await load({ storage });
  assert.deepEqual(plain(page.api.selection()), { scope: 'guest', locale: null, prefs: {} });
  assert.equal(storage.map.size, 0);
  await page.api.save({ locale: 'de', prefs: { timeFormat: 'H24', bogus: 'x', dateFormat: '<b>' } });
  assert.equal(page.api.language(), 'de');
  assert.deepEqual(JSON.parse(storage.map.get('partyhub_locale_guest')), { locale: 'de', prefs: { timeFormat: 'H24' } });
  await page.api.save({ locale: null, prefs: {} });
  assert.equal(storage.map.has('partyhub_locale_guest'), false);
  assert.equal(page.api.language(), 'en');
});

test('guest: an incomplete or unknown language is saved as Automatic', async () => {
  const storage = memoryStorage();
  const page = await load({ storage });
  await page.api.save({ locale: 'ko', prefs: {} });
  await page.api.save({ locale: '../../admin', prefs: {} });
  assert.equal(storage.map.has('partyhub_locale_guest'), false);
  assert.equal(page.api.language(), 'en');
});

function account({ userId = 7, respond }) {
  const calls = [];
  return {
    calls,
    init: async () => true,
    isLoggedIn: () => true,
    getCurrentUser: async () => ({ id: userId }),
    getCurrentUserId: () => userId,
    apiCall: async (url, options = {}) => {
      calls.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
      return respond(url, options);
    },
  };
}
const ok = body => ({ ok: true, status: 200, json: async () => body });

test('account: the server setting replaces the cache and is applied', async () => {
  const storage = memoryStorage({ partyhub_locale_cache: JSON.stringify({ userId: 7, locale: 'en', prefs: {} }) });
  const auth = account({ respond: () => ok({ locale: 'de', formatRegion: 'AT', dateFormat: null, timeFormat: 'H24', numberRegion: null, weekStart: null }) });
  const page = await load({ storage, authService: auth });
  const setting = await page.api.syncFromServer();
  assert.deepEqual(plain(setting), { locale: 'de', prefs: { formatRegion: 'AT', timeFormat: 'H24' } });
  assert.equal(page.api.language(), 'de');
  assert.equal(page.api.formatRegion(), 'AT');
  assert.deepEqual(JSON.parse(storage.map.get('partyhub_locale_cache')), { userId: 7, locale: 'de', prefs: { formatRegion: 'AT', timeFormat: 'H24' } });
  await page.api.syncFromServer();
  assert.equal(auth.calls.length, 1, 'loaded once per page');
});

test('account: save sends every field and caches the stored answer for this account only', async () => {
  const storage = memoryStorage({ partyhub_locale_guest: JSON.stringify({ locale: 'he', prefs: {} }) });
  const auth = account({ respond: (url, options) => ok(JSON.parse(options.body)) });
  const page = await load({ storage, authService: auth });
  assert.equal(page.api.selection().scope, 'account');
  await page.api.save({ locale: 'de', prefs: { weekStart: 'MON' } });
  assert.deepEqual(auth.calls.at(-1), { url: '/api/me/settings/language-region', method: 'PUT',
    body: { locale: 'de', formatRegion: null, dateFormat: null, timeFormat: null, numberRegion: null, weekStart: 'MON' } });
  assert.deepEqual(JSON.parse(storage.map.get('partyhub_locale_cache')), { userId: 7, locale: 'de', prefs: { weekStart: 'MON' } });
  assert.deepEqual(JSON.parse(storage.map.get('partyhub_locale_guest')), { locale: 'he', prefs: {} }, 'guest entry untouched');
});

test('account: a failed save restores the previous language and formats and keeps the cache', async () => {
  const cache = JSON.stringify({ userId: 7, locale: 'en', prefs: {} });
  const storage = memoryStorage({ partyhub_locale_cache: cache });
  const auth = account({ respond: () => ({ ok: false, status: 500, json: async () => ({}) }) });
  const page = await load({ storage, authService: auth });
  const seen = [];
  page.api.onChange(detail => seen.push(detail.locale));
  await assert.rejects(page.api.save({ locale: 'he', prefs: { timeFormat: 'H12' } }));
  assert.deepEqual(seen, ['he', 'en'], 'applied at once, then rolled back');
  assert.equal(page.api.language(), 'en');
  assert.equal(page.root.dir, 'ltr');
  assert.deepEqual(plain(page.api.prefs()), {});
  assert.equal(storage.map.get('partyhub_locale_cache'), cache);
});
