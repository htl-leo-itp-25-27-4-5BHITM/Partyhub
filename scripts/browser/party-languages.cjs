// Exercise the real discovery pages and Leaflet without external services or a running server.
// PartyLanguageTest checks the API separately, including visibility and pagination.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { launchBrowser, plainText } = require('./lib/test-server.cjs');
const web = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');
const base = 'http://localhost:8080';
const parties = [
  { title: 'Tanzabend', contentLanguage: 'de', description: 'Salsa' },
  { title: 'Movie night', contentLanguage: 'en', description: 'Film' },
  { title: 'Disco', contentLanguage: 'und', description: 'Salsa' },
].map((party, index) => ({
  ...party, id: index + 1, time_start: new Date(Date.now() + 86400000).toISOString(),
  latitude: 48.3 + index * 0.06, longitude: 14.3, visibility: 'PUBLIC', host_user: { id: 8 }
}));

async function localRoute(route) {
  const url = new URL(route.request().url());
  if (url.host === 'unpkg.com' && /\/leaflet\.(js|css)$/.test(url.pathname)) {
    return route.fulfill({ path: require.resolve('leaflet/dist/' + path.basename(url.pathname)),
      headers: { 'Access-Control-Allow-Origin': '*' } });
  }
  if (url.origin !== base) return route.abort();
  if (url.pathname === '/auth-service.js') return route.fulfill({ contentType: 'text/javascript', body: `
    window.authService = { init: async () => true, isLoggedIn: () => false, isAdmin: () => false,
      getCurrentUserId: () => null, getCurrentUser: async () => null, apiCall: fetch };
  ` });
  if (url.pathname === '/onboarding.js') return route.fulfill({ contentType: 'text/javascript', body: '' });
  if (url.pathname === '/api/parties') {
    const languages = url.searchParams.getAll('language');
    return route.fulfill({ json: parties.filter(p => !languages.length || languages.includes(p.contentLanguage)) });
  }
  const file = path.join(web, url.pathname);
  if (!file.startsWith(web + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
  return route.fulfill({ path: file });
}

(async () => {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ locale: 'en-US', viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(7500);
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.error(e); });
    await page.route('**/*', localRoute);
    const picker = page.locator('#partyLanguages button').first();
    const reset = page.locator('#partyLanguages button').last();
    async function choose(codes) {
      await picker.click();
      for (const code of codes) await page.locator('.language-picker input[value="' + code + '"]').check();
      await page.locator('.language-picker button').last().click();
    }
    async function expectResults(names, map = false) {
      const selector = map ? '.event-pin' : '.party-name-list';
      await page.waitForFunction(([selector, n]) => document.querySelectorAll(selector).length === n, [selector, names.length]);
      const results = await page.locator(selector).evaluateAll(els => els.map(el => el.title));
      for (const name of names) assert.ok(results.some(result => plainText(result).includes(name)), results);
    }

    await page.goto(base + '/listPartys/listPartys.html');
    await expectResults(['Tanzabend', 'Movie night', 'Disco']);
    assert.equal(await picker.innerText(), 'All languages');
    assert.equal(await picker.evaluate(el => !!el.closest('.filter-search')), true);
    await choose(['de', 'und']);
    assert.equal(await picker.locator('.language-count').innerText(), '2');
    await expectResults(['Tanzabend', 'Disco']);
    await page.evaluate(() => window.partyhubI18n.setLanguage('de'));
    assert.equal(await picker.getAttribute("title"), "Nach Sprache filtern");
    await expectResults(['Tanzabend', 'Disco']);
    await page.fill('#partySearch', 'Film');
    await page.locator('#partiesContainer .loading').waitFor();
    assert.ok(await reset.isVisible());

    await page.goto(base + '/index.html');
    await expectResults(['Tanzabend', 'Disco'], true);
    assert.equal(await picker.evaluate(el => !!el.closest('.home-search__field')), true);
    await page.fill('#homePartySearch', 'Film');
    await expectResults([], true);
    await reset.click();
    await expectResults(['Movie night'], true);
    await page.fill('#homePartySearch', '');
    await expectResults(['Tanzabend', 'Movie night', 'Disco'], true);
    await page.goto(base + '/listPartys/listPartys.html');
    await expectResults(['Tanzabend', 'Movie night', 'Disco']);
    assert.equal(await reset.isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('Party language selection, UI language change, list, map, search and reset passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
