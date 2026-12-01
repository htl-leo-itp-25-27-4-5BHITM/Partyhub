// Run against local Keycloak: NODE_PATH=<playwright install> node scripts/browser/login-theme.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const base = process.env.KEYCLOAK_URL || 'http://localhost:8000';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local Keycloak only');
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-login-theme-'));
const auth = `${base}/realms/partyhub/protocol/openid-connect/auth?` + new URLSearchParams({
  client_id: 'frontend', redirect_uri: 'http://localhost:8080/', response_type: 'code', scope: 'openid',
  code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', code_challenge_method: 'S256',
});
const themeDir = path.resolve(__dirname, '../../keycloak/themes/partyhub/login');
const css = fs.readFileSync(`${themeDir}/resources/css/styles.css`, 'utf8');
const script = fs.readFileSync(`${themeDir}/resources/js/theme.js`, 'utf8');
const appScript = fs.readFileSync(path.resolve(__dirname, '../../src/main/resources/META-INF/resources/theme-boot.js'), 'utf8');
const browserOptions = { headless: true };
if (process.env.CHROMIUM_PATH) browserOptions.executablePath = process.env.CHROMIUM_PATH;
(async () => {
  const browser = await chromium.launch(browserOptions);
  let realChecks = 0;
  try {
    // All cookie/OS combinations on real login, registration and inherited reset pages.
    for (const width of [390, 1280]) for (const preference of ['LIGHT', 'DARK', 'SYSTEM', null, 'invalid']) for (const colorScheme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme });
      try {
        if (preference) await context.addCookies([{ name: 'partyhub_theme', value: preference, url: base, sameSite: 'Lax' }]);
        const page = await context.newPage();
        const expected = preference === 'LIGHT' ? 'light' : preference === 'DARK' ? 'dark' : colorScheme;
        async function check(name) {
          await page.waitForFunction(() => !!document.documentElement.dataset.theme);
          assert.equal(await page.locator('html').getAttribute('data-theme'), expected, `${name}: ${width} ${preference} ${colorScheme}`);
          assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), expected === 'light' ? 'rgb(246, 244, 251)' : 'rgb(21, 17, 40)');
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflows`);
          if (['LIGHT', 'DARK'].includes(preference) && colorScheme === 'dark') {
            await page.screenshot({path: `${evidence}/${name}-${width}-${expected}.png`, fullPage:true});
          }
          realChecks++;
        }
        await page.goto(auth);
        await check('login');
        await page.locator('#kc-registration a').click();
        await page.locator('#kc-register-form').waitFor();
        await check('register');
        await page.goto(auth);
        await page.locator('#kc-form-options a').click();
        await page.locator('#kc-reset-password-form').waitFor();
        await check('reset');
        // Invalid protocol requests render Keycloak's inherited error page.
        await page.goto(`${base}/realms/partyhub/protocol/openid-connect/auth?client_id=missing-theme-test-client`);
        await check('error');
        // OS changes affect only SYSTEM/fallback, without reloading.
        await page.emulateMedia({colorScheme:colorScheme === 'dark' ? 'light' : 'dark'});
        const next = ['LIGHT', 'DARK'].includes(preference) ? expected : colorScheme === 'dark' ? 'light' : 'dark';
        await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, next);
      } finally { await context.close(); }
    }
    // Real failed login POST retains preference; no realm/user data are changed.
    const context = await browser.newContext({colorScheme:'dark'});
    try {
      await context.addCookies([{ name:'partyhub_theme', value:'LIGHT', url:base }]);
      const page = await context.newPage();
      await page.goto(auth);
      await page.locator('#username').fill('theme-regression-nonexistent');
      await page.locator('#password').fill('invalid-password');
      await page.locator('#kc-login').click();
      await page.locator('.alert-error').waitFor();
      assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
      const errorColor = await page.locator('.alert-error').evaluate(el=>getComputedStyle(el).color);
      assert.equal(errorColor,'rgb(26, 16, 64)');
    } finally { await context.close(); }

    // Actual app script served on another port: cache → shared browser cookie → Keycloak.
    const shared = await browser.newContext({colorScheme:'dark'});
    try {
      const page = await shared.newPage();
      await page.route('http://localhost:8080/theme-test', route => route.fulfill({ contentType:'text/html; charset=utf-8', body:`<html><head><script>localStorage.setItem('partyhub_theme',JSON.stringify({theme:'LIGHT',userId:1}));</script><script>${appScript}</script></head><body>Theme bridge fixture</body></html>` }));
      await page.goto('http://localhost:8080/theme-test');
      const cookie = (await shared.cookies(base)).find(c=>c.name === 'partyhub_theme');
      assert.equal(cookie.value,'LIGHT'); assert.equal(cookie.path,'/'); assert.equal(cookie.sameSite,'Lax');
      await page.goto(auth);
      assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
    } finally { await shared.close(); }

    // No-JS CSS fallback on a real login page, independent of cookie hints.
    for (const colorScheme of ['light','dark']) {
      const context = await browser.newContext({javaScriptEnabled:false,colorScheme});
      try {
        const page = await context.newPage(); await page.goto(auth);
        assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),colorScheme === 'light'?'rgb(246, 244, 251)':'rgb(21, 17, 40)');
      } finally { await context.close(); }
    }
    // Remaining account-action screens: representative markup, same production CSS/script.
    // This verifies styling, not reachability of those Keycloak account flows.
    for (const width of [390,1280]) for (const colorScheme of ['light','dark']) {
      const context = await browser.newContext({viewport:{width,height:900},colorScheme});
      try {
        const page = await context.newPage();
        await page.route('http://localhost:8000/theme-fixture', route => route.fulfill({contentType:'text/html; charset=utf-8',body:`<html><head><style>${css}</style><script>${script}</script></head><body><div><h1 id="kc-page-title">Account actions</h1><div id="kc-username"><span id="kc-attempted-username">PartyHub user</span><a id="reset-login">Restart</a></div><div id="kc-form"><label class="ph-label">New password</label><input type="password"><ul class="ph-password-rules"><li class="ph-rule-ok">Valid password</li></ul></div><div id="kc-info-wrapper">Verify your email. <a href="#">Continue</a></div><div class="alert-success">Success</div><div class="alert-info">Information</div><div class="alert-warning">Page expired</div><div class="registration-error">Registration error</div></div></body></html>`}));
        await page.goto('http://localhost:8000/theme-fixture');
        if (colorScheme === 'light') {
          for (const selector of ['.ph-rule-ok','.alert-success','.alert-info','.alert-warning','.registration-error','#kc-info-wrapper']) {
            assert.equal(await page.locator(selector).evaluate(el=>getComputedStyle(el).color),'rgb(26, 16, 64)',selector);
          }
        }
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
        await page.screenshot({path:`${evidence}/account-actions-${width}-${colorScheme}.png`,fullPage:true});
      } finally { await context.close(); }
    }
    console.log(`PASS: ${realChecks} real Keycloak page checks; failed login, live OS changes, cross-port app cookie, no-JS fallback, and four account-action styling fixtures. Screenshots: ${evidence}`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
