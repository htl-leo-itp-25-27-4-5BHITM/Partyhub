const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const web = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');
const resolveSource = fs.readFileSync(path.join(web, 'i18n/resolve.js'), 'utf8');
const bootSource = fs.readFileSync(path.join(web, 'i18n/boot.js'), 'utf8');
const real = require(path.join(web, 'i18n/registry.json'));

const COMPLETE = ['en', 'de', 'he', 'fr'];
const registry = {
  defaultLocale: 'en',
  languages: real.languages.map(l => ({ ...l, keycloak: l.keycloak || l.code, aliases: l.aliases || [],
    status: COMPLETE.includes(l.code) ? 'complete' : 'incomplete' })),
  catalogs: Object.fromEntries(COMPLETE.map(code => [code, { version: `v${code}`, namespaces: ['common', 'settings'] }])),
};

function storage(entries = {}) {
  const map = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]));
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, v) };
}

/** Runs resolve.js + boot.js like boot.generated.js does and records the page state. */
function boot({ languages = ['en-US'], local = {}, session = {}, ns = '', blocked = false } = {}) {
  const fetched = [];
  const classes = new Set();
  const root = { lang: 'en', dir: '', dataset: ns ? { i18nNs: ns } : {}, classList: {
    add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) } };
  const blockedStorage = { getItem() { throw new Error('blocked'); } };
  const window = { PARTYHUB_LOCALE_REGISTRY: registry };
  const context = {
    window, self: window, document: { documentElement: root },
    navigator: { languages, language: languages[0] },
    localStorage: blocked ? blockedStorage : storage(local),
    sessionStorage: blocked ? blockedStorage : storage(session),
    fetch: url => { fetched.push(url); return Promise.resolve({ ok: true, json: () => Promise.resolve({ url }) }); },
    setTimeout: () => 1, clearTimeout() {}, Intl, Promise, Object, Array, String, JSON, encodeURIComponent,
  };
  vm.runInNewContext(resolveSource, context);
  vm.runInNewContext(bootSource, context);
  return { root, classes, fetched, boot: window.partyhubI18nBoot };
}

test('Hebrew is applied synchronously: lang, rtl and hidden body before any catalog arrives', () => {
  const { root, classes, boot: state } = boot({ languages: ['he-IL'] });
  assert.equal(root.lang, 'he');
  assert.equal(root.dir, 'rtl');
  assert.ok(classes.has('i18n-pending'));
  assert.equal(state.locale, 'he');
  assert.equal(state.formatRegion, 'IL');
});

test('only the active language and English are fetched, from registry URLs', () => {
  const { fetched } = boot({ languages: ['de-AT'], ns: 'settings' });
  assert.deepEqual(fetched.sort(), [
    '/i18n/locales/de/common.json?v=vde', '/i18n/locales/de/settings.json?v=vde',
    '/i18n/locales/en/common.json?v=ven', '/i18n/locales/en/settings.json?v=ven',
  ]);
});

test('an unknown stored locale triggers no fetch derived from it', () => {
  const { fetched, root } = boot({ languages: ['fr-FR'], local: { partyhub_locale_guest: { locale: '../../admin' } } });
  assert.equal(root.lang, 'fr');
  assert.ok(fetched.every(url => url.startsWith('/i18n/locales/fr/') || url.startsWith('/i18n/locales/en/')), fetched.join());
  assert.ok(!fetched.some(url => url.includes('admin')));
});

test('unknown namespaces on the page make no request', () => {
  const { fetched } = boot({ ns: '../secrets nonexistent' });
  assert.deepEqual(fetched, ['/i18n/locales/en/common.json?v=ven']);
});

test('the guest choice beats the browser', () => {
  const { root, boot: state } = boot({ languages: ['de'], local: { partyhub_locale_guest: { locale: 'fr', prefs: { timeFormat: 'H24' } } } });
  assert.equal(root.lang, 'fr');
  assert.equal(state.source, 'guest');
  assert.deepEqual(state.prefs, { timeFormat: 'H24' });
});

test('the account cache applies only to the signed-in account that wrote it', () => {
  const local = { partyhub_locale_cache: { userId: 7, locale: 'de' } };
  assert.equal(boot({ local, session: { partyhub_current_user: { id: 7 } } }).root.lang, 'de');
  assert.equal(boot({ local, session: { partyhub_current_user: { id: 8 } } }).root.lang, 'en');
  assert.equal(boot({ local }).root.lang, 'en', 'logged out: the cache is not a guest choice');
});

test('blocked storage falls back to detection', () => {
  const { root } = boot({ languages: ['de-DE'], blocked: true });
  assert.equal(root.lang, 'de');
});

test('catalogs resolve to { language: { namespace: data } }', async () => {
  const { boot: state } = boot({ languages: ['de'] });
  const catalogs = await state.catalogs;
  assert.deepEqual(Object.keys(catalogs).sort(), ['de', 'en']);
  assert.deepEqual(Object.keys(catalogs.de), ['common']);
});
