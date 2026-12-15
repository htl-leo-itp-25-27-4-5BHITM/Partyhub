// Screenshots of the Keycloak login/register pages and three app pages in one language (local docker-compose Keycloak on :8000, quarkus:dev on :8080).
// Usage: node continuations/tools/lang-shots.cjs <lang> <registerButtonText> <outDir>
const path = require('node:path');
const { chromium } = require(require.resolve('playwright', { paths: [path.resolve(__dirname, '../../scripts/browser')] }));
const [lang, registerText, out] = process.argv.slice(2);
const kc = 'http://localhost:8000/realms/partyhub/protocol/openid-connect/auth?' + new URLSearchParams({
  client_id: 'frontend', redirect_uri: 'http://localhost:8080/', response_type: 'code', scope: 'openid',
  code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', code_challenge_method: 'S256', ui_locales: lang });
(async () => {
  const b = await chromium.launch();
  for (const w of [390, 1280]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(l => { try { localStorage.setItem('partyhub_locale_guest', JSON.stringify({ locale: l, prefs: {} })); } catch {} }, lang);
    const p = await ctx.newPage();
    await p.goto(kc); await p.screenshot({ path: `${out}/kc-login-${w}.png`, fullPage: true });
    console.log('login', w, await p.locator('html').getAttribute('lang'), '|', (await p.locator('body').innerText()).replace(/\s+/g,' ').slice(0, 300));
    await p.click('text=' + registerText).catch(()=>{}); await p.waitForLoadState();
    await p.screenshot({ path: `${out}/kc-register-${w}.png`, fullPage: true });
    console.log('register', w, '|', (await p.locator('body').innerText()).replace(/\s+/g,' ').slice(0, 400));
    for (const page of ['/index.html', '/settings/language.html', '/listPartys/listPartys.html']) {
      await p.goto('http://localhost:8080' + page); await p.waitForTimeout(1500);
      const name = page.replace(/\W+/g, '_');
      await p.screenshot({ path: `${out}/app${name}-${w}.png`, fullPage: true });
      console.log(page, w, await p.locator('html').getAttribute('lang'), '|', (await p.locator('body').innerText()).replace(/\s+/g,' ').slice(0, 200));
    }
    await ctx.close();
  }
  await b.close();
})();
