// Exercise the integration assets directly, independent of any running dev server.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {});
  try {
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 900 } });
    const origin = 'http://localhost:8080';
    let requests = 0;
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
        requests++;
        await pending;
        return route.fulfill({ json: { x: .3, y: .4, zoom: 1.3, rotation: 90 } });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: [] });
      return route.fulfill({ path: path.resolve(__dirname, '../../src/main/resources/META-INF/resources' + url.pathname) });
    });
    await page.goto(origin + '/addParty/addParty.html');
    const file = path.resolve(__dirname, '../../deployment/gallery/spring-party-photo.jpg');
    await page.locator('#partyCover').setInputFiles(file);
    const frame = page.locator('#coverFrame');
    const state = () => page.locator('#partyCoverPreview').evaluate(img =>
      img.style.transform || img.style.objectPosition + ':' + img.style.scale);
    await frame.waitFor();
    assert.equal(await page.locator('#manualCrop').count(), 0);
    const original = await state();
    async function drag() {
      const box = await frame.boundingBox();
      await page.mouse.move(box.x + 95, box.y + 70);
      await page.mouse.down();
      await page.mouse.move(box.x + 137, box.y + 88, { steps: 6 });
      await page.mouse.up();
    }
    await drag();
    const moved = await state();
    assert.notEqual(moved, original);
    assert.ok(Number(await page.locator('#coverZoom').inputValue()) > 1);
    assert.equal(requests, 0);
    await page.locator('#undoCrop').click();
    assert.equal(await state(), original);
    await page.locator('#redoCrop').click();
    assert.equal(await state(), moved);

    await page.locator('#autoCrop').click();
    await frame.tap({ position: { x: 65, y: 80 } });
    const tapped = await state();
    release();
    await page.waitForSelector('#autoCrop:enabled');
    assert.equal(await state(), tapped);
    await page.locator('#autoCrop').click();
    const suggested = await state();
    assert.match(suggested, /^matrix/);
    await drag();
    assert.notEqual(await state(), suggested);
    await page.locator('#undoCrop').click();
    assert.equal(await state(), suggested);
    await page.locator('#originalCrop').click();
    assert.equal(await state(), original);

    // One two-finger gesture must be reversible in one step.
    const session = await page.context().newCDPSession(page);
    const box = await frame.boundingBox();
    const touch = (type, distances) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints: distances.map((dx, id) => ({
        id, x: box.x + box.width / 2 + dx, y: box.y + box.height / 2
      }))
    });
    await touch('touchStart', [-30, 30]);
    await touch('touchMove', [-60, 60]);
    await touch('touchEnd', []);
    assert.ok(Number(await page.locator('#coverZoom').inputValue()) > 1.8);
    await page.locator('#undoCrop').click();
    assert.equal(await state(), original);
    assert.equal(requests, 1);
    await page.locator('#partyCover').setInputFiles([]);
    assert.ok(await page.locator('#coverEditor').isHidden());
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
