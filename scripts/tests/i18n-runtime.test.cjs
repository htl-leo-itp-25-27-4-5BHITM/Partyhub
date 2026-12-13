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
    { code: 'en', dir: 'ltr', status: 'complete', aliases: [] },
    { code: 'de', dir: 'ltr', status: 'complete', aliases: [] },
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
    matches: () => false,
    set innerHTML(_) { throw new Error('innerHTML must not be used'); },
  };
}

async function load({ locale = 'en', elements = [], hostname = 'example.org' } = {}) {
  const warnings = [];
  const events = [];
  const root = { lang: locale, dir: 'ltr' };
  const document = {
    documentElement: root,
    querySelectorAll: () => elements.filter(e => e.getAttribute('data-i18n') !== null || e.getAttribute('data-i18n-attr') !== null),
  };
  let revealed = false;
  const context = {
    document, navigator: { languages: ['en-US'], language: 'en-US' },
    location: { hostname },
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
  assert.equal(api.t('party.card.host', { name: 'Tom & <Jerry>' }), 'Veranstaltet von Tom & <Jerry>');
  assert.equal(api.t('party.card.guests', { count: 1 }), '1 Gast');
  assert.equal(api.t('party.card.guests', { count: 3 }), '3 Gäste');
});

test('Arabic selects all six CLDR plural forms', async () => {
  const { api } = await load({ locale: 'ar' });
  const forms = [0, 1, 2, 5, 11, 100].map(count => api.t('party.card.guests', { count }));
  assert.deepEqual(forms, ['zero', 'one', 'two', 'few', 'many', 'other']);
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
