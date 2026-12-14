// Language switcher of the Keycloak login theme (keycloak-localization spec, task 7.4).
// Run against local Keycloak: node scripts/browser/login-theme-locale.cjs
// Temporarily enables a few locales on the local realm (admin/admin) and restores them afterwards.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const base = process.env.KEYCLOAK_URL || 'http://localhost:8000';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local Keycloak only');
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-login-locale-'));
const LOCALES = ['en', 'de', 'fr', 'ar'];
const authUrl = (uiLocale) => `${base}/realms/partyhub/protocol/openid-connect/auth?` + new URLSearchParams({
  client_id: 'frontend', redirect_uri: 'http://localhost:8080/', response_type: 'code', scope: 'openid',
  code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', code_challenge_method: 'S256', ui_locales: uiLocale,
});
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
  };
}

/** Every option is Keycloak's own locale URL for this step: same flow parameters, only kc_locale differs. */
async function assertKeycloakLinks(page) {
  const formAction = await page.locator('#kc-form-login').getAttribute('action');
  const flow = new URL(formAction, base).searchParams;
  const links = await page.locator('.ph-locale-item').evaluateAll((items) =>
    items.map((a) => ({ href: a.getAttribute('href'), lang: a.lang, hreflang: a.hreflang })));
  assert.deepEqual(links.map((l) => l.lang).sort(), [...LOCALES].sort());
  for (const link of links) {
    const url = new URL(link.href, base);
    assert.equal(url.origin, new URL(base).origin);
    assert.equal(url.pathname, '/realms/partyhub/login-actions/authenticate');
    assert.equal(url.searchParams.get('kc_locale'), link.lang);
    assert.equal(link.hreflang, link.lang);
    for (const key of ['client_id', 'tab_id', 'execution']) assert.equal(url.searchParams.get(key), flow.get(key), key);
  }
}

(async () => {
  const realm = await admin();
  const original = await realm.get();
  await realm.set({ internationalizationEnabled: true, supportedLocales: LOCALES, defaultLocale: 'en' });
  const browser = await chromium.launch(browserOptions);
  const passed = [];
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'en-US' });
      const page = await context.newPage();
      await page.goto(authUrl('en'));
      const toggle = page.locator('.ph-locale-toggle');
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');
      assert.equal(await page.locator('.ph-locale-item[aria-current="true"]').getAttribute('lang'), 'en');
      assert.equal(await page.locator('.ph-locale-flag').first().getAttribute('aria-hidden'), 'true');
      await assertKeycloakLinks(page);

      // Top inline-end corner, inside the viewport, no horizontal overflow.
      const box = await page.locator('.ph-locale').boundingBox();
      assert.ok(box.x + box.width <= width && box.x > width / 2 && box.y < 40, `switcher position ${JSON.stringify(box)}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow');
      const card = await page.locator('#kc-form').boundingBox();
      assert.ok(card.y >= box.y + box.height, 'switcher overlaps the card');

      // Keyboard: the switcher is the document's first tab stop (the form autofocuses the
      // username, so start from the top); Escape closes and returns focus.
      await page.evaluate(() => {
        document.body.tabIndex = -1;
        document.body.focus();
        document.body.removeAttribute('tabindex');
      });
      await page.keyboard.press('Tab');
      assert.ok(await toggle.evaluate((el) => el === document.activeElement), 'first tab stop');
      await page.keyboard.press('Enter');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      await page.keyboard.press('ArrowDown');
      assert.equal(await page.evaluate(() => document.activeElement.lang), 'en', 'arrow starts at current');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('[data-locale-switcher]').evaluate((d) => d.open), false);
      assert.ok(await toggle.evaluate((el) => el === document.activeElement), 'focus returns to toggle');
      await page.screenshot({ path: `${evidence}/en-${width}.png` });

      // Keyboard switch to Français through Keycloak's own URL.
      await page.keyboard.press('ArrowDown');
      for (let i = 0; i < LOCALES.length && await page.evaluate(() => document.activeElement.lang) !== 'fr'; i++) {
        await page.keyboard.press('ArrowDown');
      }
      await page.screenshot({ path: `${evidence}/open-${width}.png` });
      await Promise.all([page.waitForURL(/kc_locale=fr/), page.keyboard.press('Enter')]);
      assert.equal(await page.locator('html').getAttribute('lang'), 'fr');
      assert.equal(await page.locator('.ph-locale-item[aria-current="true"]').getAttribute('lang'), 'fr');
      assert.match(await toggle.ariaSnapshot(), /Français/);
      await page.screenshot({ path: `${evidence}/fr-${width}.png` });
      passed.push(`keyboard Français at ${width}px`);
      await context.close();
    }

    // Screen reader: translated-label slot plus the current language's own name.
    {
      const context = await browser.newContext({ locale: 'en-US' });
      const page = await context.newPage();
      await page.goto(authUrl('de'));
      const snapshot = await page.locator('.ph-locale-toggle').ariaSnapshot();
      assert.match(snapshot, /Deutsch/);
      assert.equal(await page.locator('.ph-locale-toggle [lang="de"]').textContent(), 'Deutsch');
      passed.push('screen reader label');
      await context.close();
    }

    // RTL: Arabic page mirrors the switcher to the top left.
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
      const page = await context.newPage();
      await page.goto(authUrl('ar'));
      assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
      const box = await page.locator('.ph-locale').boundingBox();
      assert.ok(box.x < 640, `rtl switcher at ${box.x}`);
      // Inputs and text align right; a Latin username keeps its own direction.
      const username = page.locator('#username');
      assert.equal(await username.evaluate((el) => getComputedStyle(el).direction), 'rtl');
      assert.equal(await username.evaluate((el) => getComputedStyle(el).unicodeBidi), 'plaintext');
      const link = await page.locator('#kc-form-options a').boundingBox();
      const card = await page.locator('#kc-form').boundingBox();
      assert.ok(link.x + link.width / 2 > card.x + card.width / 2 - 2, 'links centred or right');
      await username.fill('dana@example.com');
      await page.screenshot({ path: `${evidence}/ar-1280.png` });
      await page.locator('#kc-registration a').click();
      await page.locator('#kc-register-form').waitFor();
      assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
      assert.equal(await page.locator('#email').evaluate((el) => getComputedStyle(el).unicodeBidi), 'plaintext');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rtl overflow');
      await page.screenshot({ path: `${evidence}/ar-register-1280.png`, fullPage: true });
      passed.push('rtl switcher top left, form right-aligned, Latin input isolated');
      await context.close();
    }

    // Without JavaScript the <details> disclosure and plain links still work.
    {
      const context = await browser.newContext({ javaScriptEnabled: false, locale: 'en-US' });
      const page = await context.newPage();
      await page.goto(authUrl('en'));
      await page.locator('.ph-locale-toggle').click();
      await Promise.all([page.waitForURL(/kc_locale=fr/), page.locator('.ph-locale-item[lang="fr"]').click()]);
      assert.equal(await page.locator('html').getAttribute('lang'), 'fr');
      passed.push('no-JS switch');
      await context.close();
    }
  } finally {
    await browser.close();
    await realm.set({
      internationalizationEnabled: original.internationalizationEnabled,
      supportedLocales: original.supportedLocales || [],
      defaultLocale: original.defaultLocale,
    });
  }
  console.log(`PASS login locale switcher: ${passed.join(', ')}. Screenshots: ${evidence}`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
