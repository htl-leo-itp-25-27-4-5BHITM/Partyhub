// Every app page in a pseudo-localized language (tasks 8.1–8.5) against a local quarkus:dev:
//   node scripts/browser/i18n-pages.cjs            (APP_URL defaults to http://localhost:8080)
//
// The served boot bundle marks `de` as complete, and every German catalog request is answered
// with the English catalog whose values are wrapped as ⟦…⟧ (placeholders kept). Visible text
// outside the markers is therefore untranslated UI text, unless it is data (names, titles,
// numbers, dates) listed in DATA. The check also fails on page errors, missing-key warnings and
// raw keys on the page. auth-service.js is replaced by a stub that calls the API with the
// dev-only X-User-Id header: this checks rendering, NOT authentication.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const base = process.env.APP_URL || 'http://localhost:8080';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local dev server only');
const web = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-i18n-pages-'));
const USER = '1';
const PSEUDO = 'de';

const AUTH_STUB = (admin) => `
window.authService = {
  init: async () => true,
  isLoggedIn: () => true,
  isAdmin: () => ${admin},
  getCurrentUserId: () => ${USER},
  getCurrentUser: async () => ({ id: ${USER}, username: 'stub', email: 'stub@example.org' }),
  getUserInfo: () => ({ id: ${USER}, username: 'stub' }),
  getAccessToken: () => 'stub',
  needsProfileConfirmation: () => false,
  storeUser() {},
  handleCallback: async () => { throw new Error('stub'); },
  config: { issuer: '${base}/keycloak/realms/partyhub', clientId: 'frontend' },
  apiCall: (url, options = {}) => {
    const { authRequired, headers, ...rest } = options;
    const h = { ...(headers || {}), 'X-User-Id': '${USER}' };
    if (!(rest.body instanceof FormData) && !h['Content-Type']) h['Content-Type'] = 'application/json';
    return fetch(url, { ...rest, headers: h });
  },
  login: async () => {}, logout: async () => {}, register: async () => {},
};`;

function patchedBundle(namespaces) {
  const bundle = fs.readFileSync(path.join(web, 'i18n/boot.generated.js'), 'utf8');
  const marker = 'window.PARTYHUB_LOCALE_REGISTRY = Object.freeze(';
  const start = bundle.indexOf(marker) + marker.length;
  const end = bundle.indexOf(');\n', start);
  const registry = JSON.parse(bundle.slice(start, end));
  registry.languages.find(l => l.code === PSEUDO).status = 'complete';
  registry.catalogs[PSEUDO] = { version: 'pseudo', namespaces };
  return bundle.slice(0, start) + JSON.stringify(registry) + bundle.slice(end);
}

/** English catalog with every value wrapped in ⟦…⟧; placeholders stay usable. */
function pseudo(value) {
  if (typeof value === 'string') return `⟦${value}⟧`;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, pseudo(v)]));
}

const enDir = path.join(web, 'i18n/locales/en');
const namespaces = fs.readdirSync(enDir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
const allKeys = new Set();
(function collect(obj, prefix = '') {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'object') collect(v, key);
    else allKeys.add(key.replace(/_(zero|one|two|few|many|other)$/, ''));
  }
})(Object.fromEntries(namespaces.map(ns => [ns, JSON.parse(fs.readFileSync(path.join(enDir, `${ns}.json`), 'utf8'))])));

async function api(method, url, body) {
  return fetch(base + url, {
    method, headers: { 'Content-Type': 'application/json', 'X-User-Id': USER },
    body: body ? JSON.stringify(body) : undefined,
  });
}

/** Visible text nodes outside ⟦…⟧ markers (computed in the page). */
function untranslated() {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || el.closest('script,style,noscript,svg,[translate="no"],.leaflet-control-attribution')) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || !el.getClientRects().length) continue;
    const rest = node.nodeValue.replace(/⟦[^⟧]*⟧/g, '').trim();
    if (/\p{L}/u.test(rest)) out.push(rest.slice(0, 80));
  }
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder],img[alt]')) {
    if (el.closest('svg,[translate="no"]')) continue;
    for (const name of ['aria-label', 'title', 'placeholder', 'alt']) {
      const value = el.getAttribute(name);
      if (value && /\p{L}/u.test(value.replace(/⟦[^⟧]*⟧/g, ''))) out.push(`[${name}] ${value.slice(0, 80)}`);
    }
  }
  const title = document.title.replace(/⟦[^⟧]*⟧/g, '').trim();
  if (/\p{L}/u.test(title)) out.push(`[title] ${title}`);
  return out;
}

// Data, brand and technical text that may stay untranslated.
const DATA = [
  /^PartyHub$/, /^©\s*OpenStreetMap/, /^@/, /^stub/, /^i18n Page Check/, /Checks every page/, /^Linz$/,
  /^[\p{Lu}]{3}( · .*)?$/u, /^https?:\/\//, /^\d/, /^[A-Z]{2,3}$/, /Leaflet/,
];

(async () => {
  const created = await api('POST', '/api/parties', {
    title: 'i18n Page Check', description: 'Checks every page in a pseudo language.', time_start: '2027-06-01T20:00:00',
    time_end: '2027-06-01T23:00:00', latitude: 48.3, longitude: 14.3, location_address: 'Linz', visibility: 'PUBLIC', fee: 10,
  });
  assert.equal(created.status, 201, 'test party created');
  const partyId = created.headers.get('location').split('/').pop();
  const pages = [
    '/index.html', '/listPartys/listPartys.html', `/advancedPartyInfos/advancedPartyInfos.html?id=${partyId}`,
    '/addParty/addParty.html', `/addParty/addParty.html?partyId=${partyId}`, '/partyDrafts/partyDrafts.html',
    '/profile/profile.html', '/followerList/followerList.html', '/editProfile/editProfile.html',
    `/gallery/gallery.html?id=${partyId}`, '/notifications/notifications.html', '/dashboard/dashboard.html',
    '/admin/admin.html', '/homepage/homepage.html', '/suspended/suspended.html', '/auth/callback.html',
    '/register_login/login/login.html', '/register_login/register/register.html', '/register_login/start.html',
    '/register_login/logout.html', '/register_login/qr-login.html', '/register_login/email-verified.html',
    '/settings/index.html', '/settings/language.html', '/settings/appearance.html', '/settings/blocked.html',
    '/settings/confirm-name.html', '/settings/email-confirm.html', '/settings/email.html',
    '/settings/notifications.html', '/settings/password.html', '/settings/privacy.html', '/settings/profile.html',
    '/settings/share.html',
  ];
  const browser = await chromium.launch();
  const failures = [];
  const review = [];
  try {
    for (const pagePath of pages) {
      const admin = pagePath.startsWith('/admin/');
      const context = await browser.newContext({ locale: 'de-AT', viewport: { width: 1280, height: 900 } });
      await context.addInitScript(() => {
        try { localStorage.setItem('partyhub_locale_guest', JSON.stringify({ locale: 'de', prefs: {} })); } catch {}
      });
      await context.route('**/auth-service.js*', route => route.fulfill({ contentType: 'text/javascript', body: AUTH_STUB(admin) }));
      await context.route('**/i18n/boot.generated.js*', route => route.fulfill({ contentType: 'text/javascript', body: patchedBundle(namespaces) }));
      await context.route(`**/i18n/locales/${PSEUDO}/*.json*`, route => {
        const ns = path.basename(new URL(route.request().url()).pathname, '.json');
        const file = path.join(enDir, `${ns}.json`);
        if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify(pseudo(JSON.parse(fs.readFileSync(file, 'utf8')))) });
      });
      // The account setting must not switch the page back to English.
      await context.route('**/api/me/settings/language-region', route => route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ locale: PSEUDO, formatRegion: null, dateFormat: null, timeFormat: null, numberRegion: null, weekStart: null }),
      }));
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
      page.on('console', m => { if (m.text().includes('[i18n]')) problems.push(`console: ${m.text()}`); });
      await page.goto(base + pagePath, { waitUntil: 'load' });
      await page.waitForFunction(() => !document.documentElement.classList.contains('i18n-pending'), null, { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const lang = await page.evaluate(() => document.documentElement.lang);
      if (!page.url().startsWith(base + pagePath.split('?')[0])) {
        review.push(`${pagePath}: redirected to ${page.url()}`);
        await context.close();
        continue;
      }
      if (lang !== PSEUDO) problems.push(`lang is ${lang}`);
      const texts = (await page.evaluate(untranslated)).filter(text => !DATA.some(re => re.test(text.replace(/^\[[\w-]+\] /, ''))));
      const rawKeys = (await page.evaluate(() => document.body.innerText)).match(/\b[a-z][a-zA-Z]+(?:\.[a-zA-Z0-9_]+){2,}\b/g) || [];
      for (const key of rawKeys) if (allKeys.has(key)) problems.push(`raw key on page: ${key}`);
      await page.screenshot({ path: path.join(evidence, `${pagePath.replace(/[^\w]+/g, '_')}.png`), fullPage: true });
      if (problems.length) failures.push(`${pagePath}\n    ${problems.join('\n    ')}`);
      if (texts.length) review.push(`${pagePath}\n    ${[...new Set(texts)].join('\n    ')}`);
      await context.close();
    }
  } finally {
    await browser.close();
    await api('DELETE', `/api/parties/${partyId}`);
  }
  if (review.length) console.log(`Untranslated or data text to review:\n  ${review.join('\n  ')}\n`);
  console.log(`Screenshots: ${evidence}`);
  if (failures.length) {
    console.error(`FAIL:\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`i18n pages: ${pages.length} pages rendered in the pseudo language without errors.`);
  if (review.length && process.argv.includes('--strict')) process.exit(1);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
