// End-to-end check of the admin dashboard with real Keycloak logins: admin access, reports, moderation,
// suspensions (incl. the Keycloak account for permanent ones) and the audit log.
// Needs a disposable local server with the dev seed and the local Keycloak realm. It creates its own party and
// photo, suspends michael_wagner and lifts the suspension again; reports and audit entries stay in the database.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const base = process.env.PARTYHUB_TEST_URL || 'http://localhost:8080';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Use a disposable local test server');
const accounts = {
  // The dashboard account of the dev realm (realm role "admin" only, see PR #267). Older local realms still
  // have the role on "admin": set PARTYHUB_ADMIN_USER / PARTYHUB_ADMIN_PASSWORD for those.
  admin: [process.env.PARTYHUB_ADMIN_USER || 'partyhub-admin', process.env.PARTYHUB_ADMIN_PASSWORD || 'Demo-partyhub-admin-2026!'],
  host: ['katrin_bauer', 'Demo-katrin_bauer-2026!'],
  guest: ['viki_vej', 'Demo-viki_vej-2026!'],
  suspended: ['michael_wagner', 'Demo-michael_wagner-2026!'],
};
const evidence = path.join(__dirname, 'test-results');
fs.mkdirSync(evidence, {recursive: true});
const photo = path.join(__dirname, '../../api/testing.jpg');

(async () => {
  const browser = await chromium.launch({headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})});
  const results = [];
  const sessions = [];
  async function check(name, fn) {
    try { await fn(); results.push({name, pass: true}); }
    catch (error) { results.push({name, pass: false, error: error.message}); }
    console.log(JSON.stringify(results.at(-1)));
  }

  /** Signs in through Keycloak; party users go through a protected page because party pages are public. */
  async function signIn([username, password], start = '/profile/profile.html') {
    const context = await browser.newContext();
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
  async function notices(session, type) {
    const res = await session.context.request.get(`${base}/api/notifications?type=${type}`, {headers: await bearer(session)});
    assert.equal(res.status(), 200);
    return res.json();
  }

  let partyId, mediaId, host, guest, admin;
  try {
    // Fixtures: Katrin hosts a public party, Viki joins and uploads a photo.
    host = await signIn(accounts.host);
    await host.page.waitForURL(base + '/profile/**');
    const hostHeaders = await bearer(host);
    const created = await host.context.request.post(base + '/api/parties', {headers: hostHeaders, data: {
      title: `Admin check ${Date.now()}`, time_start: '2027-03-20T20:00:00', time_end: '2027-03-20T23:00:00',
      latitude: 48.3, longitude: 14.3, location_address: 'Local admin dashboard test', visibility: 'PUBLIC', max_people: 20}});
    assert.equal(created.status(), 201);
    partyId = Number(created.headers().location.split('/').at(-1));
    const title = (await (await host.context.request.get(`${base}/api/parties/${partyId}`, {headers: hostHeaders})).json()).title;

    guest = await signIn(accounts.guest);
    await guest.page.waitForURL(base + '/profile/**');
    const guestHeaders = await bearer(guest);
    assert.ok((await guest.context.request.post(`${base}/api/parties/${partyId}/join`, {headers: guestHeaders})).ok());
    const upload = await guest.context.request.post(`${base}/api/parties/${partyId}/media/upload`, {headers: guestHeaders,
      multipart: {file: {name: 'admin-check.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(photo)}}});
    assert.ok(upload.ok(), `upload: ${upload.status()}`);
    mediaId = (await (await guest.context.request.get(`${base}/api/parties/${partyId}/media`, {headers: guestHeaders})).json()).at(-1).id;

    await check('Admin signs in to the admin area without a party profile', async () => {
      admin = await signIn(accounts.admin, '/admin/admin.html');
      const profileLookups = [];
      admin.page.on('request', request => { if (request.url().includes('/api/users/me')) profileLookups.push(request.url()); });
      await admin.page.locator('body[data-admin-ready]').waitFor({timeout: 20000});
      await admin.page.locator('#tiles .admin-tile').first().waitFor();
      assert.equal(profileLookups.length, 0);
      await admin.page.goto(base + '/index.html');
      await admin.page.waitForURL(base + '/admin/admin.html');
      await admin.page.locator('body[data-admin-ready]').waitFor();
    });

    await check('The admin area scrolls with the mouse wheel down to the last ranking', async () => {
      await admin.page.locator('#tiles .admin-tile').first().waitFor();
      await admin.page.setViewportSize({width: 1280, height: 600});
      await admin.page.mouse.move(640, 400);
      await admin.page.mouse.wheel(0, 5000);
      await admin.page.waitForFunction(() => window.scrollY > 0
        && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1, null, {timeout: 5000});
      await admin.page.setViewportSize({width: 1280, height: 720});
    });

    await check('Figures agree with each other; a missing figure is shown as unknown', async () => {
      const value = label => admin.page.locator('#tiles .admin-tile', {has: admin.page.getByText(label, {exact: true})}).locator('.admin-tile-value');
      const data = await (await admin.context.request.get(base + '/api/admin/stats/dashboard?range=30d&limit=50', {headers: await bearer(admin)})).json();
      const sum = key => data.overview.series.reduce((total, point) => total + point[key], 0);
      assert.equal(data.overview.partiesCreated, sum('partiesCreated'));
      assert.equal(data.overview.joins, sum('joins'));
      assert.equal(data.overview.partiesCreated, data.topParties.length);
      await admin.page.reload();
      await admin.page.locator('#tiles .admin-tile').first().waitFor();
      assert.equal(await value('Parties created').textContent(), String(data.overview.partiesCreated));
      assert.equal(await value('Guests').textContent(), String(data.overview.totals.activeGuests));
      await admin.page.getByText(/^As of /).waitFor();

      await admin.page.route('**/api/admin/stats/dashboard?*', async route => {
        const body = await (await route.fetch()).json();
        delete body.overview.totals.activeGuests;
        body.overview.totals.users = null;
        await route.fulfill({json: body});
      }, {times: 1});
      await admin.page.reload();
      await admin.page.locator('#tiles .admin-tile').first().waitFor();
      assert.equal(await value('Guests').textContent(), '–');
      assert.equal(await value('Users').textContent(), '–');
      await admin.page.reload();
      await admin.page.locator('#tiles .admin-tile').first().waitFor();
      await admin.page.screenshot({path: path.join(evidence, 'admin-overview.png'), fullPage: true});
    });

    await check('A party user is sent away from the admin area', async () => {
      await guest.page.goto(base + '/admin/admin.html');
      await guest.page.waitForURL(base + '/index.html');
      assert.equal(await guest.page.locator('#tiles .admin-tile').count(), 0);
    });

    await check('Users report a party, a photo and a user; the reporter is offered to block', async () => {
      await guest.page.goto(`${base}/advancedPartyInfos/advancedPartyInfos.html?id=${partyId}`);
      await guest.page.locator('#reportPartyBtn').click();
      let dialog = guest.page.locator('dialog.report-dialog');
      await dialog.getByLabel('Fake or scam party').check();
      await dialog.locator('#reportText').fill('The address does not exist.');
      await dialog.getByRole('button', {name: 'Send report'}).click();
      await dialog.getByText(/Thanks for your report|Already reported/).waitFor();
      await dialog.getByRole('button', {name: 'Close'}).click();

      await host.page.goto(`${base}/gallery/gallery.html?id=${partyId}`);
      await host.page.locator('.gallery-item').last().click();
      await host.page.locator('.image-modal .modal-report').click();
      dialog = host.page.locator('dialog.report-dialog');
      await dialog.getByLabel('Privacy violation').check();
      await dialog.getByRole('button', {name: 'Send report'}).click();
      await dialog.getByText(/Thanks for your report|Already reported/).waitFor();
      await dialog.getByRole('button', {name: 'Close'}).click();
      assert.equal(await host.page.locator('.image-modal.active').count(), 1, 'the photo viewer stays open');

      await guest.page.goto(`${base}/profile/profile.html?handle=${accounts.suspended[0]}`);
      await guest.page.locator('.profile-more-btn').click();
      await guest.page.getByRole('menuitem', {name: 'Report'}).click();
      dialog = guest.page.locator('dialog.report-dialog');
      await dialog.getByLabel('Spam or advertising').check();
      await dialog.getByRole('button', {name: 'Send report'}).click();
      await dialog.getByRole('button', {name: 'Block too'}).waitFor();
      await dialog.getByRole('button', {name: 'Not now'}).click();
    });

    await check('Reports show a priority; admins change it, filter by it and return it to automatic', async () => {
      await admin.page.locator('#tab-reports').click();
      const entry = admin.page.locator('#reportResults button', {hasText: `Party: ${title}`});
      await entry.getByText('Normal priority').waitFor();
      await entry.click();
      const priority = admin.page.locator('#reportDetailPriority');
      await priority.waitFor();
      assert.equal(await priority.inputValue(), 'AUTOMATIC');
      await priority.selectOption('HIGH');
      await admin.page.locator('#reportDetail').getByText('Set by an admin').waitFor();
      await entry.getByText('High priority').waitFor();
      await admin.page.locator('#reportPriority').selectOption('HIGH');
      await admin.page.locator('#panel-reports form button[type=submit]').click();
      await entry.waitFor();
      await admin.page.locator('#reportPriority').selectOption('LOW');
      await admin.page.locator('#panel-reports form button[type=submit]').click();
      await entry.waitFor({state: 'detached'});
      await admin.page.locator('#reportPriority').selectOption('');
      await admin.page.locator('#panel-reports form button[type=submit]').click();
      await entry.waitFor();
      await admin.page.screenshot({path: path.join(evidence, 'admin-report-priority.png'), fullPage: true});
      await priority.selectOption('AUTOMATIC');
      await entry.getByText('Normal priority').waitFor();
    });

    await check('Admin resolves the party report; the reporter gets feedback without the internal note', async () => {
      await admin.page.locator('#tab-reports').click();
      // The photo entry also contains the party title ("Photo: photo in …"), so match the party entry exactly.
      await admin.page.locator('#reportResults button', {hasText: `Party: ${title}`}).click();
      await admin.page.locator('#resolutionNote').fill('Checked: venue is fake.');
      await admin.page.getByRole('button', {name: 'Action taken'}).click();
      await admin.page.locator('#reportDetail').getByText('0 pending').waitFor();
      const feedback = (await notices(guest, 'REPORT_REVIEWED')).find(n => n.message.includes(title));
      assert.ok(feedback && feedback.message.includes('took action') && feedback.senderId === null);
      assert.ok(!feedback.message.includes('Checked'));
    });

    await check('Admin looks at the reported photo and removes it; the uploader is notified', async () => {
      await admin.page.locator('#tab-reports').click();
      await admin.page.locator('#reportResults button', {hasText: `photo in ${title}`}).click();
      await admin.page.locator('#reportDetail .admin-photo img[src^="blob:"]').waitFor();
      await admin.page.locator('#reportDetail').getByRole('button', {name: 'Remove photo…'}).click();
      await admin.page.locator(`#removeCategory${mediaId}`).selectOption('PRIVACY_VIOLATION');
      await admin.page.locator('#reportDetail').getByRole('button', {name: 'Remove photo', exact: true}).click();
      await admin.page.getByText('Photo removed.').waitFor();
      assert.ok((await notices(guest, 'MEDIA_REMOVED_BY_ADMIN')).some(n => n.message.includes(title)));
    });

    await check('Admin cancels the party; host and guest are notified by PartyHub', async () => {
      await admin.page.locator('#tab-parties').click();
      await admin.page.locator('#partyQuery').fill(title);
      await admin.page.locator('#partySearch button[type=submit]').click();
      await admin.page.locator('#partyResults button', {hasText: title}).click();
      await admin.page.locator(`#cancelCategory${partyId}`).selectOption('SCAM_PARTY');
      await admin.page.getByRole('button', {name: 'Cancel party'}).click();
      await admin.page.getByText('This party was canceled.').waitFor();
      assert.ok((await notices(guest, 'PARTY_CANCELED_BY_ADMIN')).some(n => n.message.includes('was canceled by PartyHub')));
      await host.page.goto(base + '/notifications/notifications.html');
      const card = host.page.locator('.notif-card', {has: host.page.locator('.notif-message', {hasText: `canceled your party "${title}"`})});
      await card.waitFor();
      assert.equal(await card.locator('img[alt="PartyHub"]').count(), 1);
      assert.equal(await card.locator('a.avatar-link').count(), 0);
      partyId = null;
    });

    await check('A custom length is checked, shown as entered and ends on the open suspension page', async () => {
      await admin.page.locator('#tab-users').click();
      await admin.page.locator('#userQuery').fill(accounts.suspended[0]);
      await admin.page.locator('#userSearch button[type=submit]').click();
      await admin.page.locator('#userResults button', {hasText: accounts.suspended[0]}).click();
      const tools = admin.page.locator('#userDetail .admin-moderation');
      const amount = tools.locator('input[type=number]');
      await tools.locator('select').first().waitFor();
      assert.equal(await amount.isVisible(), false);
      await tools.locator('select').first().selectOption('CUSTOM');
      const suspend = admin.page.getByRole('button', {name: 'Suspend user'});
      for (const invalid of ['', '0', '1.5']) {
        await amount.fill(invalid);
        await suspend.click();
        await tools.getByText('Enter a whole number of at least 1.').waitFor();
      }
      await amount.fill('61');
      await tools.getByLabel('Custom length: unit').selectOption('MONTHS');
      await suspend.click();
      await tools.getByText(/at most 5 years/).waitFor();
      await admin.page.screenshot({path: path.join(evidence, 'admin-custom-length.png'), fullPage: true});

      await amount.fill('1');
      await tools.getByLabel('Custom length: unit').selectOption('MINUTES');
      await suspend.click();
      await admin.page.getByText(/Suspended for 1 minute ·/).waitFor();
      assert.equal(await amount.inputValue(), '1');
      const waiting = await signIn(accounts.suspended);
      await waiting.page.waitForURL(base + '/suspended/suspended.html');
      await waiting.page.getByText('An admin suspended your account for 1 minute.').waitFor();
      await waiting.page.getByText('Your account is active again').waitFor({timeout: 75000});
      assert.equal(await waiting.page.locator('#suspendedDetails').isVisible(), false);
      await waiting.page.locator('#backToApp').click();
      await waiting.page.waitForURL(base + '/index.html');
    });

    await check('A suspended user sees only the suspension page; permanent disables the Keycloak account', async () => {
      await admin.page.locator('#tab-users').click();
      await admin.page.locator('#userQuery').fill(accounts.suspended[0]);
      await admin.page.locator('#userSearch button[type=submit]').click();
      await admin.page.locator('#userResults button', {hasText: accounts.suspended[0]}).click();
      const tools = admin.page.locator('#userDetail .admin-moderation');
      await tools.locator('select').first().waitFor();
      await tools.getByLabel('Reason').selectOption('HARASSMENT');
      await tools.locator('textarea').first().fill('Please treat other guests with respect.');
      await admin.page.getByRole('button', {name: 'Suspend user'}).click();
      await admin.page.getByText(/Suspended for 7 days/).waitFor();

      const suspended = await signIn(accounts.suspended);
      await suspended.page.waitForURL(base + '/suspended/suspended.html');
      await suspended.page.getByText('An admin suspended your account for 7 days.').waitFor();
      await suspended.page.getByText('Please treat other guests with respect.').waitFor();
      assert.equal(await suspended.page.locator('#backToApp').isVisible(), false);
      // On a small screen the card starts below the top edge and the wheel reaches the log out button.
      await suspended.page.setViewportSize({width: 360, height: 300});
      assert.ok((await suspended.page.locator('.suspended-card').boundingBox()).y >= 0, 'card is cut off at the top');
      await suspended.page.mouse.move(180, 150);
      await suspended.page.mouse.wheel(0, 5000);
      await suspended.page.waitForFunction(() => window.scrollY > 0
        && document.getElementById('logoutButton').getBoundingClientRect().bottom <= window.innerHeight, null, {timeout: 5000});

      await tools.locator('select').first().selectOption('PERMANENT');
      await admin.page.getByRole('button', {name: 'Change length'}).click();
      await admin.page.getByText(/Suspended for an unlimited time/).waitFor();
      const refused = await signIn(accounts.suspended);
      await refused.page.getByText(/disabled/i).first().waitFor();
    });

    await check('Lifting the suspension restores access; the audit log lists the actions', async () => {
      await admin.page.getByRole('button', {name: 'Lift suspension'}).click();
      await admin.page.getByText('Saved.').waitFor();
      const back = await signIn(accounts.suspended);
      await back.page.waitForURL(base + '/profile/**');
      await admin.page.locator('#tab-audit').click();
      await admin.page.locator('#auditList .admin-report-item').first().waitFor();
      const log = await admin.page.locator('#auditList').textContent();
      for (const label of ['Suspended user', 'Changed suspension', 'Lifted suspension', 'Canceled party', 'Removed photo', 'Resolved reports', 'Changed report priority'])
        assert.ok(log.includes(label), label);
      await admin.page.screenshot({path: path.join(evidence, 'admin-audit-log.png'), fullPage: true});
    });
  } finally {
    // The party is removed by the cancellation check; delete it here if that check did not get that far.
    if (partyId && host) await host.context.request.delete(`${base}/api/parties/${partyId}`, {headers: await bearer(host)});
    fs.writeFileSync(path.join(evidence, 'admin-dashboard.json'), JSON.stringify({results}, null, 2));
    await browser.close();
  }
  if (results.length === 0 || results.some(x => !x.pass)) process.exitCode = 1;
})().catch(error => { console.error(error.message); process.exitCode = 1; });
