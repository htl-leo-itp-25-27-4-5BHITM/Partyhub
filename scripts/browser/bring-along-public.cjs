// Read-only bring-along list for visitors (OpenSpec change public-bring-along-list-read, tasks 2.1/2.2).
// Mocks every request, so it needs no backend or Keycloak: node scripts/browser/bring-along-public.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const web = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');
const origin = 'http://localhost:8080';
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 19);
// Anonymised list as the server returns it to non-members: totals, no pledges.
const items = [
  { id: 1, name: 'Chips', unit: 'bags', quantity: 5, pledged: 2, remaining: 3, fulfilled: false },
  { id: 2, name: 'Cola', unit: '', quantity: 2, pledged: 2, remaining: 0, fulfilled: true },
];

function authStub(loggedIn) {
  return `window.authService={init:async()=>true,isLoggedIn:()=>${loggedIn},isAdmin:()=>false,
getCurrentUserId:()=>${loggedIn ? 7 : 'null'},getCurrentUser:async()=>(${loggedIn ? "{id:7,username:'guest'}" : 'null'}),
getAccessToken:()=>'stub',needsProfileConfirmation:()=>false,storeUser(){},
apiCall:(u,o={})=>{const{authRequired,...r}=o;return fetch(u,r)},login:async()=>{},logout:async()=>{}};
window.requireAuth=()=>true;`;
}

async function open(browser, { loggedIn, visibility }) {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 }, locale: 'en-GB' });
  const requests = [];
  await page.addInitScript(() => localStorage.setItem('partyhub.language', 'en'));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/auth-service.js') {
      return route.fulfill({ contentType: 'text/javascript', body: authStub(loggedIn) });
    }
    if (url.pathname.startsWith('/api/')) {
      requests.push(url.pathname);
      if (url.pathname === '/api/parties/1/bring-along') {
        if (visibility === 'PUBLIC') return route.fulfill({ json: items });
        return route.fulfill({ status: loggedIn ? 403 : 404, json: {} });
      }
      if (url.pathname === '/api/parties/1') {
        return route.fulfill({ json: { id: 1, title: 'Rooftop', visibility, time_start: tomorrow,
          host_user: { id: 2, username: 'host', displayName: 'Host' }, location: { address: 'Linz', latitude: 48.3, longitude: 14.3 } } });
      }
      if (url.pathname.endsWith('/join/status')) return route.fulfill({ json: { attending: false } });
      if (url.pathname.endsWith('/can-edit')) return route.fulfill({ json: { canEdit: false } });
      if (url.pathname.endsWith('/events')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      return route.fulfill({ json: [] });
    }
    const file = path.join(web, url.pathname);
    return fs.existsSync(file) && fs.statSync(file).isFile() ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${origin}/advancedPartyInfos/advancedPartyInfos.html?id=1`, { waitUntil: 'networkidle' });
  await page.locator('#bring-along-toggle').click();
  await page.waitForTimeout(300);
  return { page, requests };
}

const state = page => page.evaluate(() => {
  const hint = document.getElementById('bring-along-hint');
  return {
    items: [...document.querySelectorAll('#bring-along-list .ba-item')].map(li => li.textContent.replace(/\s+/g, ' ').trim()),
    hint: hint.hidden ? '' : hint.textContent,
    controls: document.querySelectorAll('#bring-along-list button, #bring-along-list input').length,
    addForm: !document.getElementById('bring-along-add').hidden,
  };
});

(async () => {
  const browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {});
  try {
    for (const loggedIn of [false, true]) {
      const { page, requests } = await open(browser, { loggedIn, visibility: 'PUBLIC' });
      const shown = await state(page);
      assert.equal(shown.items.length, 2, 'visitors see every item of a public party');
      assert.match(shown.items[0], /Chips/);
      assert.match(shown.items[0], /2/);
      assert.match(shown.items[0], /5/);
      assert.equal(shown.controls, 0, 'no pledge, withdraw or host controls');
      assert.equal(shown.addForm, false, 'no add form');
      assert.ok(shown.hint.length > 0, 'a hint explains how to pledge');
      assert.ok(!requests.includes('/api/parties/1/bring-along/events'), 'no bring-along stream for non-members');

      const before = requests.filter(p => p === '/api/parties/1/bring-along').length;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForTimeout(300);
      const after = requests.filter(p => p === '/api/parties/1/bring-along').length;
      assert.ok(after > before, 'the list reloads when the tab becomes visible');
      await page.close();
    }

    const { page, requests } = await open(browser, { loggedIn: true, visibility: 'PRIVATE' });
    const hidden = await state(page);
    assert.equal(hidden.items.length, 0, 'private lists stay hidden from non-members');
    assert.ok(hidden.hint.length > 0, 'private parties keep the join hint');
    assert.ok(!requests.includes('/api/parties/1/bring-along/events'));
    await page.close();
    console.log('Passed read-only bring-along list for visitors');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
