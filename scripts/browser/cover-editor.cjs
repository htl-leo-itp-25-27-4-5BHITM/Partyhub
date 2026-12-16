// Run against the local dev server with node scripts/browser/cover-editor.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    const origin = 'http://localhost:8080';
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/auth-service.js') return route.fulfill({
        contentType: 'text/javascript',
        body: 'window.authService={apiCall:window.fetch.bind(window)};window.requireAuth=()=>{document.body.dataset.authReady="true";return true};'
      });
      if (['/route-guard.js', '/nav.js'].includes(url.pathname)) return route.fulfill({ body: '' });
      if (url.pathname === '/api/parties/cover-focus') {
        await pending;
        return route.fulfill({ json: { x: .3, y: .4, zoom: 1.3, rotation: 90 } });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: [] });
      return route.continue();
    });
    await page.goto(origin + '/addParty/addParty.html');
    const file = path.resolve(__dirname, '../../deployment/gallery/spring-party-photo.jpg');
    await page.locator('#partyCover').setInputFiles(file);
    await page.locator('#originalCrop').click();
    release();
    await page.waitForSelector('#autoCrop:enabled');
    const active = () => page.locator('.crop-modes [aria-pressed=true]').getAttribute('id');
    const state = () => page.locator('#partyCoverPreview').evaluate(img => img.style.transform || img.style.objectPosition + ':' + img.style.scale);
    assert.equal(await active(), 'originalCrop');
    await page.locator('#coverFrame').click({ position: { x: 65, y: 80 } });
    assert.equal(await active(), 'manualCrop');
    const tapped = await state();
    await page.locator('#turnRight').click();
    const rotated = await state();
    assert.notEqual(rotated, tapped);
    await page.locator('#undoCrop').click();
    assert.equal(await state(), tapped);
    await page.locator('#redoCrop').click();
    assert.equal(await state(), rotated);
    await page.locator('#autoCrop').click();
    assert.equal(await active(), 'autoCrop');
    await page.locator('#originalCrop').click();
    await page.locator('#manualCrop').click();
    assert.equal(await state(), rotated);
    await page.locator('#partyCover').setInputFiles([]);
    assert.ok(await page.locator('#coverEditor').isHidden());
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
