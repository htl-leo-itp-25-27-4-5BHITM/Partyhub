// Flicker-free language boot on real app pages (internationalization spec, task 2.4).
// Serves the static app itself, so no Quarkus or Keycloak is needed: node scripts/browser/i18n-boot.cjs
//
// The registry in the served boot bundle is patched so that `ar` counts as complete with a
// test catalog, and the Arabic catalog response is held back to observe the page before it arrives.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const web = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-i18n-boot-'));
const PAGES = ['/index.html', '/register_login/login/login.html', '/register_login/register/register.html', '/listPartys/listPartys.html', '/homepage/homepage.html'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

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
  registry.languages.find(l => l.code === 'ar').status = 'complete';
  registry.catalogs.ar = { version: 'test', namespaces: ['common'] };
  return bundle.slice(0, start) + JSON.stringify(registry) + bundle.slice(end);
}

(async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const bundle = patchedBundle();
  let checks = 0;
  try {
    for (const pagePath of PAGES) {
      for (const hold of ['released', 'never']) {
        const context = await browser.newContext({ locale: 'ar-EG', viewport: { width: 390, height: 844 } });
        const page = await context.newPage();
        // The app API is not running: answer API calls with 404 instead of hanging.
        await page.route('**/api/**', route => route.fulfill({ status: 404, body: '{}' }));
        await page.route('**/i18n/boot.generated.js*', route => route.fulfill({ contentType: 'text/javascript', body: bundle }));
        let release;
        const released = new Promise(resolve => { release = resolve; });
        await page.route('**/i18n/locales/ar/common.json*', async route => {
          if (hold === 'never') return; // simulate a catalog that never arrives
          await released;
          await route.fulfill({ contentType: 'application/json', body: '{}' });
        });

        await page.goto(base + pagePath, { waitUntil: 'domcontentloaded' });
        const first = await page.evaluate(() => ({
          lang: document.documentElement.lang,
          dir: document.documentElement.dir,
          pending: document.documentElement.classList.contains('i18n-pending'),
          visibility: getComputedStyle(document.body).visibility,
        }));
        assert.deepEqual(first, { lang: 'ar', dir: 'rtl', pending: true, visibility: 'hidden' }, `${pagePath} before catalogs`);
        await page.screenshot({ path: `${evidence}/${pagePath.replaceAll('/', '_')}-${hold}-first.png` });

        if (hold === 'released') {
          release();
          await page.waitForFunction(() => !document.documentElement.classList.contains('i18n-pending'), null, { timeout: 2000 });
        } else {
          // Safety reveal after 2.5 s.
          await page.waitForTimeout(1500);
          assert.equal(await page.evaluate(() => getComputedStyle(document.body).visibility), 'hidden', `${pagePath} revealed too early`);
          await page.waitForFunction(() => !document.documentElement.classList.contains('i18n-pending'), null, { timeout: 3000 });
        }
        const after = await page.evaluate(() => ({
          dir: document.documentElement.dir,
          visibility: getComputedStyle(document.body).visibility,
          runtime: typeof window.partyhubI18n?.t,
        }));
        assert.deepEqual(after, { dir: 'rtl', visibility: 'visible', runtime: 'function' }, `${pagePath} after reveal (${hold})`);
        checks++;
        await context.close();
      }
    }
    // A browser without a complete language match stays English and loads only English.
    const context = await browser.newContext({ locale: 'ko-KR' });
    const page = await context.newPage();
    const catalogRequests = [];
    page.on('request', r => { if (r.url().includes('/i18n/locales/')) catalogRequests.push(r.url()); });
    await page.route('**/api/**', route => route.fulfill({ status: 404, body: '{}' }));
    await page.goto(`${base}/index.html`, { waitUntil: 'load' });
    assert.deepEqual(await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir]), ['en', 'ltr']);
    assert.ok(catalogRequests.every(url => url.includes('/locales/en/')), catalogRequests.join());
    checks++;
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
  console.log(`i18n boot: ${checks} checks passed. Screenshots: ${evidence}`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
