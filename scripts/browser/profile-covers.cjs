// Run with CHROME_CHANNEL=chrome node scripts/browser/profile-covers.cjs.
// Use the real profile resources with isolated party and favorite responses.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');
const photo = path.resolve(__dirname, '../../deployment/gallery/spring-party-photo.jpg');
const parties = [1, 2, 3].map(id => ({
  id, hostUserId: 1, title: 'Party ' + id, hasCoverPhoto: id !== 3, past: false
}));

(async () => {
  const browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 850 } });
    page.setDefaultTimeout(5000);
    const errors = [], covers = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://partyhub.test') return route.abort();
      const p = url.pathname;
      if (p === '/auth-service.js') return route.fulfill({
        contentType: 'text/javascript',
        body: `window.authService = { apiCall: window.fetch.bind(window), getCurrentUserId: () => 1 };
          window.requireAuth = () => { document.body.dataset.authReady = 'true'; return true; };`
      });
      if (['/route-guard.js', '/nav.js', '/backend-functions.js'].includes(p))
        return route.fulfill({ contentType: 'text/javascript', body: '' });
      if (p === '/api/users/1') return route.fulfill({ json: { id: 1, displayName: 'Test' } });
      if (p === '/api/favorites' || p === '/api/users/1/parties') return route.fulfill({ json: parties });
      if (p.endsWith('/cover')) {
        covers.push(p);
        return route.fulfill({ path: photo, headers: {
          'X-Focus-X': '0.25', 'X-Focus-Y': '0.65', 'X-Focus-Zoom': '2',
          'X-Focus-Rotation': p.includes('/2/') ? '90' : '0'
        } });
      }
      if (p.startsWith('/api/')) return route.fulfill({ json: [] });
      if (/\.(css|js|html)$/.test(p)) return route.fulfill({ path: path.join(root, p) });
      return route.abort();
    });
    await page.goto('https://partyhub.test/profile/profile.html?id=1');
    async function checkCards(container) {
      const image = id => page.locator('#' + container + ' [data-id="' + id + '"] .party-preview img');
      await image(1).waitFor();
      await image(2).waitFor();
      assert.equal(await image(1).evaluate(img => img.style.scale), '2');
      assert.notEqual(await image(1).evaluate(img => img.style.objectPosition), '50% 50%');
      assert.match(await image(2).evaluate(img => img.style.transform), /^matrix/);
      assert.equal(await image(3).count(), 1);
      assert.ok(await image(3).isHidden());
      assert.deepEqual(errors, []);
    }
    await checkCards('partiesContainer');
    await page.locator('#tabFavorites').click();
    await checkCards('favoritesContainer');
    await page.setViewportSize({ width: 1366, height: 900 });
    await checkCards('favoritesContainer');
    assert.ok(!covers.includes('/api/parties/3/cover'));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
