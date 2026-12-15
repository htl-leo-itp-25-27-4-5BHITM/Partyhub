// End-to-end check of support tickets with real Keycloak logins: a user opens a ticket in the settings, the admin
// answers it in the admin area, the user is notified, replies and closes it; a suspended user appeals from the
// suspension page and the admin sees the appeal with its suspension.
// Needs a disposable local server with the dev seed and the local Keycloak realm. It suspends michael_wagner and
// lifts the suspension again; tickets and audit entries stay in the database.
// PARTYHUB_SERVER_URL: when the server runs on another port than the address Keycloak allows (PARTYHUB_TEST_URL),
// the test browser uses a small proxy that sends its requests for the test address to the server instead.
const {chromium, request} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const base = process.env.PARTYHUB_TEST_URL || 'http://localhost:8080';
const server = process.env.PARTYHUB_SERVER_URL || base;
for (const url of [base, server]) {
  if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw Error('Use a disposable local test server');
}
const accounts = {
  admin: [process.env.PARTYHUB_ADMIN_USER || 'partyhub-admin', process.env.PARTYHUB_ADMIN_PASSWORD || 'Demo-partyhub-admin-2026!'],
  user: ['viki_vej', 'Demo-viki_vej-2026!'],
  suspended: ['michael_wagner', 'Demo-michael_wagner-2026!'],
};
const evidence = path.join(__dirname, 'test-results');
fs.mkdirSync(evidence, {recursive: true});

/** A plain HTTP proxy for the test browser: requests for the test address go to the server, all others pass. */
function startProxy() {
  const from = new URL(base), to = new URL(server);
  const proxy = http.createServer((req, res) => {
    const url = new URL(req.url);
    const target = url.host === from.host ? to : url;
    const upstream = http.request({hostname: target.hostname, port: target.port, path: url.pathname + url.search,
      method: req.method, headers: req.headers}, answer => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    upstream.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(upstream);
  });
  return new Promise(resolve => proxy.listen(0, '127.0.0.1', () => resolve(proxy)));
}

(async () => {
  const proxy = server !== base ? await startProxy() : null;
  const browser = await chromium.launch({headless: true,
    ...(proxy ? {proxy: {server: `http://127.0.0.1:${proxy.address().port}`}, args: ['--proxy-bypass-list=<-loopback>']} : {}),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})});
  const results = [];
  const sessions = [];
  async function check(name, fn) {
    try { await fn(); results.push({name, pass: true}); }
    catch (error) { results.push({name, pass: false, error: error.message.split('\n').slice(0, 6).join(' ')}); }
    console.log(JSON.stringify(results.at(-1)));
  }

  async function signIn([username, password], start, viewport) {
    const context = await browser.newContext(viewport ? {viewport} : {});
    const page = await context.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(base + start);
    await page.locator('#username').fill(username);
    await page.locator('#password').fill(password);
    await page.locator('#kc-login').click();
    const session = {context, page, username};
    sessions.push(session);
    return session;
  }
  async function bearer(session) {
    await session.page.waitForFunction(() => window.authService?.getAccessToken());
    return {Authorization: `Bearer ${await session.page.evaluate(() => window.authService.getAccessToken())}`};
  }
  // Direct API calls with the session's token; they do not use the browser's proxy.
  const direct = await request.newContext();
  const api = (session, method, url, data) => bearer(session)
    .then(headers => direct.fetch(server + url, {method, headers, ...(data ? {data} : {})}));

  const subject = `Fish & chips "help" <3 ${Date.now()}`;
  let user, admin, suspended, michaelId, ticketId;
  try {
    user = await signIn(accounts.user, '/settings/index.html');
    await user.page.waitForURL(base + '/settings/**');

    await check('The settings link to Help & support', async () => {
      const row = user.page.locator('a.settings-row[href="support.html"]');
      await row.waitFor();
      assert.match(await row.innerText(), /Help & support/);
      await row.click();
      await user.page.waitForURL(base + '/settings/support.html');
      await user.page.locator('#newTicketButton').waitFor();
    });

    await check('An empty ticket is refused in the browser', async () => {
      await user.page.locator('#newTicketButton').click();
      await user.page.locator('#sendTicket').click();
      assert.equal(await user.page.locator('#ticketSubject').getAttribute('aria-invalid'), 'true');
      assert.notEqual(await user.page.locator('#ticketSubjectError').innerText(), '');
    });

    await check('The user opens a ticket and sees it with its text as written', async () => {
      await user.page.locator('#ticketCategory').selectOption('PROBLEM');
      await user.page.locator('#ticketSubject').fill(subject);
      await user.page.locator('#ticketMessage').fill('The map does not load.\nOn my phone & laptop.');
      await user.page.locator('#sendTicket').click();
      await user.page.waitForURL(/ticket=\d+/);
      ticketId = Number(new URL(user.page.url()).searchParams.get('ticket'));
      await user.page.locator('#ticketTitle', {hasText: subject}).waitFor();
      assert.equal(await user.page.locator('#ticketStatus').innerText(), 'Open');
      assert.equal(await user.page.locator('#ticketProgress [aria-current="step"]').innerText(), '1\nSent');
      assert.equal(await user.page.locator('.support-message-body').first().innerText(), 'The map does not load.\nOn my phone & laptop.');
      await user.page.goBack();
      await user.page.locator('#ticketList .support-row').first().waitFor();
      assert.match(await user.page.locator('#ticketList').innerText(), new RegExp(`Fish & chips "help" <3`));
    });

    admin = await signIn(accounts.admin, '/admin/admin.html');
    await admin.page.waitForURL(base + '/admin/admin.html');

    await check('The overview counts the waiting ticket', async () => {
      const tile = admin.page.locator('.admin-tile', {hasText: 'Tickets waiting'});
      await tile.waitFor();
      assert.ok(Number((await tile.innerText()).match(/\d+/)[0]) >= 1);
    });

    await check('The admin answers the ticket in the Tickets tab', async () => {
      await admin.page.locator('#tab-tickets').click();
      const entry = admin.page.locator('#ticketResults button', {hasText: subject});
      await entry.waitFor();
      await entry.click();
      await admin.page.locator('#ticketDetail h2', {hasText: subject}).waitFor();
      assert.match(await admin.page.locator('#ticketDetail').innerText(), /@viki_vej/);
      await admin.page.locator('#ticketDetail button', {hasText: 'Mark as in progress'}).click();
      await admin.page.locator('#ticketDetail .admin-ticket-status[data-status="IN_PROGRESS"]').waitFor();
      await admin.page.locator('#ticketReply').fill('Please reload the page & allow location access.');
      await admin.page.locator('#ticketDetail button', {hasText: 'Send reply'}).click();
      await admin.page.locator('#ticketDetail .admin-ticket-status[data-status="ANSWERED"]').waitFor();
      assert.match(await admin.page.locator('#ticketDetail').innerText(), /Team \(partyhub-admin\)/);
      await admin.page.screenshot({path: path.join(evidence, 'support-admin.png'), fullPage: true});
    });

    await check('The user is notified and the notification opens the ticket', async () => {
      await user.page.goto(base + '/notifications/notifications.html');
      await user.page.locator('.notif-card', {hasText: `The PartyHub team is working on your ticket "${subject}"`}).waitFor({timeout: 15000});
      const card = user.page.locator('.notif-card', {hasText: `The PartyHub team answered your ticket "${subject}"`});
      await card.waitFor({timeout: 15000});
      assert.doesNotMatch(await card.innerText(), /reload the page/);
      await card.locator('.btn-view-party').click();
      await user.page.waitForURL(new RegExp(`support\\.html\\?ticket=${ticketId}`));
      await user.page.locator('.support-message.from-team').waitFor();
      const team = await user.page.locator('.support-message.from-team').innerText();
      assert.match(team, /PartyHub team/);
      assert.doesNotMatch(team, /partyhub-admin/);
      assert.match(team, /Please reload the page & allow location access\./);
      assert.equal(await user.page.locator('#ticketProgress [aria-current="step"] .ticket-progress-label').innerText(), 'Answered');
      assert.equal(await user.page.locator('#ticketProgress li.done').count(), 2);
    });

    await check('The user replies and the ticket waits for the team again', async () => {
      await user.page.locator('#replyMessage').fill('Thanks, it works now.');
      await user.page.locator('#sendReply').click();
      await user.page.locator('#ticketStatus[data-status="OPEN"]').waitFor();
      assert.equal(await user.page.locator('.support-message').count(), 3);
    });

    await check('The user closes the ticket and can no longer write', async () => {
      await user.page.locator('#closeTicket').click();
      await user.page.locator('.settings-dialog .primary').click();
      await user.page.locator('#ticketStatus[data-status="CLOSED"]').waitFor();
      assert.equal(await user.page.locator('#replyForm').isVisible(), false);
      assert.match(await user.page.locator('#ticketNote').innerText(), /closed/i);
    });

    await check('The admin reopens and closes it; the user is told about the closing', async () => {
      await admin.page.locator('#ticketStatusFilter').selectOption('CLOSED');
      await admin.page.locator('#ticketFilters button[type=submit]').click();
      await admin.page.locator('#ticketResults button', {hasText: subject}).click();
      await admin.page.locator('#ticketDetail button', {hasText: 'Reopen'}).click();
      await admin.page.locator('#ticketDetail .admin-ticket-status[data-status="OPEN"]').waitFor();
      await admin.page.locator('#ticketDetail button', {hasText: 'Close'}).click();
      await admin.page.locator('#ticketDetail .admin-ticket-status[data-status="CLOSED"]').waitFor();
      const res = await api(user, 'GET', '/api/notifications');
      assert.ok((await res.json()).some(n => n.messageKey === 'notifications.system.support.closed'));
    });

    await check('The audit log lists the ticket actions', async () => {
      await admin.page.locator('#tab-audit').click();
      await admin.page.locator('#auditTarget').selectOption('TICKET');
      await admin.page.locator('#auditFilters button[type=submit]').click();
      await admin.page.locator('#auditList li', {hasText: 'Replied to ticket'}).first().waitFor();
      const text = await admin.page.locator('#auditList').innerText();
      assert.match(text, /Changed ticket status/);
      assert.match(text, /Closed → Open|Open → Closed/);
      assert.match(text, /@viki_vej/);
    });

    // Appeal: michael_wagner is suspended for 7 days.
    const found = await (await api(admin, 'GET', '/api/admin/users?q=michael_wagner')).json();
    michaelId = found.items.find(u => u.handle === 'michael_wagner').id;
    const suspend = await api(admin, 'POST', `/api/admin/users/${michaelId}/suspensions`, {duration: 'DAYS_7', category: 'SPAM'});
    assert.equal(suspend.status(), 201, 'suspend michael_wagner');

    suspended = await signIn(accounts.suspended, '/profile/profile.html', {width: 390, height: 844});

    await check('A suspended user appeals from the suspension page', async () => {
      await suspended.page.waitForURL(base + '/suspended/**');
      await suspended.page.locator('#appealForm').waitFor();
      await suspended.page.locator('#appealSend').click();
      assert.notEqual(await suspended.page.locator('#appealError').innerText(), '');
      await suspended.page.locator('#appealMessage').fill('I only shared my own party twice.');
      await suspended.page.locator('#appealSend').click();
      await suspended.page.locator('#appealConversation li').first().waitFor();
      assert.match(await suspended.page.locator('#appealStatus').innerText(), /Open/);
      assert.equal(await suspended.page.locator('#appealProgress [aria-current="step"] .ticket-progress-label').innerText(), 'Sent');
      assert.equal(await suspended.page.locator('#appealSend').innerText(), 'Send reply');
      const overflow = await suspended.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflow, false, 'no sideways scrolling on a phone');
      await suspended.page.screenshot({path: path.join(evidence, 'support-appeal.png'), fullPage: true});
    });

    await check('A suspended user cannot open other tickets', async () => {
      const res = await api(suspended, 'GET', '/api/support/tickets');
      assert.equal(res.status(), 403);
      assert.equal((await res.json()).error, 'ACCOUNT_SUSPENDED');
    });

    await check('The admin sees the appeal with its suspension and answers it', async () => {
      await admin.page.locator('#tab-tickets').click();
      await admin.page.locator('#ticketStatusFilter').selectOption('');
      await admin.page.locator('#ticketCategoryFilter').selectOption('APPEAL');
      await admin.page.locator('#ticketFilters button[type=submit]').click();
      const entry = admin.page.locator('#ticketResults button', {hasText: 'Appeal against a suspension'}).first();
      await entry.waitFor();
      await entry.click();
      await admin.page.locator('#ticketDetail .admin-ticket-suspension').waitFor();
      const text = await admin.page.locator('#ticketDetail').innerText();
      assert.match(text, /Currently suspended/);
      assert.match(text, /Still active/);
      assert.match(text, /I only shared my own party twice\./);
      await admin.page.locator('#ticketReply').fill('We checked it. The suspension stays.');
      await admin.page.locator('#ticketDetail button', {hasText: 'Send reply'}).click();
      await admin.page.locator('#ticketDetail .admin-ticket-status[data-status="ANSWERED"]').waitFor();
    });

    await check('The suspended user reads the answer on the suspension page', async () => {
      await suspended.page.reload();
      await suspended.page.locator('#appealConversation li.from-team').waitFor();
      assert.match(await suspended.page.locator('#appealConversation li.from-team').innerText(), /PartyHub team[\s\S]*The suspension stays\./);
    });

    await check('The support page fits a phone screen', async () => {
      const phone = await browser.newContext({viewport: {width: 390, height: 844}, storageState: await user.context.storageState()});
      const page = await phone.newPage();
      await page.goto(`${base}/settings/support.html?ticket=${ticketId}`);
      await page.locator('.support-message').first().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
      await page.screenshot({path: path.join(evidence, 'support-phone.png'), fullPage: true});
      await phone.close();
    });
  } catch (error) {
    results.push({name: 'setup', pass: false, error: error.message.split('\n')[0]});
    console.log(JSON.stringify(results.at(-1)));
  } finally {
    if (admin && michaelId) {
      const lift = await api(admin, 'POST', `/api/admin/users/${michaelId}/suspensions/active/lift`, {}).catch(() => null);
      console.log(`lift michael_wagner: ${lift ? lift.status() : 'failed'}`);
    }
    for (const session of sessions) await session.context.close();
    await browser.close();
    await direct.dispose();
    proxy?.close();
  }
  const failed = results.filter(r => !r.pass);
  console.log(`${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
