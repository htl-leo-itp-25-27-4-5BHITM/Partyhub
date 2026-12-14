// Run only against the disposable local realm. Creates a fresh, random account for each run.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const base = 'http://localhost:8080';
const kc = 'http://localhost:8000';
const username = 'erase_' + randomUUID().slice(0, 12);
const password = randomUUID() + 'aA1!';
async function admin() {
  const token = await fetch(kc + '/realms/master/protocol/openid-connect/token', {
    method: 'POST', body: new URLSearchParams({ client_id: 'admin-cli', grant_type: 'password',
      username: 'admin', password: process.env.KEYCLOAK_ADMIN_PASSWORD || 'admin' })
  });
  assert.equal(token.status, 200);
  return { authorization: 'Bearer ' + (await token.json()).access_token, 'content-type': 'application/json' };
}
(async () => {
  const users = kc + '/admin/realms/partyhub/users';
  const created = await fetch(users, { method: 'POST', headers: await admin(), body: JSON.stringify({
    username, email: username + '@example.test', firstName: 'Temporary', lastName: 'Account',
    emailVerified: true, enabled: true, credentials: [{ type: 'password', value: password, temporary: false }]
  }) });
  assert.equal(created.status, 201);
  const subject = created.headers.get('location').split('/').pop();
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(15000);
    async function login() {
      await page.waitForSelector('#password');
      if (await page.locator('#username').isVisible()) await page.fill('#username', username);
      await page.fill('#password', password);
      await page.click('#kc-login');
    }
    await page.goto(base + '/settings/index.html');
    await login();
    await page.locator('[href="delete-account.html"]').click();
    await page.locator('#continue').waitFor();
    const token = await page.evaluate(() => window.authService.getAccessToken());
    assert.equal(JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub, subject);
    const headers = { authorization: 'Bearer ' + token };
    const key = await page.evaluate(() => {
      const owned = 'partyhub:party-draft:v1:' + window.authService.getCurrentUserId();
      localStorage.setItem(owned, 'private draft');
      localStorage.setItem('partyhub:party-draft:v1:other', 'unrelated');
      return owned;
    });
    const at = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 19);
    const party = await page.request.post(base + '/api/parties', { headers, data: {
      title: 'Deletion blocker', time_start: at(2), time_end: at(3), latitude: 48.3, longitude: 14.3,
      location_address: 'Local test', visibility: 'PUBLIC', max_people: 20
    } });
    assert.equal(party.status(), 201);
    const id = Number(party.headers().location.split('/').pop());
    await page.reload();
    await page.locator('#parties a').waitFor();
    assert.equal(await page.locator('#continue').isVisible(), false);
    assert.equal(await page.locator('#parties a').getAttribute('href'), '/advancedPartyInfos/advancedPartyInfos.html?id=' + id);
    assert.equal((await page.request.delete(base + '/api/users/me', {
      headers: { ...headers, 'X-Confirm-Deletion': 'permanent' }
    })).status(), 409);
    assert.ok((await page.request.delete(base + '/api/parties/' + id, { headers })).ok());
    await page.reload();
    for (const cancel of [true, false]) {
      await page.click('#continue');
      await login();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Keep my account');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const active = await page.evaluate(() => window.authService.getAccessToken());
      assert.equal(JSON.parse(Buffer.from(active.split('.')[1], 'base64url')).sub, subject);
      if (cancel) {
        await dialog.getByText('Keep my account').click();
        assert.equal((await page.request.get(base + '/api/users/me', { headers })).status(), 200);
      } else {
        const response = page.waitForResponse(r => r.request().method() === 'DELETE');
        await dialog.getByText('Permanently delete account').click();
        assert.equal((await response).status(), 202);
      }
    }
    await page.locator('#home').waitFor();
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
    assert.equal(await page.evaluate(() => localStorage.getItem('partyhub:party-draft:v1:other')), 'unrelated');
    assert.equal((await page.request.get(base + '/api/users/me', { headers })).status(), 401);
    for (let attempt = 0; attempt < 30; attempt++) {
      const result = await fetch(users + '/' + subject, { headers: await admin() });
      if (result.status === 404) return console.log('PASS cancellation, deletion, stale token and Keycloak removal');
      assert.equal(result.status, 200);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    throw Error('Identity cleanup did not complete');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
