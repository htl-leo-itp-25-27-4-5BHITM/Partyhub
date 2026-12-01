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
