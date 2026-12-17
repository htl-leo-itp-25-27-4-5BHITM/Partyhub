// Member list of a private party with guests who joined without an invitation, against a local quarkus:dev server:
//   APP_URL=http://localhost:8080 node scripts/browser/private-party-guests.cjs
// auth-service.js is replaced by a stub that calls the API with the dev-only X-User-Id header.
// This checks the member list - NOT authentication.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.APP_URL || 'http://localhost:8080';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local dev server only');
const HOST = '1', GUEST = '2', INVITEE = '3'; // seed users 1↔2 and 1↔3 follow each other

const authStub = user => `
window.authService = {
  init: async () => true,
  isLoggedIn: () => true,
  isAdmin: () => false,
  getCurrentUserId: () => ${user},
  getCurrentUser: async () => ({ id: ${user}, username: 'stub' }),
  getUserInfo: () => ({ id: ${user}, username: 'stub' }),
  getAccessToken: () => 'stub',
  needsProfileConfirmation: () => false,
  apiCall: (url, options = {}) => {
    const { authRequired, headers, ...rest } = options;
    const h = { ...(headers || {}), 'X-User-Id': '${user}' };
    if (!(rest.body instanceof FormData) && !h['Content-Type']) h['Content-Type'] = 'application/json';
    return fetch(url, { ...rest, headers: h });
  },
  login: async () => {}, logout: async () => {}, register: async () => {},
};`;

async function api(user, method, path, body) {
  return fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', 'X-User-Id': user },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const party = visibility => ({
  title: 'Private Guests Check', description: 'Checks the member list.', time_start: '2027-07-01T20:00:00',
  time_end: '2027-07-01T23:00:00', latitude: 48.3, longitude: 14.3, location_address: 'Linz', visibility, fee: 0,
});

async function displayName(user) {
  const response = await api(user, 'GET', `/api/users/${user}`);
  assert.equal(response.status, 200);
  const body = await response.json();
  return body.displayName || body.display_name || body.username;
}

async function memberList(browser, user, partyId) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
  await context.route('**/auth-service.js*', route => route.fulfill({ contentType: 'text/javascript', body: authStub(user) }));
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  await page.goto(`${base}/advancedPartyInfos/advancedPartyInfos.html?id=${partyId}`);
  await page.waitForFunction(() => !document.querySelector('.invited-list .invited-empty')?.textContent.includes('Loading'));
  await page.waitForTimeout(500);
  const result = await page.$$eval('.invited-list li', items => items.map(li => ({
    cls: li.className, text: li.textContent.replace(/[⁦-⁩]/g, '').replace(/\s+/g, ' ').trim(),
  })));
  const toggle = (await page.textContent('.invited-toggle span:first-child')).replace(/[⁦-⁩]/g, '').trim();
  await context.close();
  assert.deepEqual(problems, []);
  return { items: result, toggle };
}

(async () => {
  const created = await api(HOST, 'POST', '/api/parties', party('PUBLIC'));
  assert.equal(created.status, 201);
  const partyId = created.headers.get('location').split('/').pop();
  const [guestName, inviteeName] = [await displayName(GUEST), await displayName(INVITEE)];
  const browser = await chromium.launch();
  const results = [];
  const check = async (name, fn) => {
    try { await fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: e.message }); }
  };
  try {
    assert.equal((await api(GUEST, 'POST', `/api/parties/${partyId}/join`)).status, 204, 'guest joins while public');

    await check('public party lists the guest as joined member', async () => {
      const { items, toggle } = await memberList(browser, HOST, partyId);
      assert.equal(toggle, 'Joined Members (1)');
      assert.ok(items.some(i => i.text.includes(guestName)), JSON.stringify(items));
      assert.ok(!items.some(i => i.cls.includes('invited-subheading')));
    });

    assert.equal((await api(HOST, 'PUT', `/api/parties/${partyId}`, party('PRIVATE'))).status, 200, 'switch to private');

    await check('private party without invitations still shows the joined guest', async () => {
      const { items, toggle } = await memberList(browser, HOST, partyId);
      assert.equal(toggle, 'Invited Members');
      assert.deepEqual(items.map(i => i.cls), ['invited-empty', 'invited-subheading', 'invited-item joined'], JSON.stringify(items));
      assert.equal(items[1].text, 'Joined Members (1)');
      assert.ok(items[2].text.includes(guestName));
    });

    const invited = await api(HOST, 'POST', '/api/invitations', { recipient: Number(INVITEE), partyId: Number(partyId) });
    assert.ok([200, 201].includes(invited.status), `invite: ${invited.status}`);

    await check('invited members first, then the guest without invitation', async () => {
      const { items, toggle } = await memberList(browser, HOST, partyId);
      assert.equal(toggle, 'Invited Members (1)');
      assert.equal(items.length, 3, JSON.stringify(items));
      assert.ok(items[0].cls.startsWith('invited-item') && items[0].text.includes(inviteeName), JSON.stringify(items));
      assert.equal(items[1].text, 'Joined Members (1)');
      assert.ok(items[2].text.includes(guestName) && !items[2].text.includes(inviteeName));
    });

    await check('the guest sees the same list (and can leave)', async () => {
      const { items } = await memberList(browser, GUEST, partyId);
      assert.ok(items.some(i => i.cls === 'invited-subheading'), JSON.stringify(items));
      assert.ok(items.some(i => i.cls === 'invited-item joined' && i.text.includes(guestName)));
    });

    await check('invitee who accepts moves out of the extra list', async () => {
      const list = await (await api(INVITEE, 'GET', '/api/invitations')).json().catch(() => []);
      const invitation = (Array.isArray(list) ? list : []).find(i => String(i.partyId ?? i.party?.id) === partyId);
      assert.ok(invitation, 'invitation found');
      const accepted = await api(INVITEE, 'POST', `/api/invitations/${invitation.id}/accept`);
      assert.ok(accepted.status < 300, `accept: ${accepted.status}`);
      const { items } = await memberList(browser, HOST, partyId);
      const extra = items.slice(items.findIndex(i => i.cls === 'invited-subheading'));
      assert.equal(extra[0].text, 'Joined Members (1)', JSON.stringify(items));
      assert.ok(!extra.some(i => i.text.includes(inviteeName)));
    });
  } finally {
    await browser.close();
    await api(HOST, 'DELETE', `/api/parties/${partyId}`);
  }
  for (const r of results) console.log(JSON.stringify(r));
  const failed = results.filter(r => !r.pass).length;
  console.log(`${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
