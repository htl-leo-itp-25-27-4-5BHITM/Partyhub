// Exercise the real settings pages with disposable API fixtures and no external OAuth provider.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { launchBrowser } = require('./lib/test-server.cjs');
const web = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');
const base = 'http://localhost:8080';
const user = { id: 5, email: 'user@example.org', username: 'test', displayName: 'Test' };
const local = { googleManaged: false, canChangeEmail: true, canChangePassword: true };
const google = { googleManaged: true, canChangeEmail: false, canChangePassword: false };

(async () => {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ locale: 'de-AT' });
    page.setDefaultTimeout(7500);
    const errors = [], writes = [];
    let access = google;
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(user => {
      sessionStorage.setItem('partyhub_keycloak_session', JSON.stringify({
        accessToken: 'test', expiresAt: Math.floor(Date.now() / 1000) + 3600,
      }));
      sessionStorage.setItem('partyhub_current_user', JSON.stringify(user));
    }, user);
    await page.route('**/*', route => {
      const request = route.request();
      const { origin, pathname } = new URL(request.url());
      if (origin !== base) return route.abort();
      if (!pathname.startsWith('/api/')) {
        const file = path.resolve(web, '.' + pathname);
        return file.startsWith(web + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()
          ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
      }
      if (pathname === '/api/users/me') return route.fulfill({ json: user });
      if (pathname === '/api/me/email-change/capabilities') {
        return route.fulfill({ status: access ? 200 : 503, json: access || {} });
      }
      if (pathname === '/api/me/email-change') {
        if (request.method() === 'GET') return route.fulfill({ json: { pending: access === google,
          newEmail: 'pending@example.org', expiresAt: '2027-01-01T10:00:00Z' } });
        writes.push(request.method());
        if (request.method() === 'DELETE') return route.fulfill({ status: 204 });
        return route.fulfill({ status: 201, json: { pending: true, newEmail: request.postDataJSON().newEmail,
          expiresAt: '2027-01-01T10:00:00Z' } });
      }
      if (pathname === '/api/email-change/confirm') {
        writes.push(request.postDataJSON().token);
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: {} });
    });
    const open = name => page.goto(base + '/settings/' + name);
    const visible = selector => page.locator(selector).waitFor({ state: 'visible' });
    const hidden = async selector => assert.equal(await page.locator(selector).isVisible(), false, selector);

    await open('index.html');
    await visible('#email-owner');
    assert.equal(await page.locator('#email-owner').textContent(), 'Google verwaltet diese E-Mail-Adresse.');
    await hidden('#password-row');
    await visible('a[href="profile.html"]');
    await visible('a[href="delete-account.html"]');
    await open('profile.html');
    await visible('#email-hint');
    await hidden('#email-hint a');
    await visible('#saveBtn');
    await page.evaluate(() => sessionStorage.setItem('partyhub_email_change_input', 'resume@example.org'));
    await open('email.html?resume=1');
    await visible('#emailHint');
    await hidden('#emailForm');
    await visible('#cancelBtn');
    await hidden('#resendBtn');
    assert.equal(await page.locator('#currentEmail').textContent(), user.email);
    assert.deepEqual(writes, []);
    await page.locator('#cancelBtn').click();
    await page.locator('dialog .primary').click();
    await page.locator('#pendingSection').waitFor({ state: 'hidden' });
    assert.deepEqual(writes, ['DELETE']);
    await open('password.html');
    await visible('#passwordHint');
    await hidden('#changePasswordBtn');
    await hidden('#forgotLink');

    access = null;
    await open('email.html');
    await visible('#emailHint');
    await hidden('#emailForm');
    await open('password.html');
    await visible('#passwordHint');
    await hidden('#changePasswordBtn');

    access = local;
    await open('index.html');
    await visible('#password-row');
    await open('password.html');
    await visible('#changePasswordBtn');
    await page.evaluate(() => sessionStorage.setItem('partyhub_email_change_input',
      JSON.stringify({ userId: 99, newEmail: 'different-account@example.org' })));
    await open('email.html?resume=1');
    await page.waitForFunction(() => !location.search);
    assert.deepEqual(writes, ['DELETE']);
    assert.equal(await page.locator('#newEmail').inputValue(), '');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('partyhub_email_change_input')), null);
    await page.locator('#newEmail').fill('new@example.org');
    await page.locator('#submitBtn').click();
    await visible('#pendingSection');
    assert.equal(await page.locator('#pendingEmail').textContent(), 'new@example.org');
    await open('email-confirm.html#token=fixture');
    await visible('#confirmStatus.success');
    assert.deepEqual(writes, ['DELETE', 'POST', 'fixture']);
    assert.deepEqual(errors, []);
    console.log('PASS provider-aware settings, direct links, cancellation and local confirmation');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
