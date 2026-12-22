// Exercise both registered PKCE callbacks against the disposable local realm.
// Playwright can read the iOS callback from Keycloak's redirect without an app installation.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const base = process.env.PARTYHUB_TEST_URL || 'http://localhost:8080';
const keycloak = process.env.KEYCLOAK_URL || 'http://localhost:8000';
for (const url of [base, keycloak]) {
  if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw Error('Disposable local servers only');
}
const oidc = keycloak + '/realms/partyhub/protocol/openid-connect';

async function session(browser, client, username, password, admin) {
  const page = await browser.newPage();
  try {
    const redirect = client === 'frontend' ? base + '/auth/callback.html' : 'partyhub.auth://callback';
    const verifier = crypto.randomBytes(32).toString('base64url');
    const state = crypto.randomBytes(16).toString('hex');
    const params = new URLSearchParams({
      client_id: client, redirect_uri: redirect, state, response_type: 'code', scope: 'openid profile email',
      code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    });
    if (client === 'frontend') await page.route(redirect + '**', route => route.fulfill({body: ''}));
    await page.goto(oidc + '/auth?' + params);
    await page.locator('#username').fill(username);
    await page.locator('#password').fill(password);
    const callback = page.waitForResponse(response => response.status() === 302 &&
      response.headers().location?.startsWith(redirect + '?'));
    await page.locator('#kc-login').click({noWaitAfter: true});
    const result = new URL((await callback).headers().location);
    assert.equal(result.searchParams.get('state'), state);
    const exchange = async form => {
      const response = await page.request.post(oidc + '/token', {form: {client_id: client, ...form}});
      assert.equal(response.status(), 200);
      const tokens = await response.json();
      const decode = token => JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
      const claims = decode(tokens.access_token);
      assert.equal(claims.azp, client);
      assert.ok([claims.aud].flat().includes('partyhub-api'));
      assert.equal(claims.realm_access?.roles?.includes('admin') ?? false, admin);
      if (tokens.id_token) assert.ok(![decode(tokens.id_token).aud].flat().includes('partyhub-api'));
      const headers = {Authorization: 'Bearer ' + tokens.access_token};
      const profile = await page.request.get(base + '/api/users/me', {headers});
      assert.equal(profile.status(), admin ? 403 : 200);
      if (process.argv.includes('--email-fixture')) {
        assert.equal((await profile.json()).id, 5, 'the email-change HTTPYac fixture must be linked');
        const access = await page.request.get(base + '/api/me/email-change/capabilities', {headers});
        assert.equal(access.status(), 200);
        assert.equal((await access.json()).canChangeEmail, true);
      }
      const dashboard = await page.request.get(base + '/api/admin/stats/overview', {headers});
      assert.equal(dashboard.status(), admin ? 200 : 403);
      return tokens.refresh_token;
    };
    const refresh = await exchange({grant_type: 'authorization_code', redirect_uri: redirect,
      code: result.searchParams.get('code'), code_verifier: verifier});
    await exchange({grant_type: 'refresh_token', refresh_token: refresh});
    console.log(`Passed ${client} ${admin ? 'dashboard' : 'party'} sign-in, refresh and role boundaries`);
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  try {
    if (process.argv.includes('--email-fixture')) {
      // The email-change HTTPYac fixture needs a real Keycloak subject, even with X-User-Id enabled.
      await session(browser, 'frontend', 'sabine_weber', 'Demo-sabine_weber-2026!', false);
      return;
    }
    for (const client of ['frontend', 'partyhub-ios']) {
      await session(browser, client, process.env.PARTYHUB_TEST_USER || 'viki_vej',
        process.env.PARTYHUB_TEST_PASSWORD || 'Demo-viki_vej-2026!', false);
    }
    await session(browser, 'frontend', process.env.PARTYHUB_ADMIN_USER || 'partyhub-admin',
      process.env.PARTYHUB_ADMIN_PASSWORD || 'Demo-partyhub-admin-2026!', true);
  } finally {
    await browser.close();
  }
})().catch(error => {
  // Avoid logging callback URLs, authorization codes and request headers.
  console.error('Local authorization check failed', error.name, error.code, error.stack?.match(/authorization\.cjs:\d+/)?.[0]);
  process.exitCode = 1;
});
