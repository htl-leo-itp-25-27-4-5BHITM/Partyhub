// Party currency selector (task 5.4/5.5) against a local quarkus:dev server:
//   node scripts/browser/party-currency.cjs
// auth-service.js is replaced by a stub that calls the API with the dev-only X-User-Id header.
// This checks the form, its requests and the stored result - NOT authentication.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.APP_URL || 'http://localhost:8080';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local dev server only');
const USER = '1';

const AUTH_STUB = `
window.authService = {
  init: async () => true,
  isLoggedIn: () => true,
  isAdmin: () => false,
  getCurrentUserId: () => ${USER},
  getCurrentUser: async () => ({ id: ${USER}, username: 'stub' }),
  getUserInfo: () => ({ id: ${USER}, username: 'stub' }),
  getAccessToken: () => 'stub',
  needsProfileConfirmation: () => false,
  apiCall: (url, options = {}) => {
    const { authRequired, headers, ...rest } = options;
    const h = { ...(headers || {}), 'X-User-Id': '${USER}' };
    if (!(rest.body instanceof FormData) && !h['Content-Type']) h['Content-Type'] = 'application/json';
    return fetch(url, { ...rest, headers: h });
  },
  login: async () => {}, logout: async () => {}, register: async () => {},
};`;

async function api(method, path, body) {
  const response = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', 'X-User-Id': USER },
    body: body ? JSON.stringify(body) : undefined,
  });
  return response;
}

(async () => {
  const created = await api('POST', '/api/parties', {
    title: 'Currency UI Check', description: 'Checks the currency selector.', time_start: '2027-06-01T20:00:00', time_end: '2027-06-01T23:00:00',
    latitude: 48.3, longitude: 14.3, location_address: 'Linz', visibility: 'PUBLIC', fee: 10,
  });
  assert.equal(created.status, 201);
  const partyId = created.headers.get('location').split('/').pop();
  const browser = await chromium.launch();
  const problems = [];
  try {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
    await context.route('**/auth-service.js*', route => route.fulfill({ contentType: 'text/javascript', body: AUTH_STUB }));
    const page = await context.newPage();
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));

    // --- Edit: EUR preselected, switch to USD, save ---
    await page.goto(`${base}/addParty/addParty.html?partyId=${partyId}`);
    await page.waitForFunction(() => document.getElementById('feeCurrency')?.options.length > 100);
    await page.waitForFunction(() => document.querySelector('input[name="title"]')?.value === 'Currency UI Check');
    assert.equal(await page.inputValue('#feeCurrency'), 'EUR', 'edit preselects the stored currency');
    const firstThree = await page.$$eval('#feeCurrency option', os => os.slice(0, 3).map(o => o.value));
    assert.deepEqual(firstThree, ['EUR', 'USD', 'GBP']);
    assert.equal(await page.$eval('#feeCurrency option', o => o.textContent), 'EUR · Euro');
    await page.selectOption('#feeCurrency', 'USD', { force: true });
    let putBody = null;
    page.on('request', r => { if (r.method() === 'PUT' && r.url().endsWith(`/api/parties/${partyId}`)) putBody = JSON.parse(r.postData()); });
    for (let i = 0; i < 8 && !putBody; i++) {
      await page.click('#continueBtn');
      await page.waitForTimeout(500);
    }
    assert.ok(putBody, 'the edit was saved');
    assert.equal(putBody.feeCurrency, 'USD');
    const stored = await (await api('GET', `/api/parties/${partyId}`)).json();
    assert.equal(stored.feeCurrency, 'USD');
    assert.equal(stored.fee, 10);
    console.log('edit EUR -> USD: ok');

    // --- New party: EUR default, decimals follow the currency, draft keeps GBP ---
    await page.goto(`${base}/addParty/addParty.html`);
    await page.waitForFunction(() => document.getElementById('feeCurrency')?.options.length > 100);
    assert.equal(await page.inputValue('#feeCurrency'), 'EUR', 'new parties preselect EUR');
    assert.equal(await page.getAttribute('input[name="entry_costs"]', 'step'), '0.01');
    await page.selectOption('#feeCurrency', 'JPY', { force: true });
    assert.equal(await page.getAttribute('input[name="entry_costs"]', 'step'), '1');
    await page.selectOption('#feeCurrency', 'KWD', { force: true });
    assert.equal(await page.getAttribute('input[name="entry_costs"]', 'step'), '0.001');
    await page.selectOption('#feeCurrency', 'GBP', { force: true });
    await page.fill('input[name="title"]', 'Pub Quiz Draft');
    await page.$eval('input[name="entry_costs"]', el => { el.value = '7.5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.click('#saveDraft');
    await page.waitForFunction(() => new URL(location.href).searchParams.get('draft'));
    const draftUrl = page.url();
    await page.goto(draftUrl);
    await page.waitForFunction(() => document.querySelector('input[name="title"]')?.value === 'Pub Quiz Draft');
    assert.equal(await page.inputValue('#feeCurrency'), 'GBP', 'the draft keeps GBP');
    assert.equal(await page.inputValue('input[name="entry_costs"]'), '7.5');
    // Remove the draft again.
    await page.evaluate(() => {
      const id = new URL(location.href).searchParams.get('draft');
      window.PartyDrafts.forUser(window.authService.getCurrentUserId()).remove(id);
    });
    console.log('new party + draft: ok');
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
    const deleted = await api('DELETE', `/api/parties/${partyId}`);
    console.log('cleanup delete:', deleted.status);
  }
})().catch(e => { console.error(e); process.exit(1); });
