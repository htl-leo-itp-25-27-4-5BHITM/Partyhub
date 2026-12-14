const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const app = fs.readFileSync(path.join(root, 'src/main/resources/META-INF/resources/theme-boot.js'), 'utf8');
const login = fs.readFileSync(path.join(root, 'keycloak/themes/partyhub/login/resources/js/theme.js'), 'utf8');

function run(source, { cookie = '', cached, dark = false, blocked = false, protocol = 'http:', auth } = {}) {
  const listeners = {};
  const media = { matches: dark, addEventListener: (_, fn) => { listeners.os = fn; } };
  const document = { documentElement: { dataset: {}, style: {} }, querySelector: () => null };
  let jar = cookie;
  Object.defineProperty(document, 'cookie', {
    get() { if (blocked) throw Error('blocked'); return jar; },
    set(value) { if (blocked) throw Error('blocked'); jar = value; },
  });
  const storage = new Map(cached ? [['partyhub_theme', JSON.stringify(cached)]] : []);
  const window = {
    document, location: { protocol }, authService: auth,
    matchMedia: () => media, dispatchEvent() {},
    addEventListener: (event, fn) => { listeners[event] = fn; },
  };
  vm.runInNewContext(source, {
    window, document, CustomEvent: class {},
    localStorage: {
      getItem: key => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
    },
  });
  return { window, document, listeners, storage, cookie: () => jar, os(value) { media.matches = value; listeners.os(); } };
}

for (const preference of ['LIGHT', 'DARK', 'SYSTEM', '', 'INVALID', '%ZZ']) {
  for (const dark of [true, false]) {
    test(`Keycloak resolves ${preference || 'absent'} with OS ${dark ? 'dark' : 'light'}`, () => {
      const page = run(login, { cookie: preference ? `other=1; partyhub_theme=${preference}; last=2` : '', dark });
      const expected = preference === 'LIGHT' ? 'light' : preference === 'DARK' ? 'dark' : dark ? 'dark' : 'light';
      assert.equal(page.document.documentElement.dataset.theme, expected);
      assert.equal(page.document.documentElement.style.colorScheme, expected);
      page.os(!dark);
      assert.equal(page.document.documentElement.dataset.theme,
        ['LIGHT', 'DARK'].includes(preference) ? expected : dark ? 'light' : 'dark');
    });
  }
}

test('blocked cookies still follow system', () => {
  const page = run(login, { blocked: true });
  assert.equal(page.document.documentElement.dataset.theme, 'light');
  page.os(true);
  assert.equal(page.document.documentElement.dataset.theme, 'dark');
});

test('app migrates cache to enum-only persistent cookie; HTTPS uses Secure', () => {
  const page = run(app, { cached: { theme: 'LIGHT', userId: 42 }, protocol: 'https:' });
  assert.equal(page.cookie(), 'partyhub_theme=LIGHT; Path=/; SameSite=Lax; Max-Age=31536000; Secure');
  assert.ok(!page.cookie().includes('42'));
  page.storage.set('partyhub_theme', JSON.stringify({ theme: 'DARK', userId: 15 }));
  page.listeners.storage({ key: 'partyhub_theme' });
  assert.match(page.cookie(), /^partyhub_theme=DARK;/);
});

test('server preference refreshes cookie even when appearance already matches', async () => {
  const page = run(app, { cached: { theme: 'LIGHT' }, auth: {
    init: async () => {}, isLoggedIn: () => true, getCurrentUser: async () => ({ id: 1 }),
    apiCall: async () => ({ ok: true, json: async () => ({ theme: 'LIGHT' }) }),
  } });
  page.document.cookie = 'partyhub_theme=DARK';
  await page.window.partyhubTheme.syncFromServer();
  assert.match(page.cookie(), /^partyhub_theme=LIGHT;/);
});

for (const networkError of [false, true]) {
  test(`failed save restores appearance and cookie (${networkError ? 'network' : 'HTTP'})`, async () => {
    const page = run(app, { cached: { theme: 'DARK' }, auth: {
      apiCall: async () => { if (networkError) throw Error('offline'); return { ok: false, status: 500 }; },
    } });
    await assert.rejects(page.window.partyhubTheme.save('LIGHT'));
    assert.equal(page.document.documentElement.dataset.theme, 'dark');
    assert.match(page.cookie(), /^partyhub_theme=DARK;/);
    assert.equal(JSON.parse(page.storage.get('partyhub_theme')).theme, 'DARK');
  });
}

test('successful save propagates to Keycloak; blocked cookies do not break app', async () => {
  const page = run(app, { auth: { apiCall: async () => ({ ok: true }), getCurrentUserId: () => 10 } });
  await page.window.partyhubTheme.save('LIGHT');
  const keycloak = run(login, { cookie: page.cookie(), dark: true });
  assert.equal(keycloak.document.documentElement.dataset.theme, 'light');
  assert.equal(JSON.parse(page.storage.get('partyhub_theme')).theme, 'LIGHT');
  assert.doesNotThrow(() => run(app, { blocked: true }));
});

// --- Language switcher and bundles (keycloak-localization spec) ---------------------------------
const themeDir = path.join(root, 'keycloak/themes/partyhub');
const template = fs.readFileSync(path.join(themeDir, 'login/template.ftl'), 'utf8');
const registry = JSON.parse(fs.readFileSync(path.join(root, 'src/main/resources/META-INF/resources/i18n/registry.json'), 'utf8'));
const kcCode = (lang) => lang.keycloak || lang.code;
const readProps = (rel) => fs.readFileSync(path.join(themeDir, rel), 'utf8');

test('the switcher is a <details> disclosure built only from Keycloak locale URLs', () => {
  const nav = template.slice(template.indexOf('<nav class="ph-locale"'), template.indexOf('</nav>') + 6);
  assert.ok(nav.length > 100, 'switcher markup present');
  assert.match(template, /<#if realm\.internationalizationEnabled && locale\.supported\?size gt 1>\s*<nav class="ph-locale"/);
  assert.match(nav, /<details class="ph-locale-menu" data-locale-switcher>/);
  assert.match(nav, /<summary class="ph-locale-toggle"/);
  assert.match(nav, /<#list locale\.supported as l>/);
  assert.deepEqual([...nav.matchAll(/href="([^"]*)"/g)].map((m) => m[1]), ['${l.url}'], 'no other link targets');
  assert.match(nav, /lang="\$\{l\.languageTag\}" hreflang="\$\{l\.languageTag\}"/);
  assert.match(nav, /<#if l\.languageTag == locale\.currentLanguageTag> aria-current="true"<\/#if>/);
  assert.match(nav, /aria-label="\$\{msg\("partyHubLocaleLabel"\)\}"/);
  assert.match(nav, /<span lang="\$\{locale\.currentLanguageTag\}">/);
  assert.match(template, /<img class="ph-locale-flag"[^>]*alt="" aria-hidden="true"/);
  assert.match(template, /^  PartyHub override of Keycloak 26\.5\.0 theme\/base\/login\/template\.ftl\.$/m);
  assert.ok(template.indexOf('<nav class="ph-locale"') < template.indexOf('${properties.kcLoginClass!}'), 'switcher sits outside the card');
  const properties = readProps('login/theme.properties');
  assert.match(properties, /^scripts=.*js\/locale-switcher\.js.*js\/locale-form-keep\.js/m);
});

test('every registry language has a switcher label, a flag and, once complete, both bundles', () => {
  const loginEn = readProps('login/messages/messages_en.properties');
  const loginProps = readProps('login/theme.properties');
  for (const lang of registry.languages) {
    const code = kcCode(lang);
    assert.ok(loginEn.split('\n').includes(`locale_${code}=${lang.endonym}`), `${code} label`);
    assert.match(loginProps, new RegExp(`^partyhubFlag_${code}=${lang.flag}$`, 'm'), `${code} flag property`);
    assert.ok(fs.existsSync(path.join(themeDir, `login/resources/flags/${lang.flag}.svg`)), `${lang.flag}.svg`);
    if (lang.status !== 'complete') continue;
    for (const type of ['login', 'email']) {
      const bundle = path.join(themeDir, `${type}/messages/messages_${code.replace('-', '_')}.properties`);
      assert.ok(fs.existsSync(bundle), `${type} bundle for complete language ${code}`);
    }
  }
  const complete = registry.languages.filter((l) => l.status === 'complete').map(kcCode).join(',');
  assert.match(loginProps, new RegExp(`^locales=${complete}$`, 'm'));
});

/** Runs locale-form-keep.js against a minimal fake DOM. */
function formKeep({ pageId = 'login-register', stored, values = {} } = {}) {
  const source = fs.readFileSync(path.join(themeDir, 'login/resources/js/locale-form-keep.js'), 'utf8');
  const fields = [
    { name: 'firstName', type: 'text', id: 'firstName', autocomplete: 'given-name' },
    { name: 'lastName', type: 'text', id: 'lastName', autocomplete: 'family-name' },
    { name: 'email', type: 'email', id: 'email', autocomplete: 'email' },
    { name: 'username', type: 'text', id: 'username', autocomplete: 'username' },
    { name: 'password', type: 'password', id: 'password', autocomplete: 'new-password' },
    { name: 'password-confirm', type: 'password', id: 'password-confirm', autocomplete: 'new-password' },
  ].map((field) => ({ ...field, value: values[field.name] ?? '' }));
  const session = new Map(stored ? [['partyhub_kc_form', JSON.stringify(stored)]] : []);
  const listeners = {};
  const document = {
    readyState: 'complete',
    body: { dataset: { pageId } },
    querySelector: (selector) => fields.find((f) => selector === `form input[name="${f.name}"]`) ?? null,
    addEventListener: (event, fn) => { listeners[event] = fn; },
  };
  const sessionStorage = {
    getItem: (key) => session.get(key) ?? null,
    setItem: (key, value) => session.set(key, value),
    removeItem: (key) => session.delete(key),
  };
  vm.runInNewContext(source, { document, sessionStorage });
  const field = (name) => fields.find((f) => f.name === name);
  const click = (selector) => listeners.click({ target: { closest: (s) => (s === selector ? {} : null) } });
  return { field, click, session };
}

test('a switcher click stores only name, e-mail and username, never passwords', () => {
  const page = formKeep({ values: { firstName: 'Zoë', lastName: "O'Brien", email: 'z@example.com', username: 'zoe', password: 'Secret-2026!', 'password-confirm': 'Secret-2026!' } });
  page.click('.ph-other');
  assert.equal(page.session.size, 0, 'other clicks store nothing');
  page.click('.ph-locale-item');
  const saved = JSON.parse(page.session.get('partyhub_kc_form'));
  assert.deepEqual(saved, { page: 'login-register', values: { username: 'zoe', email: 'z@example.com', firstName: 'Zoë', lastName: "O'Brien" } });
  assert.ok(!page.session.get('partyhub_kc_form').includes('Secret'));
});

test('restore fills empty fields of the same page and deletes the entry at once', () => {
  const stored = { page: 'login-register', values: { email: 'z@example.com', username: 'zoe', password: 'leak' } };
  const page = formKeep({ stored, values: { username: 'typed' } });
  assert.equal(page.field('email').value, 'z@example.com');
  assert.equal(page.field('username').value, 'typed', 'existing input wins');
  assert.equal(page.field('password').value, '', 'passwords are never restored');
  assert.equal(page.session.size, 0);
  const other = formKeep({ pageId: 'login-login', stored });
  assert.equal(other.field('email').value, '', 'another step gets nothing');
  assert.equal(other.session.size, 0);
});
