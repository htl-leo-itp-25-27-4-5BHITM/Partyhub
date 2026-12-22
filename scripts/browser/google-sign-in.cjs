// Run only against a disposable PartyHub dev realm and database. See docs/google-sign-in.md.
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {generateKeyPairSync, randomUUID, sign} = require('node:crypto');
const {chromium} = require('playwright');

const base = process.env.PARTYHUB_TEST_URL || 'http://localhost:8080';
const keycloak = process.env.PARTYHUB_TEST_KEYCLOAK_URL || 'http://localhost:8000';
for (const url of [base, keycloak]) {
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname), 'Use a disposable local test server');
}
const port = Number(process.env.PARTYHUB_TEST_OIDC_PORT || 18001);
const stubBrowser = `http://localhost:${port}`;
const stubContainer = `http://${process.env.PARTYHUB_TEST_OIDC_HOST || 'host.docker.internal'}:${port}`;
const realm = keycloak + '/realms/partyhub';
const admin = keycloak + '/admin/realms/partyhub';
const callback = realm + '/broker/google/endpoint';
const registrationCallback = realm + '/broker/google-register/endpoint';
const issuer = 'https://accounts.google.com';
const fixture = randomUUID().slice(0, 8);
const username = 'google_broker_' + fixture;
const password = 'Fixture-PartyHub-Broker-123!';
const email = 'broker-' + fixture + '@gmail.com';
const newEmail = 'register-' + fixture + '@gmail.com';
const personalEmail = 'personal-' + fixture + '@example.test';
const newPersonalEmail = 'register-' + fixture + '@example.test';
const mailpit = process.env.PARTYHUB_TEST_MAILPIT_URL || 'http://localhost:8025';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(mailpit).hostname));
const matchingSubject = 'matching-' + fixture;
const clientId = 'partyhub-stub';
const clientSecret = randomUUID();
const {privateKey, publicKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const jwk = {...publicKey.export({format: 'jwk'}), kid: 'stub-key', use: 'sig', alg: 'RS256'};
let identity = {sub: 'unknown-' + fixture, email: newEmail, email_verified: true};
const codes = new Map();

function json(res, data) {
  res.writeHead(200, {'content-type': 'application/json'});
  res.end(JSON.stringify(data));
}

function idToken(params, claims) {
  const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const payload = {
    ...claims, iss: issuer, aud: clientId, iat, exp: iat + 120,
    given_name: 'Stub', family_name: 'User', nonce: params.get('nonce'),
  };
  const unsigned = `${encode({alg: 'RS256', kid: jwk.kid})}.${encode(payload)}`;
  return `${unsigned}.${sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url')}`;
}

const stub = createServer(async (req, res) => {
  const url = new URL(req.url, stubBrowser);
  if (url.pathname === '/authorize' &&
      [callback, registrationCallback].includes(url.searchParams.get('redirect_uri')) &&
      url.searchParams.get('client_id') === clientId) {
    const code = randomUUID();
    codes.set(code, {params: url.searchParams, claims: {...identity}});
    const redirect = new URL(url.searchParams.get('redirect_uri'));
    redirect.searchParams.set('state', url.searchParams.get('state'));
    redirect.searchParams.set('code', code);
    res.writeHead(302, {location: redirect.toString()}).end();
  } else if (url.pathname === '/token' && req.method === 'POST') {
    let body = '';
    for await (const part of req) body += part;
    const form = new URLSearchParams(body);
    const code = form.get('code');
    const entry = codes.get(code);
    codes.delete(code);
    if (!entry || form.get('client_secret') !== clientSecret || form.get('redirect_uri') !== entry.params.get('redirect_uri')) {
      res.writeHead(400).end();
      return;
    }
    json(res, {access_token: randomUUID(), token_type: 'Bearer', id_token: idToken(entry.params, entry.claims)});
  } else if (url.pathname === '/jwks') {
    json(res, {keys: [jwk]});
  } else {
    res.writeHead(404).end();
  }
});

async function run() {
  const login = await fetch(keycloak + '/realms/master/protocol/openid-connect/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: 'admin-cli', grant_type: 'password',
      username: 'admin', password: process.env.KEYCLOAK_ADMIN_PASSWORD || 'admin',
    }),
  });
  assert.equal(login.status, 200, 'Local Keycloak admin login');
  const {access_token: adminToken} = await login.json();
  async function request(path, method = 'GET', data, status = 200) {
    const response = await fetch(admin + path, {
      method,
      headers: {authorization: 'Bearer ' + adminToken, 'content-type': 'application/json'},
      body: JSON.stringify(data),
    });
    assert.equal(response.status, status, method + ' ' + path);
    return response;
  }

  const browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {}),
  });
  const providerPath = '/identity-provider/instances';
  const provider = {
    alias: 'google', displayName: 'Google', enabled: true, trustEmail: false, storeToken: false,
    firstBrokerLoginFlowAlias: 'partyhub-google-sign-in', postBrokerLoginFlowAlias: 'partyhub-google-otp',
  };
  let providerCreated = false;
  let registrationCreated = false;
  let registeredUserId;
  const personalUserIds = [];
  let userId;

  async function withLogin(check) {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      await page.goto(base + '/profile/profile.html');
      await page.locator('#kc-login').waitFor();
      await check(page);
    } finally {
      await context.close();
    }
  }

  async function checkGoogleButton(page, label) {
    const button = page.getByRole('link', {name: label, exact: true});
    await button.waitFor();
    const icon = button.locator('img');
    await page.waitForFunction(image => image.complete && image.naturalWidth > 0, await icon.elementHandle());
    for (const width of [1280, 390]) {
      await page.setViewportSize({width, height: 860});
      const box = await button.boundingBox();
      assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
      const background = await button.evaluate(element => getComputedStyle(element).backgroundColor);
      assert.equal(background, 'rgb(255, 255, 255)');
    }
  }

  async function checkAccountSettings(page, googleManaged) {
    const headers = {authorization: 'Bearer ' + await page.evaluate(() => window.authService.getAccessToken()),
      accept: 'application/json'};
    const capabilities = await page.request.get(base + '/api/me/email-change/capabilities', {headers});
    assert.equal(capabilities.status(), 200);
    assert.deepEqual(await capabilities.json(), {googleManaged, canChangeEmail: !googleManaged, canChangePassword: !googleManaged});
    if (googleManaged) {
      const change = await page.request.post(base + '/api/me/email-change', {
        headers, data: {newEmail: 'blocked-' + fixture + '@example.test'},
      });
      assert.equal(change.status(), 403);
      assert.equal((await change.json()).code, 'EMAIL_READ_ONLY');
      const review = await page.request.get(base + '/api/users/me/deletion', {headers});
      assert.equal(review.status(), 200);
      assert.equal((await review.json()).google, true);
    }
    const account = realm + '/account/';
    const before = await page.request.get(account, {headers});
    assert.equal(before.status(), 200);
    const user = await before.json();
    const direct = await page.request.post(account, {headers, data: {...user, email: 'blocked-' + fixture + '@example.test'}});
    assert.equal(direct.status(), 400);
    assert.equal((await direct.json()).errorMessage, 'error-user-attribute-read-only');
    assert.equal((await (await page.request.get(account, {headers})).json()).email, user.email);
  }

  async function signedIn(page) {
    try {
      await page.waitForURL(url => url.origin === new URL(base).origin &&
        (url.pathname.startsWith('/profile/') || url.pathname === '/settings/confirm-name.html'));
      if (new URL(page.url()).pathname === '/settings/confirm-name.html') {
        await page.waitForFunction(() => document.getElementById('distinctName')?.value);
        await page.locator('#firstName').fill('Stub');
        await page.locator('#distinctName').fill('stub_' + randomUUID().slice(0, 8));
        await page.locator('#confirmBtn').click();
        await page.waitForURL(base + '/settings/profile.html');
      }
    } catch (error) {
      const detail = (await page.locator('body').innerText()).trim().replace(/\s+/g, ' ').slice(0, 240);
      throw Error('Sign-in stopped at ' + new URL(page.url()).pathname + ' ' + detail, {cause: error});
    }
    await page.waitForFunction(() => window.authService?.getAccessToken(), null, {timeout: 10000});
    const token = await page.evaluate(() => window.authService.getAccessToken());
    const {sub} = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
    const response = await page.request.get(base + '/api/users/me', {headers: {authorization: 'Bearer ' + token}});
    assert.equal(response.status(), 200, 'PartyHub profile request');
    const {id} = await response.json();
    assert.ok(id);
    return {id, sub};
  }

  async function createUser() {
    const response = await request('/users', 'POST', {
      username, email, firstName: 'Broker', lastName: 'Fixture', enabled: true, emailVerified: true,
      credentials: [{type: 'password', value: password, temporary: false}],
    }, 201);
    return response.headers.get('location').split('/').at(-1);
  }

  try {
    await request(providerPath + '/google', 'GET', undefined, 404);
    userId = await createUser();
    let existing;
    await withLogin(async page => {
      assert.equal(await page.locator('#social-google').count(), 0);
      await page.locator('#username').fill(username);
      await page.locator('#password').fill(password);
      await page.locator('#kc-login').click();
      existing = await signedIn(page);
      assert.equal(existing.sub, userId);
    });
    console.log('PASS provider absent and password login works');

    // Check the actual Google factory and outbound request without contacting Google.
    await request(providerPath, 'POST', {...provider, providerId: 'google',
      config: {clientId, clientSecret, defaultScope: 'openid profile email', syncMode: 'IMPORT'}}, 201);
    providerCreated = true;
    await withLogin(async page => {
      await checkGoogleButton(page, 'Sign in with Google');
      const href = await page.locator('#social-google').getAttribute('href');
      const response = await page.request.get(new URL(href, keycloak).toString(), {maxRedirects: 0});
      assert.ok([302, 303].includes(response.status()), 'Google broker redirects to its authorization endpoint');
      const outbound = new URL(response.headers().location);
      assert.equal(outbound.origin, 'https://accounts.google.com');
      assert.equal(outbound.pathname, '/o/oauth2/v2/auth');
      assert.equal(outbound.searchParams.get('redirect_uri'), callback);
      assert.deepEqual(outbound.searchParams.get('scope').split(' ').sort(), ['email', 'openid', 'profile']);
      assert.ok(outbound.searchParams.get('state'));
      assert.equal(outbound.searchParams.has('access_type'), false);
      const reauth = new URL(page.url());
      reauth.searchParams.set('prompt', 'select_account');
      reauth.searchParams.set('max_age', '0');
      reauth.searchParams.set('kc_idp_hint', 'google');
      const redirect = await page.request.get(reauth.href, {maxRedirects: 0});
      const brokerUrl = new URL(redirect.headers().location, keycloak);
      assert.equal(brokerUrl.origin, new URL(keycloak).origin);
      const googleRedirect = await page.request.get(brokerUrl.href, {maxRedirects: 0});
      const googleUrl = new URL(googleRedirect.headers().location);
      assert.equal(googleUrl.origin, 'https://accounts.google.com');
      assert.equal(googleUrl.searchParams.get('prompt'), 'select_account');
    });
    console.log('PASS built-in Google provider starts OAuth with Keycloak callback and identity scopes');
    await request(providerPath + '/google', 'DELETE', undefined, 204);
    providerCreated = false;

    const stubProvider = {...provider, providerId: 'oidc', config: {
      clientId, clientSecret, clientAuthMethod: 'client_secret_post', syncMode: 'IMPORT',
      authorizationUrl: stubBrowser + '/authorize', tokenUrl: stubContainer + '/token',
      issuer, validateSignature: 'true', useJwksUrl: 'true',
      jwksUrl: stubContainer + '/jwks', disableUserInfo: 'true',
    }};
    await request(providerPath, 'POST', stubProvider, 201);
    providerCreated = true;
    await request(providerPath, 'POST', {...stubProvider, alias: 'google-register',
      firstBrokerLoginFlowAlias: 'partyhub-google-register'}, 201);
    registrationCreated = true;

    const noLink = async () => {
      const links = await (await request('/users/' + userId + '/federated-identity')).json();
      assert.deepEqual(links, []);
    };

    async function expectDenied(page, button) {
      const denied = page.waitForResponse(res =>
        res.url().includes('/login-actions/first-broker-login') && res.status() === 400);
      await page.locator(button).click();
      await denied;
    }

    const usersByEmail = async address =>
      (await request('/users?exact=true&email=' + encodeURIComponent(address))).json();

    await withLogin(async page => {
      assert.equal(await page.locator('#social-google-register').count(), 0);
      await expectDenied(page, '#social-google');
    });
    assert.deepEqual(await usersByEmail(newEmail), []);
    console.log('PASS unknown Google email cannot register from sign-in');

    identity = {sub: matchingSubject, email, email_verified: false};
    await withLogin(page => expectDenied(page, '#social-google'));
    await noLink();

    identity.email_verified = true;
    await request('/users/' + userId, 'PUT', {username, email, enabled: true, emailVerified: false}, 204);
    await withLogin(async page => {
      await page.locator('#social-google').click();
      await page.locator('#password').waitFor();
    });
    await noLink();
    await request('/users/' + userId, 'PUT', {username, email, enabled: true, emailVerified: true}, 204);
    console.log('PASS an unverified PartyHub email requires proof before linking');

    await withLogin(async page => {
      await page.locator('#social-google').click();
      assert.deepEqual(await signedIn(page), existing);
    });
    const links = await (await request('/users/' + userId + '/federated-identity')).json();
    assert.equal(links.length, 1);
    assert.equal(links[0].identityProvider, 'google');
    assert.equal(links[0].userId, identity.sub);

    await withLogin(async page => {
      await page.locator('#social-google').click();
      assert.deepEqual(await signedIn(page), existing);
      await checkAccountSettings(page, false);
    });
    console.log('PASS matching and returning Google login reuse the original PartyHub profile');

    identity = {...identity, sub: 'different-' + fixture};
    await withLogin(page => expectDenied(page, '#social-google'));
    const retainedLinks = await (await request('/users/' + userId + '/federated-identity')).json();
    assert.equal(retainedLinks[0].userId, matchingSubject);
    identity = {...identity, sub: matchingSubject};

    async function openRegistration(page) {
      await page.locator('#kc-registration a').click();
      await page.locator('#kc-register-form').waitFor();
      assert.equal(await page.locator('#social-google').count(), 0);
      await checkGoogleButton(page, 'Sign up with Google');
    }

    await withLogin(async page => {
      await openRegistration(page);
      await expectDenied(page, '#social-google-register');
    });
    assert.equal((await usersByEmail(email)).length, 1);

    identity = {sub: 'new-' + fixture, email: newEmail, email_verified: true};
    let registered;
    await withLogin(async page => {
      await openRegistration(page);
      await page.locator('#social-google-register').click();
      registered = await signedIn(page);
    });
    registeredUserId = registered.sub;
    assert.notEqual(registered.sub, userId);
    assert.equal((await usersByEmail(newEmail)).length, 1);
    await withLogin(async page => {
      await page.locator('#social-google').click();
      assert.deepEqual(await signedIn(page), registered);
      await checkAccountSettings(page, true);
      await page.goto(base + '/settings/delete-account.html');
      await page.getByRole('button', {name: 'Verify identity'}).waitFor();
      assert.match(await page.locator('#step').innerText(), /Google/);
      // Keycloak measures max_age in whole seconds. Start outside the original login second.
      await new Promise(resolve => setTimeout(resolve, 1100));
      const [authorization, broker] = await Promise.all([
        page.waitForRequest(r => r.url().startsWith(realm + '/protocol/openid-connect/auth?')),
        page.waitForRequest(r => r.url().startsWith(stubBrowser + '/authorize')),
        page.click('#continue'),
      ]);
      const params = new URL(authorization.url()).searchParams;
      assert.equal(params.get('prompt'), 'select_account');
      assert.equal(params.get('max_age'), '0');
      assert.equal(params.get('kc_idp_hint'), 'google');
      assert.equal(new URL(broker.url()).searchParams.get('redirect_uri'), callback);
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      const token = await page.evaluate(() => window.authService.getAccessToken());
      assert.equal(JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub, registered.sub);
      const deletion = page.waitForResponse(r => r.request().method() === 'DELETE' && r.url() === base + '/api/users/me');
      await dialog.locator('.danger-confirm').click();
      assert.equal((await deletion).status(), 202);
      registeredUserId = undefined;
      await page.locator('#home').waitFor();
      assert.equal((await page.request.get(base + '/api/users/me', {
        headers: {authorization: 'Bearer ' + token},
      })).status(), 401);
    });
    console.log('PASS Google registration creates one account and Google sign-in reuses it through confirmed deletion');

    const personalAccount = await request('/users', 'POST', {
      username: 'personal_' + fixture, email: personalEmail, firstName: 'Personal', lastName: 'Fixture',
      enabled: true, emailVerified: true, credentials: [{type: 'password', value: password, temporary: false}],
    }, 201);
    const personalUserId = personalAccount.headers.get('location').split('/').at(-1);
    personalUserIds.push(personalUserId);
    identity = {sub: 'personal-' + fixture, email: personalEmail, email_verified: true};

    await withLogin(async page => {
      await openRegistration(page);
      await expectDenied(page, '#social-google-register');
    });
    assert.equal((await usersByEmail(personalEmail)).length, 1);

    let personalProfile;
    await withLogin(async page => {
      await page.locator('#social-google').click();
      await page.locator('#password').fill('Wrong-password-123!');
      await page.locator('#kc-login').click();
      await page.locator('#password').waitFor();
      const links = await (await request('/users/' + personalUserId + '/federated-identity')).json();
      assert.deepEqual(links, []);
      await page.locator('#password').fill(password);
      await page.locator('#kc-login').click();
      personalProfile = await signedIn(page);
      assert.equal(personalProfile.sub, personalUserId);
    });
    await withLogin(async page => {
      await page.locator('#social-google').click();
      assert.deepEqual(await signedIn(page), personalProfile);
    });
    console.log('PASS existing personal email requires the existing password once and reuses the same account');

    identity = {sub: 'personal-new-' + fixture, email: newPersonalEmail, email_verified: true};
    let personalRegistration;
    await withLogin(async page => {
      await openRegistration(page);
      await page.locator('#social-google-register').click();
      await page.waitForURL(/required-action/);
      const [account] = await usersByEmail(newPersonalEmail);
      assert.equal(account.emailVerified, false);
      personalUserIds.push(account.id);
      assert.ok(account.requiredActions.includes('VERIFY_EMAIL'));

      let verification;
      const deadline = Date.now() + 10000;
      while (!verification && Date.now() < deadline) {
        const search = await fetch(mailpit + '/api/v1/search?query=' + encodeURIComponent('to:' + newPersonalEmail));
        assert.equal(search.status, 200);
        const {messages} = await search.json();
        if (messages?.length) {
          const message = await fetch(mailpit + '/api/v1/message/' + messages[0].ID);
          const {Text} = await message.json();
          verification = Text?.match(/https?:\/\/[^\s]+\/login-actions\/action-token\?[^\s]+/)?.[0];
        }
        if (!verification) await new Promise(resolve => setTimeout(resolve, 200));
      }
      assert.ok(verification, 'Received the verification link in Mailpit');
      assert.equal(new URL(verification).origin, new URL(keycloak).origin);
      await page.goto(verification);
      if (new URL(page.url()).origin === new URL(keycloak).origin) {
        const resume = page.getByRole('link', {name: /click here to proceed/i});
        if (await resume.count()) await resume.click();
      }
      personalRegistration = await signedIn(page);
      assert.equal(personalRegistration.sub, account.id);
    });
    identity = {...identity, email: 'changed-' + fixture + '@example.test'};
    await withLogin(async page => {
      await page.locator('#social-google').click();
      assert.deepEqual(await signedIn(page), personalRegistration);
    });
    assert.deepEqual(await usersByEmail(identity.email), []);
    console.log('PASS personal email registration verifies the mailbox and returning sign-in keeps the original profile');

    await request('/users/' + userId, 'PUT', {credentials: [{
      type: 'otp',
      secretData: JSON.stringify({value: 'JBSWY3DPEHPK3PXP'}),
      credentialData: JSON.stringify({subType: 'totp', digits: 6, period: 30, algorithm: 'HmacSHA1'}),
    }]}, 204);
    identity = {sub: matchingSubject, email, email_verified: true};
    await withLogin(async page => {
      await page.locator('#social-google').click();
      await page.locator('input[name="otp"]').waitFor();
      assert.notEqual(new URL(page.url()).origin, new URL(base).origin);
    });
    console.log('PASS accounts enrolled in Keycloak OTP still receive the OTP challenge');
  } finally {
    await browser.close();
    if (registrationCreated) await request(providerPath + '/google-register', 'DELETE', undefined, 204);
    for (const id of personalUserIds) await request('/users/' + id, 'DELETE', undefined, 204);
    if (registeredUserId) await request('/users/' + registeredUserId, 'DELETE', undefined, 204);
    if (providerCreated) await request(providerPath + '/google', 'DELETE', undefined, 204);
    if (userId) await request('/users/' + userId, 'DELETE', undefined, 204);
  }
}

stub.listen(port, '0.0.0.0', () => {
  run().catch(error => {
    console.error(error.message.split('\n')[0]);
    process.exitCode = 1;
  }).finally(() => stub.close());
});
