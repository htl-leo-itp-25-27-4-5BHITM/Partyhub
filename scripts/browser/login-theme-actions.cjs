// Run only against a disposable local Keycloak realm prepared with the named audit users.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const base = process.env.KEYCLOAK_URL || 'http://localhost:8002';
if (process.env.PARTYHUB_THEME_AUDIT_DISPOSABLE !== '1' || !['localhost','127.0.0.1'].includes(new URL(base).hostname)) {
  throw Error('Use an isolated local realm and set PARTYHUB_THEME_AUDIT_DISPOSABLE=1');
}
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-login-actions-'));
const auth = `${base}/realms/partyhub/protocol/openid-connect/auth?` + new URLSearchParams({
  client_id:'frontend',redirect_uri:'http://localhost:8080/',response_type:'code',scope:'openid',
  code_challenge:'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',code_challenge_method:'S256',
});
(async()=>{
  const options={headless:true};if(process.env.CHROMIUM_PATH) options.executablePath=process.env.CHROMIUM_PATH;
  const browser=await chromium.launch(options);let count=0;
  try {
    for (const kind of ['profile','email','logout']) for (const width of [390,1280]) for(const preference of ['LIGHT','DARK','SYSTEM',null]) for(const colorScheme of ['light','dark']) {
      const context=await browser.newContext({viewport:{width,height:900},colorScheme});
      try {
        if(preference) await context.addCookies([{name:'partyhub_theme',value:preference,url:base}]);
        const page=await context.newPage();
        if(kind==='logout') {
          await page.route('http://localhost:8080/**', route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Audit callback</title>Authenticated callback'}));
        }
        await page.goto(auth);
        // Latest main's Google button remains styled through the consolidated tokens.
        const provider=page.locator('.ph-social-login a');
        await provider.waitFor();await provider.hover();
        const initial=preference==='LIGHT'?'light':preference==='DARK'?'dark':colorScheme;
        assert.equal(await provider.evaluate(el=>getComputedStyle(el).backgroundColor),initial==='light'?'rgb(236, 232, 246)':'rgb(42, 35, 68)');
        await page.locator('#username').fill(`theme-${kind}-audit`);
        await page.locator('#password').fill('ThemeAudit-2026-Verify!');
        await page.locator('#kc-login').click();
        if(kind==='logout') {
          await page.waitForURL('http://localhost:8080/**');
          await page.goto(`${base}/realms/partyhub/protocol/openid-connect/logout?client_id=frontend&post_logout_redirect_uri=http%3A%2F%2Flocalhost%3A8080%2F`);
          await page.getByRole('button',{name:/log out|logout/i}).waitFor();
        } else {
          await page.waitForURL(/execution=UPDATE_(PROFILE|EMAIL)/);
          const text=await page.locator('body').innerText();
          assert.match(text,kind==='profile'?/update.*account|update.*profile|account.*information/i:/update.*email|email.*address/i);
        }
        const expected=preference==='LIGHT'?'light':preference==='DARK'?'dark':colorScheme;
        assert.equal(await page.locator('html').getAttribute('data-theme'),expected,`${kind} ${width} ${preference} ${colorScheme}`);
        assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),expected==='light'?'rgb(246, 244, 251)':'rgb(21, 17, 40)');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${kind} overflow`);
        if(preference==='SYSTEM') {
          const next=colorScheme==='light'?'dark':'light';await page.emulateMedia({colorScheme:next});
          await page.waitForFunction(theme=>document.documentElement.dataset.theme===theme,next);
        }
        if(preference==='LIGHT'&&colorScheme==='dark'||preference==='DARK'&&colorScheme==='light') {
          await page.screenshot({path:`${evidence}/${kind}-${width}-${expected}.png`,fullPage:true});
        }
        count++;
      } finally {await context.close();}
    }
    console.log(`PASS: ${count} real profile-update, email-update and logout-confirm checks, plus Google button hover in both appearances. Screenshots: ${evidence}`);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
