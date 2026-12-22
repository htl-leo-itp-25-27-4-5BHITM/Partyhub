// Run only against the disposable local realm. Creates a fresh, random account for each run.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { base, launchBrowser } = require('./lib/test-server.cjs');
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
const users = kc + '/admin/realms/partyhub/users';
async function createIdentity() {
  const created = await fetch(users, { method: 'POST', headers: await admin(), body: JSON.stringify({
    username, email: username + '@example.test', firstName: 'Temporary', lastName: 'Account',
    emailVerified: true, enabled: true, credentials: [{ type: 'password', value: password, temporary: false }]
  }) });
  assert.equal(created.status, 201);
  return created.headers.get('location').split('/').pop();
}

// PostgreSQL 16 psql extended protocol. Bind the disposable account's identifiers as parameters.
function databaseClean(userId, subject) {
  const database = process.env.PARTYHUB_TEST_DB || 'demo';
  assert.match(database, /^[a-zA-Z0-9_]+$/);
  const digest = createHash('sha256').update(subject).digest('hex');
  const input = `SELECT NOT EXISTS (SELECT FROM users WHERE id = $1 OR keycloak_id = $2)
    AND NOT EXISTS (SELECT FROM calendar_subscription WHERE user_id = $1)
    AND NOT EXISTS (SELECT FROM support_ticket WHERE user_id = $1)
    AND NOT EXISTS (SELECT FROM user_notification_settings WHERE id = $1)
    AND EXISTS (SELECT FROM account_deletion WHERE digest = $3 AND subject IS NULL
      AND issuer IS NULL AND files IS NULL AND next_attempt IS NULL)
    \\bind :account :subject :digest
    \\g
  `;
  return execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-XAtq', '-U', 'demo', '-d', database,
    '-v', 'ON_ERROR_STOP=1', '-v', 'account=' + userId, '-v', 'subject=' + subject, '-v', 'digest=' + digest],
    { input, encoding: 'utf8', timeout: 5000 }).trim() === 't';
}

(async () => {
  const subject = await createIdentity();
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(15000);
    async function login() {
      await page.waitForSelector('#password');
      if (await page.locator('#username').isVisible()) await page.fill('#username', username);
      await page.fill('#password', password);
      await page.click('#kc-login');
    }
    // Imported identities may lack the Keycloak account audience. Review only, never delete this fixture.
    const imported = await browser.newPage();
    try {
      await imported.goto(base + '/settings/delete-account.html');
      await imported.fill('#username', 'michael_wagner');
      await imported.fill('#password', 'Demo-michael_wagner-2026!');
      const previewResponse = imported.waitForResponse(r => r.url() === base + '/api/users/me/deletion');
      await imported.click('#kc-login');
      assert.equal((await previewResponse).status(), 200, 'Imported account cannot review deletion');
    } finally {
      await imported.close();
    }

    await page.goto(base + '/settings/index.html');
    await login();
    await page.locator('[href="delete-account.html"]').click();
    await page.locator('#continue').waitFor();
    const token = await page.evaluate(() => window.authService.getAccessToken());
    assert.equal(JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub, subject);
    const headers = { authorization: 'Bearer ' + token };
    const userId = await page.evaluate(() => window.authService.getCurrentUserId());
    assert.ok((await page.request.post(base + '/api/calendar/subscription', { headers })).ok());
    assert.equal((await page.request.post(base + '/api/support/tickets', { headers, data: {
      category: 'ACCOUNT', subject: 'Deletion test', message: 'Temporary test ticket'
    } })).status(), 201);
    // Simulate a Google registration and a return under a different account. Never contact Google.
    const preview = base + '/api/users/me/deletion';
    await page.route(preview, route => route.fulfill({ json: { blockers: [], google: true } }));
    await page.reload();
    const authorization = kc + '/realms/partyhub/protocol/openid-connect/auth?**';
    await page.route(authorization, route => route.fulfill({ contentType: 'text/html', body: '' }));
    const redirect = page.waitForRequest(authorization);
    await page.click('#continue');
    const params = new URL((await redirect).url()).searchParams;
    assert.equal(params.get('kc_idp_hint'), 'google');
    assert.equal(params.get('prompt'), 'select_account');
    assert.equal(params.get('max_age'), '0');
    await page.unroute(authorization);
    await page.unroute(preview);
    await page.goto(base + '/settings/delete-account.html');
    await page.locator('#continue').waitFor();
    await page.evaluate(() => sessionStorage.setItem('partyhub:delete:reauth', 'another-account'));
    await page.goto(base + '/settings/delete-account.html?confirm=1');
    await page.locator('#status').waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0);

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
      if (result.status === 404 && databaseClean(userId, subject)) {
        const replacement = await createIdentity();
        assert.notEqual(replacement, subject);
        assert.equal((await fetch(users + '/' + replacement, { method: 'DELETE', headers: await admin() })).status, 204);
        return console.log('PASS cancellation, deletion, stale token, PostgreSQL, Keycloak and email reuse');
      }
      assert.ok([200, 404].includes(result.status));
      if (attempt === 29) throw Error(result.status === 404
        ? 'PostgreSQL cleanup did not complete' : 'Keycloak identity cleanup did not complete');
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
