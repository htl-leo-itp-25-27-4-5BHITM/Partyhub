// Language switch during registration keeps non-sensitive fields (keycloak-localization spec,
// task 7.5) and the registration language reaches the token (locale-sync scenario B2).
// Run against local Keycloak + Mailpit: node scripts/browser/login-theme-form-keep.cjs
// Temporarily enables en/it on the local realm, registers a throwaway user and deletes it afterwards.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const base = process.env.KEYCLOAK_URL || 'http://localhost:8000';
const mailpit = process.env.MAILPIT_URL || 'http://localhost:8025';
for (const url of [base, mailpit]) {
  if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw Error('Local Keycloak and Mailpit only');
}
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-login-form-keep-'));
const APP = 'http://localhost:8080/';
const verifier = crypto.randomBytes(32).toString('base64url');
const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
const registerUrl = `${base}/realms/partyhub/protocol/openid-connect/registrations?` + new URLSearchParams({
  client_id: 'frontend', redirect_uri: APP, response_type: 'code', scope: 'openid profile email',
  code_challenge: challenge, code_challenge_method: 'S256', ui_locales: 'en',
});
const id = `i18n-keep-${Date.now()}`;
const user = { firstName: 'Zoë', lastName: "O'Brien", email: `${id}@example.invalid`, username: id };
const PASSWORD = 'Keep-Locale-2026!';
const browserOptions = { headless: true };
if (process.env.CHROMIUM_PATH) browserOptions.executablePath = process.env.CHROMIUM_PATH;

async function admin() {
  const response = await fetch(`${base}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'password', client_id: 'admin-cli', username: 'admin', password: 'admin' }),
  });
  assert.ok(response.ok, `admin token ${response.status}`);
  const { access_token: token } = await response.json();
  const realm = `${base}/admin/realms/partyhub`;
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  return {
    get: async () => (await fetch(realm, { headers })).json(),
    set: async (fields) => assert.ok((await fetch(realm, { method: 'PUT', headers, body: JSON.stringify(fields) })).ok, 'realm update'),
    deleteUser: async (username) => {
      const found = await (await fetch(`${realm}/users?exact=true&username=${encodeURIComponent(username)}`, { headers })).json();
      for (const { id: userId } of found) await fetch(`${realm}/users/${userId}`, { method: 'DELETE', headers });
      return found.length;
    },
  };
}

async function verificationLink(email) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await (await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (search.messages?.length) {
      const message = await (await fetch(`${mailpit}/api/v1/message/${search.messages[0].ID}`)).json();
      const link = (message.Text || '').match(/https?:\/\/\S+action-token\?key=\S+/)?.[0];
      if (link) return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw Error(`No verification mail for ${email}`);
}

(async () => {
  const realm = await admin();
  const original = await realm.get();
  await realm.set({ internationalizationEnabled: true, supportedLocales: ['en', 'it'], defaultLocale: 'en' });
  const browser = await chromium.launch(browserOptions);
  const stored = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'en-US' });
    // Record everything the theme writes to sessionStorage, across navigations.
    await context.exposeBinding('__recordStorage', (_source, key, value) => stored.push({ key, value }));
    await context.addInitScript(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this === window.sessionStorage) window.__recordStorage(key, String(value));
        return setItem.call(this, key, value);
      };
    });
    // The app is not needed: answer its redirect URI and keep the code.
    await context.route(`${APP}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>app</title>' }));
    const page = await context.newPage();

    await page.goto(registerUrl);
    await page.locator('#kc-register-form').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    for (const [name, value] of Object.entries(user)) await page.locator(`#kc-register-form [name="${name}"]`).fill(value);
    await page.locator('#password').fill(PASSWORD);
    await page.locator('#password-confirm').fill(PASSWORD);

    await page.locator('.ph-locale-toggle').click();
    await Promise.all([page.waitForURL(/kc_locale=it/), page.locator('.ph-locale-item[lang="it"]').click()]);
    await page.locator('#kc-register-form').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), 'it');
    for (const [name, value] of Object.entries(user)) {
      assert.equal(await page.locator(`#kc-register-form [name="${name}"]`).inputValue(), value, `${name} restored`);
    }
    assert.equal(await page.locator('#password').inputValue(), '');
    assert.equal(await page.locator('#password-confirm').inputValue(), '');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('partyhub_kc_form')), null, 'entry deleted after restore');
    assert.equal(await page.locator('#locale').inputValue(), 'it');
    assert.equal(stored.length, 1, 'one write per switch');
    assert.equal(stored[0].key, 'partyhub_kc_form');
    assert.deepEqual(Object.keys(JSON.parse(stored[0].value).values).sort(), Object.keys(user).sort());
    assert.ok(!stored[0].value.includes(PASSWORD), 'password never stored');
    await page.screenshot({ path: `${evidence}/register-it.png`, fullPage: true });

    // Complete the registration in Italian and return to the app with a valid login.
    await page.locator('#password').fill(PASSWORD);
    await page.locator('#password-confirm').fill(PASSWORD);
    await page.locator('#kc-register-form [type="submit"]').click();
    await page.waitForLoadState();
    assert.equal(await page.locator('html').getAttribute('lang'), 'it', 'verify-email page in Italian');
    await page.screenshot({ path: `${evidence}/verify-it.png`, fullPage: true });
    await Promise.all([page.waitForURL((url) => url.href.startsWith(APP)), page.goto(await verificationLink(user.email))]);
    const code = new URL(page.url()).searchParams.get('code');
    assert.ok(code, 'authorization code');
    const tokenResponse = await fetch(`${base}/realms/partyhub/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'frontend', code, redirect_uri: APP, code_verifier: verifier }),
    });
    assert.ok(tokenResponse.ok, `token ${tokenResponse.status}`);
    const { access_token: accessToken } = await tokenResponse.json();
    const claims = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString());
    assert.equal(claims.preferred_username, user.username);
    assert.equal(claims.locale, 'it', 'registration language in the token');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('partyhub_kc_form')), null);
    await context.close();
  } finally {
    await browser.close();
    await realm.deleteUser(user.username);
    await realm.set({
      internationalizationEnabled: original.internationalizationEnabled,
      supportedLocales: original.supportedLocales || [],
      defaultLocale: original.defaultLocale,
    });
  }
  console.log(`PASS login form keep: fields restored in Italian, passwords cleared, storage emptied, password never stored, registration returned to the app with locale=it. Screenshots: ${evidence}`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
