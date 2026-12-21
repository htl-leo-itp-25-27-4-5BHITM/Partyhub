// Run against the disposable local dev realm and database used by input-validation.cjs.
// The gallery fetches previews by script, so it must only fetch tiles near the visible area (party-media-gallery spec).
const testServer = require('./lib/test-server.cjs');
const assert = require('node:assert/strict');

const base = new URL(testServer.base);
const local = host => ['localhost', '127.0.0.1'].includes(host);
assert.ok(local(base.hostname), 'Use a disposable local server');

const PHOTOS = 40;

async function smallPhoto(page, index) {
  const jpeg = await page.evaluate(index => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = `hsl(${index * 9}, 70%, 50%)`;
    ctx.fillRect(0, 0, 64, 64);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  }, index);
  return { name: `tile-${index}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') };
}

async function main() {
  const browser = await testServer.launchBrowser();
  const context = await browser.newContext({ baseURL: base.href, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const api = context.request;
  let partyPath, headers;
  try {
    await context.route('**/*', route => local(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
    await page.goto('/profile/profile.html');
    await page.fill('#username', process.env.PARTYHUB_TEST_USER || 'viki_vej');
    await page.fill('#password', process.env.PARTYHUB_TEST_PASSWORD || 'Demo-viki_vej-2026!');
    await page.click('#kc-login');
    await page.waitForURL('/profile/**');
    await page.waitForFunction(() => window.authService?.getAccessToken());
    headers = { Authorization: 'Bearer ' + await page.evaluate(() => window.authService.getAccessToken()) };

    const time = hours => new Date(Date.now() + hours * 3600000).toISOString().slice(0, 19);
    const party = {
      title: 'Gallery lazy test ' + Date.now(), time_start: time(48), time_end: time(52),
      latitude: 48.3, longitude: 14.3, location_address: 'Local test', visibility: 'PRIVATE', max_people: 20
    };
    const created = await api.post('/api/parties', { headers, data: party });
    assert.equal(created.status(), 201);
    const id = Number(created.headers().location.split('/').at(-1));
    partyPath = '/api/parties/' + id;
    for (let i = 0; i < PHOTOS; i++) {
      const upload = await api.post(partyPath + '/media/upload', { headers, multipart: { file: await smallPhoto(page, i) } });
      assert.equal(upload.status(), 200, 'Photo upload ' + i);
    }

    const previews = [];
    page.on('request', r => {
      const url = new URL(r.url());
      if (url.pathname.startsWith('/api/media/') && url.searchParams.get('variant') === 'preview') previews.push(url.pathname);
    });
    await page.goto('/gallery/gallery.html?id=' + id);
    const tiles = page.locator('.gallery-item');
    await tiles.first().locator('img[src]').waitFor({ state: 'visible' });
    assert.equal(await tiles.count(), PHOTOS);
    // The gallery keeps polling for new photos, so the network never goes idle: give the first tiles time instead.
    await page.waitForTimeout(1500);
    const initial = previews.length;
    assert.ok(initial > 0 && initial < PHOTOS, `Only tiles near the viewport load at first (${initial} of ${PHOTOS})`);

    const last = tiles.last();
    await last.scrollIntoViewIfNeeded();
    await last.locator('img[src]').waitFor({ state: 'visible' });
    assert.ok(previews.length > initial, 'Scrolling loads further previews');
    assert.equal(new Set(previews).size, previews.length, 'Each preview is fetched once');
    console.log({ photos: PHOTOS, initialPreviews: initial, afterScroll: previews.length });
  } finally {
    try {
      if (partyPath) await api.delete(partyPath, { headers });
    } finally {
      await browser.close();
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
