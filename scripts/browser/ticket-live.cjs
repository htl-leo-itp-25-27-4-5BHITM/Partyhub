// End-to-end check that open ticket conversations update themselves, with real Keycloak logins: the admin's reply
// appears on the user's ticket page and the user's reply in the admin area without a reload, while both keep what they
// are typing; an answer to an appeal appears on the suspension page.
// Needs a disposable local server with the dev seed and the local Keycloak realm. It suspends michael_wagner and
// lifts the suspension again; the user's ticket is closed at the end; tickets and audit entries stay in the database.
// Ports: see lib/test-server.cjs (PARTYHUB_TEST_URL, PARTYHUB_SERVER_URL).
const {request} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {base, server, launchBrowser, plainText} = require('./lib/test-server.cjs');

const accounts = {
  admin: [process.env.PARTYHUB_ADMIN_USER || 'partyhub-admin', process.env.PARTYHUB_ADMIN_PASSWORD || 'Demo-partyhub-admin-2026!'],
  user: ['viki_vej', 'Demo-viki_vej-2026!'],
  suspended: ['michael_wagner', 'Demo-michael_wagner-2026!'],
};
const LIVE = 12000; // refresh every 5 s, the requirement says within 10 s
const evidence = path.join(__dirname, 'test-results');
fs.mkdirSync(evidence, {recursive: true});

(async () => {
  const browser = await launchBrowser();
  const results = [];
  const contexts = [];
  async function check(name, fn) {
    try { await fn(); results.push({name, pass: true}); }
    catch (error) { results.push({name, pass: false, error: error.message.split('\n').slice(0, 6).join(' ')}); }
    console.log(JSON.stringify(results.at(-1)));
  }
  async function signIn([username, password], start) {
    const context = await browser.newContext();
    contexts.push(context);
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
  const api = (page, method, url, data) => bearer(page)
    .then(headers => direct.fetch(server + url, {method, headers, ...(data ? {data} : {})}));
  /** A marker that a reload would wipe. */
  const mark = page => page.evaluate(() => { window.__noReload = true; });
  const notReloaded = async page => assert.equal(await page.evaluate(() => window.__noReload), true, 'the page was reloaded');

  const subject = `Live check ${Date.now()}`;
  let user, admin, suspended, ticketId, michaelId;
  try {
    user = await signIn(accounts.user, '/settings/index.html');
    await user.waitForURL(base + '/settings/**');
    // The settings page links the Keycloak account to the PartyHub user first (/api/users/me).
    await user.locator('a.settings-row[href="support.html"]').waitFor();
    const opened = await api(user, 'POST', '/api/support/tickets', {category: 'QUESTION', subject, message: 'Is anyone there?'});
    assert.equal(opened.status(), 201, `open ticket: ${opened.status()} ${await opened.text()}`);
    ticketId = (await opened.json()).id;
    await user.goto(`${base}/settings/support.html?ticket=${ticketId}`);
    await user.locator('#ticketConversation li').first().waitFor();

    admin = await signIn(accounts.admin, '/admin/admin.html');
    await admin.waitForURL(base + '/admin/admin.html');
    await admin.locator('#tab-tickets').click();
    await admin.locator('#ticketResults button', {hasText: subject}).click();
    await admin.locator('#ticketDetail h2', {hasText: subject}).waitFor();
    await mark(user);
    await mark(admin);

    await check("The admin's reply appears on the user's page; the user's draft stays", async () => {
      await user.locator('#replyMessage').fill('Half-written thought');
      await admin.locator('#ticketReply').fill('Yes, the team is here.');
      await admin.locator('#ticketDetail button', {hasText: 'Send reply'}).click();
      await user.locator('.support-message.from-team', {hasText: 'Yes, the team is here.'}).waitFor({timeout: LIVE});
      await notReloaded(user);
      assert.equal(await user.locator('#replyMessage').inputValue(), 'Half-written thought');
      assert.equal(await user.locator('#ticketConversation li').count(), 2);
      assert.match(plainText(await user.locator('#ticketStatus').innerText()), /Answered/);
      assert.equal(await user.locator('#ticketProgress [aria-current="step"] .ticket-progress-label').innerText(), 'Answered');
      assert.match(await user.locator('[data-conversation-live]').textContent(), /Yes, the team is here\./);
      await user.screenshot({path: path.join(evidence, 'ticket-live-user.png'), fullPage: true});
    });

    await check("The user's reply appears in the admin area; the admin's draft and cursor stay", async () => {
      const draft = admin.locator('#ticketReply');
      await draft.fill('Let me check that');
      await draft.focus();
      await user.locator('#replyMessage').fill('Thanks! One more question.');
      await user.locator('#sendReply').click();
      await admin.locator('.admin-ticket-message', {hasText: 'Thanks! One more question.'}).waitFor({timeout: LIVE});
      await notReloaded(admin);
      assert.equal(await admin.locator('#ticketReply').inputValue(), 'Let me check that');
      assert.equal(await admin.evaluate(() => document.activeElement?.id), 'ticketReply');
      assert.equal(await admin.locator('.admin-ticket-message').count(), 3);
      assert.match(plainText(await admin.locator('#ticketDetail .admin-ticket-status').innerText()), /Open/);
      await admin.locator('#ticketResults button', {hasText: subject}).locator('.admin-ticket-status', {hasText: 'Open'}).waitFor();
      await admin.screenshot({path: path.join(evidence, 'ticket-live-admin.png'), fullPage: true});
    });

    await check('Closing in the admin area shows up on the user page', async () => {
      await admin.locator('#ticketDetail button', {hasText: /^Close$/}).click();
      await user.locator('#ticketNote', {hasText: /closed/i}).waitFor({timeout: LIVE});
      assert.equal(await user.locator('#sendReply').isVisible(), false);
      assert.equal(await user.locator('#ticketConversation li').count(), 3);
      await notReloaded(user);
    });

    await check('An answer to an appeal appears on the suspension page', async () => {
      const found = await (await api(admin, 'GET', '/api/admin/users?q=michael_wagner')).json();
      michaelId = found.items.find(u => u.handle === 'michael_wagner').id;
      const suspend = await api(admin, 'POST', `/api/admin/users/${michaelId}/suspensions`, {duration: 'DAYS_7', category: 'SPAM'});
      assert.equal(suspend.status(), 201, `suspend: ${suspend.status()}`);
      suspended = await signIn(accounts.suspended, '/profile/profile.html');
      await suspended.waitForURL(base + '/suspended/**');
      await suspended.locator('#appealMessage').fill('Please look at this again.');
      await suspended.locator('#appealSend').click();
      await suspended.locator('#appealConversation li').first().waitFor();
      await mark(suspended);
      const appeal = (await (await api(suspended, 'GET', '/api/support/appeal')).json()).appeal;
      const answer = await api(admin, 'POST', `/api/admin/tickets/${appeal.id}/messages`, {message: 'We are looking at it.'});
      assert.equal(answer.status(), 200);
      await suspended.locator('#appealConversation li.from-team', {hasText: 'We are looking at it.'}).waitFor({timeout: LIVE});
      await notReloaded(suspended);
      assert.equal(await suspended.locator('#appealConversation li').count(), 2);
      assert.equal(await suspended.locator('#appealProgress [aria-current="step"] .ticket-progress-label').innerText(), 'Answered');
    });

    await check('No requests while the page is hidden', async () => {
      let calls = 0;
      user.on('request', r => { if (r.url().includes(`/api/support/tickets/${ticketId}`)) calls += 1; });
      await user.evaluate(() => Object.defineProperty(document, 'visibilityState', {get: () => 'hidden', configurable: true}));
      await user.waitForTimeout(11000);
      assert.equal(calls, 0, `${calls} refreshes while hidden`);
    });
  } catch (error) {
    results.push({name: 'setup', pass: false, error: error.message.split('\n').slice(0, 4).join(' ')});
    console.log(JSON.stringify(results.at(-1)));
  } finally {
    if (admin && michaelId) {
      const lift = await api(admin, 'POST', `/api/admin/users/${michaelId}/suspensions/active/lift`, {}).catch(() => null);
      console.log(`lift michael_wagner: ${lift ? lift.status() : 'failed'}`);
    }
    if (user && ticketId) await api(user, 'POST', `/api/support/tickets/${ticketId}/close`).catch(() => null);
    for (const context of contexts) await context.close();
    await browser.close();
    await direct.dispose();
  }
  const failed = results.filter(r => !r.pass);
  console.log(`${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
