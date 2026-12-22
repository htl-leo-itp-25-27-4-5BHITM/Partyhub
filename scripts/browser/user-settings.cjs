// Use only the disposable local realm and seeded PostgreSQL database.
const assert = require('node:assert/strict');
const {base, launchBrowser} = require('./lib/test-server.cjs');

const theme = '/api/me/settings';
const language = theme + '/language-region';
const notifications = '/api/me/notification-settings';
const privacy = '/api/me/privacy';
const overview = base + '/settings/index.html';

async function login(browser, username, password) {
  const page = await browser.newPage({locale: 'en-US', viewport: {width: 390, height: 844}});
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + '/profile/profile.html');
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  await page.waitForURL(base + '/profile/**');
  await page.waitForFunction(() => window.authService?.getAccessToken());
  const headers = {Authorization: 'Bearer ' + await page.evaluate(() => window.authService.getAccessToken())};
  async function api(path, data) {
    const method = data ? 'PUT' : 'GET';
    const response = await page.request.fetch(base + path, {headers, method, data});
    assert.equal(response.status(), 200, method + ' ' + path);
    return response.json();
  }
  const user = await api('/api/users/me');
  return {page, api, user, errors};
}

async function exercise({page, api, user}, other) {
  assert.notEqual(user.id, other.user.id);
  const originalTheme = await api(theme);
  const originalLanguage = await api(language);
  const originalAlerts = await api(notifications);
  const originalPrivacy = await api(privacy);
  const otherTheme = await other.api(theme);
  const profile = '/api/users/' + user.id;
  const originalProfile = Object.fromEntries(
    ['displayName', 'distinctName', 'phoneNumber', 'biography', 'gender', 'birthDate'].map(key => [key, user[key]]));
  const restore = [];

  async function open(name) {
    console.log('Settings: ' + name);
    await page.goto(overview);
    await page.locator('a[href="' + name + '.html"]').click();
    await page.waitForURL(base + '/settings/' + name + '.html');
  }

  async function save(path, control) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === base + path && r.request().method() === 'PUT'),
      control.click(),
    ]);
    assert.equal(response.status(), 200, 'saving ' + path);
  }

  try {
    await open('profile');
    await page.waitForFunction(() => document.querySelector('#displayName').value.length > 0);
    const bio = page.locator('#biography');
    const submit = page.locator('#saveBtn');
    assert.ok(await submit.isDisabled());
    await bio.fill('<b>invalid</b>');
    await submit.click();
    await page.locator('#biography[aria-invalid=true]').waitFor();
    assert.equal((await api('/api/users/me')).biography, user.biography);
    const text = "O'Brien & friends\nGrüße aus Wien";
    restore.push([profile, originalProfile]);
    await bio.fill(text);
    await save(profile, submit);
    await page.locator('#formStatus.success').waitFor();
    assert.equal((await api('/api/users/me')).biography, text);
    await page.reload();
    await page.waitForFunction(value => document.querySelector('#biography').value === value, text);
    assert.ok(await submit.isDisabled());

    // HTTPYac resets formats to Automatic. Non-default values make accidental resets visible.
    const formats = {locale: 'en', formatRegion: 'AT', dateFormat: 'ISO', timeFormat: 'H24',
      numberRegion: 'CH', weekStart: 'MON'};
    restore.push([language, originalLanguage]);
    await api(language, formats);
    await open('appearance');
    const choice = originalTheme.theme === 'DARK' ? 'LIGHT' : 'DARK';
    await page.locator('input[value=' + originalTheme.theme + ']:checked').waitFor();
    restore.push([theme, originalTheme]);
    await save(theme, page.locator('input[value=' + choice + ']'));
    assert.equal((await api(theme)).theme, choice);
    assert.deepEqual(await other.api(theme), otherTheme);
    assert.deepEqual(await api(language), formats);
    await page.reload();
    await page.locator('input[value=' + choice + ']:checked').waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme'), choice.toLowerCase());

    await open('notifications');
    const toggle = key => page.locator('[aria-labelledby="label-' + key + '"]');
    const master = toggle('allEnabled');
    await master.waitFor();
    restore.push([notifications, originalAlerts]);
    if (!originalAlerts.allEnabled) await save(notifications, master);
    const expected = {...originalAlerts, allEnabled: true};
    const recommendations = toggle('recommendedParties');
    assert.equal(await page.locator('#label-recommendedParties').textContent(), 'Recommended parties');
    assert.equal(await recommendations.isChecked(), expected.recommendedParties);
    assert.equal(await recommendations.isDisabled(), !expected.emailEnabled);
    if (!expected.emailEnabled) {
      await save(notifications, toggle('emailEnabled'));
      expected.emailEnabled = true;
    }
    for (const key of ['recommendedParties', 'emailEnabled', 'partyUpdates']) {
      await save(notifications, toggle(key));
      expected[key] = !expected[key];
      assert.deepEqual(await api(notifications), expected);
    }
    assert.ok(await recommendations.isDisabled());
    assert.equal(await recommendations.isChecked(), expected.recommendedParties);
    await save(notifications, master);
    expected.allEnabled = false;
    assert.deepEqual(await api(notifications), expected);
    await page.reload();
    await master.waitFor();
    assert.equal(await master.isChecked(), false);
    for (const key of ['emailEnabled', 'partyUpdates', 'inAppEnabled', 'recommendedParties']) {
      assert.ok(await toggle(key).isDisabled());
      assert.equal(await toggle(key).isChecked(), expected[key]);
    }
    // Fail only the next write, leaving reads and the subsequent retry real.
    await page.route(base + notifications, route => route.request().method() === 'PUT'
      ? route.fulfill({status: 503, json: {}}) : route.continue());
    await master.click();
    await page.locator('.settings-toast.visible.error').waitFor();
    assert.equal(await master.isChecked(), false);
    assert.ok(await toggle('partyUpdates').isDisabled());
    assert.deepEqual(await api(notifications), expected);
    await page.unroute(base + notifications);
    await save(notifications, master);
    assert.ok(await toggle('partyUpdates').isEnabled());
    assert.deepEqual(await api(notifications), {...expected, allEnabled: true});

    await open('privacy');
    assert.equal(originalPrivacy.pendingRequests, 0, 'use a fixture with no pending follow requests');
    const privateSwitch = page.locator('#privateSwitch');
    await page.locator('#requestsLabel:not(:empty)').waitFor({state: 'attached'});
    assert.equal(await privateSwitch.isChecked(), originalPrivacy.isPrivate);
    restore.push([privacy, {isPrivate: originalPrivacy.isPrivate}]);
    await save(privacy, privateSwitch);
    assert.equal((await api(privacy)).isPrivate, !originalPrivacy.isPrivate);
    await page.reload();
    await page.locator('#requestsLabel:not(:empty)').waitFor({state: 'attached'});
    assert.equal(await privateSwitch.isChecked(), !originalPrivacy.isPrivate);

    await open('language');
    const locale = 'de';
    await page.locator('.language-option[aria-current=true]').waitFor({state: 'attached'});
    await page.locator('#language-toggle').click();
    await save(language, page.locator('.language-option[value=' + locale + ']'));
    assert.deepEqual(await api(language), {...formats, locale});
    await page.reload();
    await page.locator('html[lang=' + locale + '] .language-option[aria-current=true][value=' + locale + ']')
      .waitFor({state: 'attached'});
  } finally {
    // Theme and language update the same row. Restore sequentially, even after a failure.
    const failures = [];
    for (const [path, data] of restore) {
      try { await api(path, data); }
      catch (error) { failures.push(error); }
    }
    if (failures.length) throw new AggregateError(failures, 'Failed to restore settings');
  }
}

(async () => {
  const browser = await launchBrowser();
  try {
    const owner = await login(browser, process.env.PARTYHUB_TEST_USER || 'viki_vej',
      process.env.PARTYHUB_TEST_PASSWORD || 'Demo-viki_vej-2026!');
    const other = await login(browser, process.env.PARTYHUB_TEST_OTHER_USER || 'carla_dimmler',
      process.env.PARTYHUB_TEST_OTHER_PASSWORD || 'Demo-carla_dimmler-2026!');
    await exercise(owner, other);
    assert.deepEqual([...owner.errors, ...other.errors], []);
    console.log('Passed user settings journeys');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
