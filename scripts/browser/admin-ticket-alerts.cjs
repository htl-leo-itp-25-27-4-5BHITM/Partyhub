// End-to-end check of the admins' ticket alerts with real Keycloak logins: the number on the Tickets tab and in the
// title, the notice for a new ticket and for several after a break, no notice for a ticket the admin reopened, and a
// desktop alert while the page is in the background. The page checks every 30 seconds, so this takes a few minutes.
// Needs a disposable local server with the dev seed and the local Keycloak realm. The user's tickets are closed at
// the end; they and the audit entries stay in the database.
// Ports: see lib/test-server.cjs (PARTYHUB_TEST_URL, PARTYHUB_SERVER_URL).
const {request} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {base, server, launchBrowser, uiText} = require('./lib/test-server.cjs');

const accounts = {
  admin: [process.env.PARTYHUB_ADMIN_USER || 'partyhub-admin', process.env.PARTYHUB_ADMIN_PASSWORD || 'Demo-partyhub-admin-2026!'],
  user: ['viki_vej', 'Demo-viki_vej-2026!'],
};
const POLL = 45000; // one check interval (30 s) plus slack
const evidence = path.join(__dirname, 'test-results');
fs.mkdirSync(evidence, {recursive: true});

// Test-only: record desktop notifications and let the test put the page "in the background".
const shim = () => {
  window.__notes = [];
  const Real = window.Notification;
  if (Real) {
    function Recorded(title, options) {
      window.__notes.push({title, body: options?.body});
      try { return new Real(title, options); } catch { return {close() {}}; }
    }
    // Headless Chromium reports "denied" even after grantPermissions(); the test granted it, so report that.
    Object.defineProperty(Recorded, 'permission', {get: () => 'granted'});
    Recorded.requestPermission = (...args) => Real.requestPermission(...args);
    window.Notification = Recorded;
  }
  Object.defineProperty(document, 'visibilityState', {get: () => (window.__hidden ? 'hidden' : 'visible')});
};

(async () => {
  const browser = await launchBrowser();
  const results = [];
  async function check(name, fn) {
    try { await fn(); results.push({name, pass: true}); }
    catch (error) { results.push({name, pass: false, error: error.message.split('\n').slice(0, 6).join(' ')}); }
    console.log(JSON.stringify(results.at(-1)));
  }

  async function signIn(context, [username, password], start) {
    const page = await context.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(base + start);
    await page.locator('#username').fill(username);
    await page.locator('#password').fill(password);
    await page.locator('#kc-login').click();
    return page;
  }
  async function bearer(page) {
    await page.waitForFunction(() => window.authService?.getAccessToken());
    return {Authorization: `Bearer ${await page.evaluate(() => window.authService.getAccessToken())}`};
  }
  const direct = await request.newContext();
  const opened = [];
  let userPage;
  async function openTicket(subject) {
    const res = await direct.post(server + '/api/support/tickets', {headers: await bearer(userPage),
      data: {category: 'QUESTION', subject, message: 'Can someone help me, please?'}});
    assert.equal(res.status(), 201, `open ticket: ${res.status()}`);
    const id = (await res.json()).id;
    opened.push(id);
    return id;
  }

  const adminContext = await browser.newContext();
  await adminContext.grantPermissions(['notifications'], {origin: base});
  await adminContext.addInitScript(shim);
  const userContext = await browser.newContext();
  const stamp = Date.now();
  let admin, open = 0;
  const badge = () => admin.locator('#ticketBadge');
  const notice = () => admin.locator('#ticketAlert');
  try {
    userPage = await signIn(userContext, accounts.user, '/settings/index.html');
    await userPage.waitForURL(base + '/settings/**');
    admin = await signIn(adminContext, accounts.admin, '/admin/admin.html');
    await admin.waitForURL(base + '/admin/admin.html');

    await check('The first visit shows the number of open tickets but no notice', async () => {
      await admin.waitForFunction(() => localStorage.getItem('partyhub:admin:tickets-checked-at'));
      open = Number(await admin.locator('#ticketBadgeCount').textContent() || 0);
      assert.equal(await badge().isVisible(), open > 0);
      assert.equal(await notice().isVisible(), false);
      assert.equal(/^\(\d+\) /.test(await admin.title()), open > 0);
    });

    let first;
    await check('A new ticket raises the number and shows a notice that opens it', async () => {
      first = `Alert check ${stamp}`;
      const id = await openTicket(first);
      await notice().waitFor({timeout: POLL});
      assert.match(await admin.locator('#ticketAlertText').textContent(), uiText(`New in Tickets: “${first}” from viki_vej`));
      await admin.waitForFunction(n => document.getElementById('ticketBadgeCount').textContent === String(n), open + 1);
      assert.ok((await admin.title()).startsWith(`(${open + 1}) `), await admin.title());
      assert.match(await admin.locator('#tab-tickets').innerText(), new RegExp(`Tickets\\s*${open + 1}`));
      await admin.screenshot({path: path.join(evidence, 'admin-ticket-alert.png')});
      await admin.locator('#ticketAlertOpen').click();
      assert.equal(await admin.locator('#tab-tickets').getAttribute('aria-selected'), 'true');
      await admin.locator('#ticketDetail h2', {hasText: first}).waitFor();
      assert.equal(await notice().isVisible(), false);
      open += 1;
      assert.ok(id);
    });

    await check('A ticket the admin reopens counts again but brings no notice', async () => {
      const detail = admin.locator('#ticketDetail');
      await detail.locator('button', {hasText: /^Close$/}).click();
      await admin.waitForFunction(n => document.getElementById('ticketBadgeCount').textContent === String(n)
        || (n === 0 && document.getElementById('ticketBadge').hidden), open - 1);
      await detail.locator('button', {hasText: 'Reopen'}).click();
      await admin.waitForFunction(n => document.getElementById('ticketBadgeCount').textContent === String(n), open);
      await admin.waitForTimeout(1500);
      assert.equal(await notice().isVisible(), false);
    });

    await check('Desktop alerts are turned on and alert while the page is in the background', async () => {
      const toggle = admin.locator('#desktopAlerts');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
      await admin.evaluate(() => { window.__hidden = true; });
      const subject = `Background check ${stamp}`;
      await openTicket(subject);
      await admin.waitForFunction(() => window.__notes.length > 0, null, {timeout: POLL});
      const [note] = await admin.evaluate(() => window.__notes);
      assert.equal(note.title, 'PartyHub Admin');
      assert.match(note.body, uiText(`“${subject}” from viki_vej`));
      assert.ok(!note.body.includes('Can someone help me'), 'no message text');
      await admin.evaluate(() => { window.__hidden = false; });
      open += 1;
    });

    await check('Tickets that arrive during a break are summed up and open the open queue', async () => {
      const seen = await admin.evaluate(() => localStorage.getItem('partyhub:admin:desktop-alerts'));
      assert.equal(seen, '1', 'desktop alerts are remembered');
      await admin.close();
      await openTicket(`Break one ${stamp}`);
      await openTicket(`Break two ${stamp}`);
      admin = await adminContext.newPage();
      await admin.goto(base + '/admin/admin.html');
      await notice().waitFor({timeout: POLL});
      assert.match(await admin.locator('#ticketAlertText').textContent(), uiText('New in Tickets. Waiting for an answer: 2'));
      assert.equal(await admin.locator('#desktopAlerts').getAttribute('aria-pressed'), 'true');
      await admin.locator('#ticketAlertOpen').click();
      assert.equal(await admin.locator('#ticketStatusFilter').inputValue(), 'OPEN');
      await admin.locator('#ticketResults button', {hasText: `Break two ${stamp}`}).waitFor();
      await admin.locator('#ticketResults button', {hasText: `Break one ${stamp}`}).waitFor();
      open += 2;
      assert.equal(await admin.locator('#ticketBadgeCount').textContent(), String(open));
    });

    await check('A user writing again after an answer brings a notice; it can be dismissed and fits a phone', async () => {
      await admin.setViewportSize({width: 360, height: 740});
      const reply = await direct.post(`${server}/api/admin/tickets/${opened[0]}/messages`, {headers: await bearer(admin),
        data: {message: 'Here is how it works.'}});
      assert.equal(reply.status(), 200);
      const again = await direct.post(`${server}/api/support/tickets/${opened[0]}/messages`, {headers: await bearer(userPage),
        data: {message: 'Thanks, one more question.'}});
      assert.equal(again.status(), 200);
      await notice().waitFor({timeout: POLL});
      assert.match(await admin.locator('#ticketAlertText').textContent(), uiText(`“Alert check ${stamp}” from viki_vej`));
      assert.equal(await admin.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
      await admin.screenshot({path: path.join(evidence, 'admin-ticket-alert-phone.png')});
      await admin.locator('#ticketAlertDismiss').click();
      assert.equal(await notice().isVisible(), false);
    });
  } catch (error) {
    results.push({name: 'setup', pass: false, error: error.message.split('\n')[0]});
    console.log(JSON.stringify(results.at(-1)));
  } finally {
    if (userPage) {
      for (const id of opened) {
        await direct.post(`${server}/api/support/tickets/${id}/close`, {headers: await bearer(userPage)}).catch(() => null);
      }
    }
    await browser.close();
    await direct.dispose();
  }
  const failed = results.filter(r => !r.pass);
  console.log(`${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
