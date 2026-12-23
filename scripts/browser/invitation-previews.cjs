// Run against the local dev seed with node scripts/browser/invitation-previews.cjs.
const assert = require('node:assert/strict');
const {base, launchBrowser} = require('./lib/test-server.cjs');

async function check(browser, width) {
  const page = await browser.newPage({viewport: {width, height: 800}, locale: 'en-US'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const fits = async () => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth), 'horizontal overflow at ' + width);
  const details = id => base + '/advancedPartyInfos/advancedPartyInfos.html?id=' + id;

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {value: undefined});
    Object.defineProperty(navigator, 'clipboard', {value: undefined});
  });
  await page.goto(base + '/p/3');
  await fits();
  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  assert.equal(new URL(image).origin, base);
  assert.deepEqual(await page.evaluate(async src => {
    const poster = new Image();
    poster.src = src;
    await poster.decode();
    return [poster.naturalWidth, poster.naturalHeight];
  }, image), [1200, 630]);

  await page.locator('#open-party').click();
  await page.waitForURL(details(3));
  await page.locator('.party-title').filter({hasText: 'Sunset Beats'}).waitFor();
  await fits();

  await page.locator('#sharePartyBtn').click();
  await page.locator('#sharePartyDialog').waitFor();
  await page.locator('#sharePartyPoster').evaluate(img => img.decode());
  assert.equal(await page.inputValue('#sharePartyLink'), base + '/p/3');
  assert.equal(await page.locator('#sharePartyNative').isVisible(), false);
  await page.locator('#sharePartyCopy').click();
  assert.equal(await page.evaluate(() => window.getSelection().toString()), base + '/p/3');
  await fits();
  await page.keyboard.press('Escape');
  await page.locator('#sharePartyDialog').waitFor({state: 'hidden'});

  await page.goto(base + '/invite#9');
  await fits();
  assert.doesNotMatch(await page.content(), /Steyregg|Private Dinner Party/i);
  await page.locator('#open-party').click();
  await page.waitForURL(details(9));
  await page.locator('#party-login').waitFor();
  assert.doesNotMatch(await page.locator('body').innerText(), /Steyregg|Private Dinner Party/i);
  assert.deepEqual(errors, []);
  await page.close();
  console.log('Invitation preview and handoff passed at ' + width + 'px');
}

(async () => {
  const browser = await launchBrowser();
  try {
    for (const width of [360, 1280]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
