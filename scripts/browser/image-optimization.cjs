// Run against the disposable local dev realm and database used by input-validation.cjs.
const testServer = require('./lib/test-server.cjs');
const assert = require('node:assert/strict');

const base = new URL(testServer.base);
const local = host => ['localhost', '127.0.0.1'].includes(host);
assert.ok(local(base.hostname), 'Use a disposable local server');

// Deterministic landscape JPEG with EXIF orientation 6 and a private JPEG comment.
// Once rotated, the red half must be above the blue half, even with no EXIF left.
async function cameraPhoto(page) {
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 3000;
    canvas.height = 1800;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'red';
    ctx.fillRect(0, 0, 1500, 1800);
    ctx.fillStyle = 'blue';
    ctx.fillRect(1500, 0, 1500, 1800);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 40000; i++) {
      ctx.fillRect(i * 173 % 3000, (i * 97 + Math.floor(i / 3000) * 13) % 1800, 3, 3);
    }
    return canvas.toDataURL('image/jpeg', 0.96).split(',')[1];
  });
  const image = Buffer.from(jpeg, 'base64');
  const exif = Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010006000000000000', 'hex');
  const comment = Buffer.from('private-camera-note');
  const buffer = Buffer.concat([image.subarray(0, 2), exif, Buffer.from([255, 254, 0, comment.length + 2]), comment, image.subarray(2)]);
  return { name: 'camera.jpg', mimeType: 'image/jpeg', buffer };
}

async function checkImage(locator, response, originalSize, api) {
  await locator.waitFor({ state: 'visible' });
  const dimensions = await locator.evaluate(async img => {
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 2;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 1, 2);
    const pixels = ctx.getImageData(0, 0, 1, 2).data;
    return { width: img.naturalWidth, height: img.naturalHeight, rotated: pixels[0] > pixels[2] && pixels[6] > pixels[4] };
  });
  assert.ok(dimensions.rotated && dimensions.height > dimensions.width, 'EXIF orientation preserved');
  assert.equal(response.status(), 200);
  let bytes = await response.body();
  // Behind the port proxy of lib/test-server.cjs, Playwright returns an empty body for routed responses: fetch
  // the same request again (same headers) when the server announced content.
  if (!bytes.length && Number(response.headers()['content-length']) > 0) bytes = await (await api.fetch(response.request())).body();
  assert.ok(bytes.length < originalSize, 'High-resolution fixture was compressed');
  assert.ok(!bytes.includes('Exif\0\0') && !bytes.includes('private-camera-note'), 'Metadata stripped');
  return { height: dimensions.height, bytes: bytes.length };
}

async function main() {
  const browser = await testServer.launchBrowser();
  const context = await browser.newContext({ baseURL: base.href });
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

    const photo = await cameraPhoto(page);
    const time = hours => new Date(Date.now() + hours * 3600000).toISOString().slice(0, 19);
    const party = {
      title: 'Image test ' + Date.now(), time_start: time(48), time_end: time(52),
      latitude: 48.3, longitude: 14.3, location_address: 'Local test', visibility: 'PRIVATE', max_people: 20
    };
    const created = await api.post('/api/parties', { headers, multipart: {
      party: { name: 'party.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(party)) },
      cover: photo
    } });
    assert.equal(created.status(), 201);
    const id = Number(created.headers().location.split('/').at(-1));
    partyPath = '/api/parties/' + id;

    const covers = [];
    const images = [];
    page.on('response', r => {
      const path = new URL(r.url()).pathname;
      if (path.startsWith(partyPath + '/cover')) covers.push(r);
      if (path.startsWith('/api/media/') && r.request().method() === 'GET') images.push(r);
    });
    await page.goto('/listPartys/listPartys.html');
    const card = page.locator('[data-party-id="' + id + '"] .party-list-cover img');
    await card.waitFor({ state: 'visible' });
    const preview = await checkImage(card, covers.at(-1), photo.buffer.length, api);
    await page.goto('/advancedPartyInfos/advancedPartyInfos.html?id=' + id);
    const detail = page.locator('#party-cover');
    await detail.waitFor({ state: 'visible' });
    const cover = await checkImage(detail, covers.at(-1), photo.buffer.length, api);
    assert.ok(preview.height < cover.height && preview.bytes < cover.bytes,
      `Cover card uses preview (card ${JSON.stringify(preview)}, detail ${JSON.stringify(cover)})`);

    await page.goto('/gallery/gallery.html?id=' + id);
    await page.locator('#addPhotosBtn').waitFor({ state: 'visible' });
    const upload = page.waitForResponse(r => r.url().endsWith('/media/upload'));
    await page.setInputFiles('#photoInput', photo);
    const result = await upload;
    assert.equal(result.status(), 200);
    const mediaId = (await result.json())[0].id;
    const thumbnail = page.locator('.gallery-open-btn img[src]');
    await thumbnail.waitFor({ state: 'visible' });
    assert.equal(images.length, 1, 'Only the preview should be requested before opening the photo');
    const grid = await checkImage(thumbnail, images[0], photo.buffer.length, api);
    await page.click('.gallery-open-btn');
    const modal = page.locator('.modal-image[src]');
    await modal.waitFor({ state: 'visible' });
    const full = await checkImage(modal, images.at(-1), photo.buffer.length, api);
    assert.ok(grid.height < full.height && grid.bytes < full.bytes, 'Viewer loads the larger image');
    for (const response of [...covers, ...images]) {
      assert.equal((await api.get(response.url())).status(), 404, 'Private images hidden without bearer token');
    }
    assert.ok((await api.delete('/api/media/' + mediaId, { headers })).ok());
    for (const response of images) {
      assert.equal((await api.get(response.url(), { headers })).status(), 404, 'Deleted image unavailable');
    }
    console.log({ sourceBytes: photo.buffer.length, preview, cover, grid, full });
  } finally {
    try {
      if (partyPath) await api.delete(partyPath, { headers });
    } finally {
      await browser.close();
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
