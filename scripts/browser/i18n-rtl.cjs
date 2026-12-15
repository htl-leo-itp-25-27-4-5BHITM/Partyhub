// Right-to-left layout and key-based notifications (tasks 8.4 and 8.6) against a local quarkus:dev:
//   node scripts/browser/i18n-rtl.cjs            (APP_URL defaults to http://localhost:8080)
//
// 1. A seed user follows the public seed user, which stores a `notifications.follow.followsYou`
//    notification. The inbox is rendered in a pseudo German (English catalog wrapped in ⟦…⟧):
//    the follow notification must appear as ⟦…⟧ text with the actor's name, i.e. from its key.
// 2. Home, party detail, settings, language settings and notifications are rendered in `ar` and
//    `he` at phone and desktop width. Until group 9 adds the translations, the catalogs are the
//    English ones transliterated into Arabic/Hebrew letters (placeholders kept), so the text is
//    really right-to-left. Checked: `dir=rtl`, no horizontal page overflow, mirrored directional
//    icons, no page errors or missing keys. Screenshots are written for review.
//
// auth-service.js is replaced by a stub that calls the API with the dev-only X-User-Id header:
// this checks rendering, NOT authentication. The follow, notification and party it creates are
// removed again at the end.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const base = process.env.APP_URL || 'http://localhost:8080';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local dev server only');
const web = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-i18n-rtl-'));
const enDir = path.join(web, 'i18n/locales/en');
const namespaces = fs.readdirSync(enDir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
const PLURALS = ['zero', 'one', 'two', 'few', 'many', 'other'];
const SCRIPT = {
  ar: 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي',
  he: 'אבגדהוזחטיכלמנסעפצקרשת',
};

const AUTH_STUB = (user) => `
window.authService = {
  init: async () => true,
  isLoggedIn: () => true,
  isAdmin: () => false,
  getCurrentUserId: () => ${user},
  getCurrentUser: async () => ({ id: ${user}, username: 'stub', email: 'stub@example.org' }),
  getUserInfo: () => ({ id: ${user}, username: 'stub' }),
  getAccessToken: () => 'stub',
  needsProfileConfirmation: () => false,
  storeUser() {},
  handleCallback: async () => { throw new Error('stub'); },
  config: { issuer: '${base}/keycloak/realms/partyhub', clientId: 'frontend' },
  apiCall: (url, options = {}) => {
    const { authRequired, headers, ...rest } = options;
    const h = { ...(headers || {}), 'X-User-Id': '${user}' };
    if (!(rest.body instanceof FormData) && !h['Content-Type']) h['Content-Type'] = 'application/json';
    return fetch(url, { ...rest, headers: h });
  },
  login: async () => {}, logout: async () => {}, register: async () => {},
};`;

function patchedBundle(code) {
  const bundle = fs.readFileSync(path.join(web, 'i18n/boot.generated.js'), 'utf8');
  const marker = 'window.PARTYHUB_LOCALE_REGISTRY = Object.freeze(';
  const start = bundle.indexOf(marker) + marker.length;
  const end = bundle.indexOf(');\n', start);
  const registry = JSON.parse(bundle.slice(start, end));
  registry.languages.find(l => l.code === code).status = 'complete';
  registry.catalogs[code] = { version: 'pseudo', namespaces };
  return bundle.slice(0, start) + JSON.stringify(registry) + bundle.slice(end);
}

/** Maps every catalog string, keeping {{placeholders}} and $t(nesting); adds all plural forms. */
function mapCatalog(value, text) {
  if (typeof value === 'string') return text(value);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = mapCatalog(v, text);
    const plural = k.match(/^(.*)_other$/);
    if (plural) for (const form of PLURALS) out[`${plural[1]}_${form}`] ??= out[k];
  }
  return out;
}
const outsidePlaceholders = (fn) => (s) => s.split(/(\{\{[^}]*\}\}|\$t\([^)]*\))/).map((part, i) => (i % 2 ? part : fn(part))).join('');
const wrap = (s) => `⟦${s}⟧`;
const transliterate = (letters) => outsidePlaceholders(s => s.replace(/[A-Za-z]/g, c => letters[(c.toLowerCase().charCodeAt(0) - 97) % letters.length]));

async function api(user, method, url, body) {
  return fetch(base + url, {
    method, headers: { 'Content-Type': 'application/json', 'X-User-Id': String(user) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function newContext(browser, { code, text, user, viewport }) {
  const context = await browser.newContext({ locale: code, viewport });
  await context.addInitScript((locale) => {
    try { localStorage.setItem('partyhub_locale_guest', JSON.stringify({ locale, prefs: {} })); } catch {}
  }, code);
  await context.route('**/auth-service.js*', route => route.fulfill({ contentType: 'text/javascript', body: AUTH_STUB(user) }));
  await context.route('**/i18n/boot.generated.js*', route => route.fulfill({ contentType: 'text/javascript', body: patchedBundle(code) }));
  await context.route(`**/i18n/locales/${code}/*.json*`, route => {
    const ns = path.basename(new URL(route.request().url()).pathname, '.json');
    const file = path.join(enDir, `${ns}.json`);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(mapCatalog(JSON.parse(fs.readFileSync(file, 'utf8')), text)) });
  });
  await context.route('**/api/me/settings/language-region', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ locale: code, formatRegion: null, dateFormat: null, timeFormat: null, numberRegion: null, weekStart: null }),
  }));
  return context;
}

async function open(context, pagePath, problems) {
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
  page.on('console', m => { if (m.text().includes('[i18n]')) problems.push(`console: ${m.text()}`); });
  await page.goto(base + pagePath, { waitUntil: 'load' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('i18n-pending'), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return page;
}

(async () => {
  // The public seed account receives the follow; the follower is any seed user not following it yet.
  let target = null;
  for (let id = 1; id <= 20 && !target; id++) {
    const res = await api(id, 'GET', `/api/users/${id}`);
    if (res.ok && (await res.json()).isPrivate === false) target = id;
  }
  assert.ok(target, 'a public seed user exists');
  const followers = new Set((await (await api(target, 'GET', `/api/users/${target}/followers`)).json()).map(u => u.id));
  const follower = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(id => id !== target && !followers.has(id));
  const actor = (await (await api(follower, 'GET', `/api/users/${follower}`)).json()).displayName;
  const before = new Set((await (await api(target, 'GET', '/api/notifications')).json()).map(n => n.id));
  assert.equal((await api(follower, 'POST', `/api/users/${follower}/follow?targetUserId=${target}`)).status, 201, 'follow created');
  const created = await api(target, 'POST', '/api/parties', {
    title: 'RTL Check Party', description: 'A Latin description inside a right-to-left layout.', time_start: '2027-06-01T20:00:00',
    time_end: '2027-06-01T23:00:00', latitude: 48.3, longitude: 14.3, location_address: 'Linz', visibility: 'PUBLIC', fee: 10,
  });
  assert.equal(created.status, 201, 'test party created');
  const partyId = created.headers.get('location').split('/').pop();

  const browser = await chromium.launch();
  const failures = [];
  try {
    // 8.4: the follow notification is rendered from its key.
    const notification = (await (await api(target, 'GET', '/api/notifications')).json()).find(n => !before.has(n.id));
    assert.equal(notification?.messageKey, 'notifications.follow.followsYou', 'stored with its key');
    {
      const problems = [];
      const context = await newContext(browser, { code: 'de', text: wrap, user: target, viewport: { width: 1280, height: 900 } });
      const page = await open(context, '/notifications/notifications.html', problems);
      const texts = await page.locator('body').innerText();
      const expected = wrap(JSON.parse(fs.readFileSync(path.join(enDir, 'notifications.json'), 'utf8'))
        .notifications.follow.followsYou.replace('{{actor}}', `⁨${actor}⁩`));
      if (!texts.includes(expected)) problems.push(`follow notification not rendered from its key; expected ${JSON.stringify(expected)}`);
      if (texts.includes(notification.message)) problems.push('the stored English fallback text is shown');
      await page.screenshot({ path: path.join(evidence, 'de_follow-notification.png'), fullPage: true });
      if (problems.length) failures.push(`de /notifications\n    ${problems.join('\n    ')}`);
      await context.close();
    }

    // 8.6: right-to-left layout.
    const pages = [
      ['home', '/index.html'],
      ['party-detail', `/advancedPartyInfos/advancedPartyInfos.html?id=${partyId}`],
      ['settings', '/settings/index.html'],
      ['language', '/settings/language.html'],
      ['notifications', '/notifications/notifications.html'],
    ];
    for (const code of ['ar', 'he']) {
      for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
        const context = await newContext(browser, { code, text: transliterate(SCRIPT[code]), user: target, viewport });
        for (const [name, pagePath] of pages) {
          const problems = [];
          const page = await open(context, pagePath, problems);
          const state = await page.evaluate(() => ({
            dir: document.documentElement.dir,
            lang: document.documentElement.lang,
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            icons: [...document.querySelectorAll('.icon-directional')]
              .filter(el => el.getClientRects().length)
              .map(el => getComputedStyle(el).scale),
          }));
          if (state.dir !== 'rtl' || state.lang !== code) problems.push(`html lang/dir is ${state.lang}/${state.dir}`);
          if (state.overflow > 1) problems.push(`page scrolls horizontally by ${state.overflow}px`);
          const unmirrored = state.icons.filter(scale => scale !== '-1 1');
          if (unmirrored.length) problems.push(`${unmirrored.length} directional icon(s) not mirrored`);
          await page.screenshot({ path: path.join(evidence, `${code}_${viewport.width}_${name}.png`), fullPage: true });
          if (problems.length) failures.push(`${code} ${viewport.width}px ${pagePath}\n    ${problems.join('\n    ')}`);
          await page.close();
        }
        await context.close();
      }
    }
  } finally {
    await browser.close();
    await api(target, 'DELETE', `/api/parties/${partyId}`);
    await api(target, 'DELETE', `/api/users/${target}/followers/${follower}`);
    for (const n of (await (await api(target, 'GET', '/api/notifications')).json())) {
      if (!before.has(n.id)) await api(target, 'DELETE', `/api/notifications/${n.id}`);
    }
  }
  console.log(`Screenshots: ${evidence}`);
  if (failures.length) {
    console.error(`FAIL:\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  console.log('i18n RTL: follow notification rendered from its key; 5 pages in ar and he at 390/1280 px without overflow or errors.');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
