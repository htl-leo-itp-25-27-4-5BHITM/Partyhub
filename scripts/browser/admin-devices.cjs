// End-to-end check of the admin "Settings" tab with a real local Keycloak: sessions, two authenticator devices for one
// account, removal and password change. Creates a throwaway admin account and deletes it afterwards.
// Needs the local server (auth bypass off) and the local Keycloak with its bootstrap admin.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const base = process.env.PARTYHUB_TEST_URL || 'http://localhost:8080';
const keycloak = process.env.PARTYHUB_KEYCLOAK_URL || 'http://localhost:8000';
for (const url of [base, keycloak])
  if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw Error('Use a disposable local test server');
const username = `devices-admin-${Date.now()}`;
let password = `Devices-${crypto.randomUUID()}`;
const evidence = path.join(__dirname, 'test-results');
fs.mkdirSync(evidence, {recursive: true});

async function admin(method, url, body) {
  const token = await (await fetch(`${keycloak}/realms/master/protocol/openid-connect/token`, {method: 'POST',
    body: new URLSearchParams({grant_type: 'password', client_id: 'admin-cli', username: process.env.KEYCLOAK_ADMIN || 'admin',
      password: process.env.KEYCLOAK_ADMIN_PASSWORD || 'admin'})})).json();
  const response = await fetch(`${keycloak}/admin/realms/partyhub${url}`, {method, body: body && JSON.stringify(body),
    headers: {Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json'}});
  assert.ok(response.ok, `${method} ${url}: ${response.status}`);
  return response.status === 204 || response.status === 201 ? null : response.json();
}

/** TOTP codes of one authenticator (RFC 6238, SHA-1, 6 digits, 30 s). Keycloak accepts each code once, +-1 step. */
function authenticator(base32) {
  const bits = [...base32.replace(/\s/g, '')].map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c.toUpperCase()).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  let used = 0;
  return async () => {
    const now = () => Math.floor(Date.now() / 30000);
    const counter = Math.max(used + 1, now());
    while (counter > now() + 1) await new Promise(r => setTimeout(r, 500));
    used = counter;
    const message = Buffer.alloc(8);
    message.writeBigUInt64BE(BigInt(counter));
    const hash = crypto.createHmac('sha1', key).update(message).digest();
    const offset = hash.at(-1) & 15;
    return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
  };
}

(async () => {
  const browser = await chromium.launch({headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})});
  const results = [];
  async function check(name, fn) {
    try { await fn(); results.push({name, pass: true}); }
    catch (error) { results.push({name, pass: false, error: error.message}); }
    console.log(JSON.stringify(results.at(-1)));
  }
  async function open() {
    const page = await (await browser.newContext()).newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(base + '/admin/admin.html?tab=settings');
    return page;
  }
  async function signIn(page, device, label) {
    // A re-login may show the username as fixed text.
    const user = page.locator('#username');
    await page.locator('#password').waitFor();
    if (await user.isVisible() && await user.isEditable()) await user.fill(username);
    await page.locator('#password').fill(password);
    await page.locator('#kc-login').click();
    if (!device) return;
    await page.locator('#otp').waitFor();
    if (label) await page.locator('label', {hasText: label}).click();
    await page.locator('#otp').fill(await device());
    await page.locator('#kc-login').click();
  }
  async function register(page, label) {
    await page.locator('#mode-manual').click();
    const device = authenticator(await page.locator('#kc-totp-secret-key').textContent());
    await page.locator('#totp').fill(await device());
    await page.locator('#userLabel').fill(label);
    await page.screenshot({path: path.join(evidence, `admin-devices-register-${label.replace(/\W/g, '')}.png`), fullPage: true});
    await page.locator('#saveTOTPBtn').click();
    return device;
  }
  const status = (page, text) => page.locator('#status', {hasText: text}).waitFor();

  await admin('POST', '/users', {username, enabled: true, emailVerified: true, email: `${username}@partyhub.invalid`,
    firstName: 'Device', lastName: 'Check', credentials: [{type: 'password', value: password, temporary: false}]});
  const id = (await admin('GET', `/users?exact=true&username=${username}`))[0].id;
  try {
    await admin('POST', `/users/${id}/role-mappings/realm`, [await admin('GET', '/roles/admin')]);
    let page, viki, carla;

    await check('Signed-in devices are listed; another one can be signed out', async () => {
      page = await open();
      await signIn(page);
      await page.getByText('No device yet.').waitFor();
      assert.equal(await page.locator('#accountSessions li').count(), 1);
      const other = await open();
      await signIn(other);
      await other.locator('#accountSessions li').nth(1).waitFor();
      await page.locator('#tab-settings').click();
      await page.locator('#accountSessions').getByRole('button', {name: /^Sign out/}).click();
      await status(page, 'Device signed out.');
      assert.equal(await page.locator('#accountSessions li').count(), 1);
      await page.locator('#accountSessions').getByText('This device').waitFor();
      assert.equal((await admin('GET', `/users/${id}/sessions`)).length, 1);
    });

    await check('The first device is added through Keycloak and cannot be removed', async () => {
      await page.locator('#addAuthenticator').click();
      await signIn(page);
      viki = await register(page, 'Viki iPhone');
      await status(page, 'Device added.');
      await page.locator('#accountAuthenticators').getByText('Viki iPhone').waitFor();
      await page.locator('#accountAuthenticators').getByText('The last device cannot be removed.').waitFor();
      assert.equal(await page.locator('#accountAuthenticators button').count(), 0);
      assert.ok(!page.url().includes('kc_action_status'));
    });

    await check('A second person\'s device is approved with the first and then works on its own', async () => {
      await page.locator('#addAuthenticator').click();
      await signIn(page, viki);
      carla = await register(page, 'Carla Handy');
      await status(page, 'Device added.');
      assert.equal(await page.locator('#accountAuthenticators li').count(), 2);
      await page.screenshot({path: path.join(evidence, 'admin-devices.png'), fullPage: true});
      await page.setViewportSize({width: 390, height: 800});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'phone layout overflows');
      await page.screenshot({path: path.join(evidence, 'admin-devices-phone.png'), fullPage: true});
      await page.setViewportSize({width: 1280, height: 720});
      const second = await open();
      await signIn(second, carla, 'Carla Handy');
      await second.locator('#accountSessions li').nth(1).waitFor();
    });

    await check('Signing out all others keeps only this device', async () => {
      await page.locator('#tab-settings').click();
      await page.getByRole('button', {name: 'Sign out all others'}).click();
      await status(page, 'All other devices were signed out.');
      assert.equal(await page.locator('#accountSessions li').count(), 1);
      assert.equal((await admin('GET', `/users/${id}/sessions`)).length, 1);
    });

    await check('A sign-in that is too old leads through Keycloak and back, without removing anything', async () => {
      // The 5-minute limit itself is covered by Java tests; here the refusal is simulated once.
      await page.route('**/api/admin/account/authenticators/*', route => route.fulfill({status: 409,
        contentType: 'application/json', body: '{"error":"reauth_required","code":"reauth_required"}'}), {times: 1});
      await page.getByRole('button', {name: 'Remove Viki iPhone'}).click();
      await signIn(page, carla, 'Carla Handy');
      await status(page, 'You are signed in again.');
      assert.equal(await page.locator('#accountAuthenticators li').count(), 2);
    });

    await check('A removed device is no longer accepted', async () => {
      await page.getByRole('button', {name: 'Remove Viki iPhone'}).click();
      await status(page, 'Device removed.');
      assert.equal(await page.locator('#accountAuthenticators li').count(), 1);
      const refused = await open();
      await signIn(refused, viki);
      await refused.locator('#otp').waitFor();
      assert.ok(refused.url().startsWith(keycloak), 'the removed device must not sign in');
      await refused.locator('#otp').fill(await carla());
      await refused.locator('#kc-login').click();
      await refused.locator('#accountSessions li').first().waitFor();
    });

    await check('The password is changed through Keycloak', async () => {
      await page.locator('#changeAdminPassword').click();
      await signIn(page, carla);
      password = `Devices-${crypto.randomUUID()}`;
      await page.locator('#password-new').fill(password);
      await page.locator('#password-confirm').fill(password);
      await page.locator('#password-confirm').press('Enter');
      await status(page, 'Password changed.');
      await (async () => { const again = await open(); await signIn(again, carla); await again.locator('#accountSessions li').first().waitFor(); })();
    });

    await check('Canceling at Keycloak changes nothing', async () => {
      await page.locator('#addAuthenticator').click();
      await signIn(page, carla);
      await page.locator('#cancelTOTPBtn').click();
      await status(page, 'Canceled. Nothing was changed.');
      assert.equal(await page.locator('#accountAuthenticators li').count(), 1);
    });
  } finally {
    await admin('DELETE', `/users/${id}`);
    fs.writeFileSync(path.join(evidence, 'admin-devices.json'), JSON.stringify({results}, null, 2));
    await browser.close();
  }
  if (results.length !== 8 || results.some(x => !x.pass)) process.exitCode = 1;
})().catch(error => { console.error(error.message); process.exitCode = 1; });
