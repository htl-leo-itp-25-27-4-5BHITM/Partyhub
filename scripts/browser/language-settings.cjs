// Language & Region settings, guest persistence and the per-account cache (tasks 6.1-6.4).
// Serves the static app itself: node scripts/browser/language-settings.cjs
//
// The served registry marks de, es, fr and sv as complete with small stub catalogs, because only
// English is complete before the translations land. Signed-in cases use a stubbed session and
// routed API answers: they check the page logic, not authentication.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const web = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-language-settings-'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const COMPLETE = ['de', 'es', 'fr', 'sv'];
// A language that stays incomplete in the served registry, to check it is not offered (none once all are done).
const INCOMPLETE = JSON.parse(fs.readFileSync(path.join(web, 'i18n/registry.json'), 'utf8'))
  .languages.find(l => l.status !== 'complete' && !COMPLETE.includes(l.code));
const STUB_CATALOGS = {
  de: { common: { common: { languageLink: { label: 'Sprache:' } } }, settings: { settings: { language: { title: 'Sprache' } } } },
  es: { common: { common: { languageLink: { label: 'Idioma:' } } }, settings: { settings: { language: { title: 'Idioma' } } } },
  fr: { common: { common: { languageLink: { label: 'Langue :' } } }, settings: { settings: { language: { title: 'Langue' } } } },
  sv: { common: { common: { languageLink: { label: 'Språk:' } } }, settings: { settings: { language: { title: 'Språk' } } } },
};

function serve() {
  const server = http.createServer((req, res) => {
    const file = path.normalize(path.join(web, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!file.startsWith(web) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function patchedBundle() {
  const bundle = fs.readFileSync(path.join(web, 'i18n/boot.generated.js'), 'utf8');
  const marker = 'window.PARTYHUB_LOCALE_REGISTRY = Object.freeze(';
  const start = bundle.indexOf(marker) + marker.length;
  const end = bundle.indexOf(');\n', start);
  const registry = JSON.parse(bundle.slice(start, end));
  for (const code of COMPLETE) {
    registry.languages.find(l => l.code === code).status = 'complete';
    registry.catalogs[code] = { version: 'test', namespaces: ['common', 'settings'] };
  }
  return bundle.slice(0, start) + JSON.stringify(registry) + bundle.slice(end);
}

/** Routes for every page: patched boot bundle, stub catalogs, and an API that knows `accounts`. */
async function prepare(context, { accounts = {}, failPut = false } = {}) {
  const bundle = patchedBundle();
  const writes = [];
  await context.route('**/i18n/boot.generated.js*', route => route.fulfill({ contentType: 'text/javascript', body: bundle }));
  await context.route(/\/i18n\/locales\/(de|es|fr|sv)\/(\w+)\.json/, route => {
    const [, code, ns] = route.request().url().match(/\/locales\/([\w-]+)\/(\w+)\.json/);
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(STUB_CATALOGS[code]?.[ns] || {}) });
  });
  await context.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const token = (request.headers().authorization || '').replace('Bearer ', '');
    const account = accounts[token];
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (!account) return json(404, {});
    if (url.pathname === '/api/users/me') return json(200, { id: account.id, username: account.name, email: `${account.name}@example.org` });
    if (url.pathname === '/api/me/settings') return json(200, { theme: 'SYSTEM' });
    if (url.pathname === '/api/me/settings/language-region') {
      if (request.method() === 'PUT') {
        writes.push({ id: account.id, body: request.postDataJSON() });
        if (failPut) return json(500, { error: 'internal', code: 'internal', message: 'Internal error' });
        account.setting = request.postDataJSON();
      }
      return json(200, account.setting);
    }
    return json(404, {});
  });
  return writes;
}

/** A signed-in tab for a stubbed account (session in sessionStorage, as auth-service.js keeps it). */
async function signIn(page, base, token, id) {
  await page.goto(`${base}/manifest.json`);
  await page.evaluate(([token, id]) => {
    sessionStorage.setItem('partyhub_keycloak_session', JSON.stringify({ accessToken: token, expiresAt: Math.floor(Date.now() / 1000) + 3600 }));
    sessionStorage.setItem('partyhub_current_user', JSON.stringify({ id }));
  }, [token, id]);
}

const automatic = { locale: null, formatRegion: null, dateFormat: null, timeFormat: null, numberRegion: null, weekStart: null };
const storageOf = page => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
const settled = page => page.waitForFunction(() => !document.documentElement.classList.contains('i18n-pending'));
const currentValue = page => page.locator('.language-option[aria-current="true"]').getAttribute('value');
const waitCurrent = (page, value) => page.waitForFunction(v => document.querySelector('.language-option[aria-current="true"]')?.value === v, value);
/** Opens the dropdown with the mouse and picks the option showing `name`. */
async function pick(page, name) {
  await page.locator('#language-toggle').click();
  await page.locator('.language-option', { hasText: name }).click();
}

(async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const results = [];
  try {
    // Guest: no link on the start page, nothing stored on arrival, keyboard-only selection of Svenska.
    for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
      const context = await browser.newContext({ locale: 'en-US', viewport });
      await prepare(context);
      const page = await context.newPage();
      await page.goto(`${base}/index.html`);
      await settled(page);
      assert.equal(await page.locator('a[data-language-link]').count(), 0, 'the start page has no language link');
      await page.goto(`${base}/settings/language.html?return=%2Findex.html`);
      await settled(page);
      assert.equal(await page.locator('#language-back').getAttribute('href'), '/index.html');
      assert.equal(await currentValue(page), '', 'Automatic until chosen');
      if (INCOMPLETE) {
        assert.equal(await page.locator('.language-option', { hasText: INCOMPLETE.endonym }).count(), 0, `incomplete ${INCOMPLETE.code} is not listed`);
      }
      assert.equal(await page.locator('select, input[type="search"]').count(), 0, 'one dropdown, no other controls');
      assert.deepEqual(Object.keys(await storageOf(page)).filter(k => k.startsWith('partyhub_locale')), [], 'nothing stored before a choice');

      // Enter opens and focuses the current option, Escape closes and returns focus to the toggle.
      await page.locator('#language-toggle').focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement?.classList.contains('language-option'));
      assert.equal(await page.evaluate(() => document.activeElement.value), '');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.getElementById('language-menu').open), false);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'language-toggle');

      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement?.classList.contains('language-option'));
      await page.screenshot({ path: path.join(evidence, `language-open-${viewport.width}.png`) });
      for (let i = 0; i < 40 && await page.evaluate(() => document.activeElement?.value) !== 'sv'; i += 1) {
        await page.keyboard.press('ArrowDown');
      }
      assert.equal(await page.evaluate(() => document.activeElement?.value), 'sv', 'arrow keys reach Svenska');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.documentElement.lang === 'sv');
      assert.equal(await page.locator('h1').innerText(), 'Språk');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'language-toggle', 'focus returns to the toggle');
      assert.equal(await page.locator('#language-current [lang="sv"]').innerText(), 'Svenska');
      assert.equal(await page.locator('#language-current .fi').getAttribute('aria-hidden'), 'true');
      await waitCurrent(page, 'sv');
      assert.deepEqual(JSON.parse((await storageOf(page)).partyhub_locale_guest), { locale: 'sv', prefs: {} });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 0, `no horizontal scroll at ${viewport.width}px (${overflow})`);
      await page.screenshot({ path: path.join(evidence, `language-sv-${viewport.width}.png`), fullPage: true });
      await context.close();
      results.push(`keyboard Svenska at ${viewport.width}px`);
    }

    // Guest: Español survives a reload of the start page, whatever the browser language.
    {
      const context = await browser.newContext({ locale: 'en-US' });
      await prepare(context);
      const page = await context.newPage();
      await page.goto(`${base}/settings/language.html?return=%2Findex.html`);
      await settled(page);
      await pick(page, 'Español');
      await page.waitForFunction(() => document.documentElement.lang === 'es');
      assert.equal(await page.evaluate(() => document.getElementById('language-menu').open), false, 'choosing closes the dropdown');
      await page.locator('#language-back').click();
      await page.waitForURL(`${base}/index.html`);
      await page.reload();
      await settled(page);
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'es');
      assert.deepEqual(JSON.parse((await storageOf(page)).partyhub_locale_guest), { locale: 'es', prefs: {} });
      await context.close();
      results.push('guest Español persists');
    }

    // The return parameter never leaves the origin.
    {
      const context = await browser.newContext({ locale: 'en-US' });
      await prepare(context);
      const page = await context.newPage();
      for (const evil of ['https://evil.example/', '//evil.example', '/\\evil.example', 'javascript:alert(1)']) {
        await page.goto(`${base}/settings/language.html?return=${encodeURIComponent(evil)}`);
        await settled(page);
        await page.waitForFunction(() => document.getElementById('language-back').getAttribute('href') === '/index.html');
      }
      await context.close();
      results.push('safe back link');
    }

    // Signed in: overview row, account save, failed save rollback.
    {
      const accounts = { 'token-a': { id: 1, name: 'anna', setting: { ...automatic, locale: 'de' } } };
      const context = await browser.newContext({ locale: 'en-US' });
      await prepare(context, { accounts });
      const page = await context.newPage();
      await signIn(page, base, 'token-a', 1);
      await page.goto(`${base}/settings/index.html`);
      await page.waitForFunction(() => document.documentElement.lang === 'de');
      const row = page.locator('#overview-language-row');
      await row.waitFor();
      await page.waitForFunction(() => document.getElementById('overview-language').textContent === 'Deutsch');
      assert.equal(await page.locator('#overview-language').getAttribute('lang'), 'de');
      await row.click();
      await page.waitForURL('**/settings/language.html');
      await settled(page);
      assert.equal(await page.locator('#language-back').getAttribute('href'), '/settings/index.html');
      await waitCurrent(page, 'de');
      await pick(page, 'Français');
      await page.waitForFunction(() => document.documentElement.lang === 'fr');
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('partyhub_locale_cache') || '{}').locale === 'fr');
      assert.equal(accounts['token-a'].setting.locale, 'fr');
      assert.equal((await storageOf(page)).partyhub_locale_guest, undefined, 'account choices never become a guest choice');
      await context.close();
      results.push('overview row + account save');
    }
    {
      const accounts = { 'token-a': { id: 1, name: 'anna', setting: { ...automatic, locale: 'de' } } };
      const context = await browser.newContext({ locale: 'en-US' });
      const writes = await prepare(context, { accounts, failPut: true });
      const page = await context.newPage();
      await signIn(page, base, 'token-a', 1);
      await page.goto(`${base}/settings/language.html`);
      await waitCurrent(page, 'de');
      await pick(page, 'Svenska');
      await page.locator('.settings-toast.visible.error').waitFor();
      await page.waitForFunction(() => document.documentElement.lang === 'de');
      await waitCurrent(page, 'de');
      assert.equal(writes.length, 1);
      assert.equal(JSON.parse((await storageOf(page)).partyhub_locale_cache).locale, 'de');
      await page.screenshot({ path: path.join(evidence, 'language-rollback.png') });
      await context.close();
      results.push('failed save rolls back');
    }

    // Two accounts on one browser (6.4): each sees its own language once its settings are loaded.
    {
      const accounts = {
        'token-a': { id: 1, name: 'anna', setting: { ...automatic, locale: 'de' } },
        'token-b': { id: 2, name: 'ben', setting: { ...automatic, locale: 'fr', timeFormat: 'H12' } },
      };
      const context = await browser.newContext({ locale: 'en-US' });
      await prepare(context, { accounts });
      const page = await context.newPage();
      const visit = async (token, id) => {
        await signIn(page, base, token, id);
        await page.goto(`${base}/settings/language.html`);
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('partyhub_locale_cache') || '{}').userId != null);
        return page;
      };
      await visit('token-a', 1);
      await page.waitForFunction(() => document.documentElement.lang === 'de');
      await page.evaluate(() => sessionStorage.clear()); // logout keeps only the per-account cache
      await visit('token-b', 2);
      await page.waitForFunction(() => document.documentElement.lang === 'fr');
      // Stored format preferences have no controls any more but still apply.
      await page.waitForFunction(() => /PM/i.test(window.partyhubFormat.time(new Date(2027, 2, 5, 20))));
      // Reload as B: the first paint already uses B's cache.
      await page.reload();
      assert.equal(await page.evaluate(() => window.partyhubI18nBoot.locale), 'fr');
      await page.evaluate(() => sessionStorage.clear());
      // A again: A's server value wins over B's cache once loaded.
      await visit('token-a', 1);
      await page.waitForFunction(() => document.documentElement.lang === 'de');
      assert.deepEqual(JSON.parse((await storageOf(page)).partyhub_locale_cache), { userId: 1, locale: 'de', prefs: {} });
      await context.close();
      results.push('two accounts on one browser');
    }
    console.log(`PASS language settings: ${results.join(', ')}. Screenshots: ${evidence}`);
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
