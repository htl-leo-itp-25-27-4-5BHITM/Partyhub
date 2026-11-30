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
const fixture = randomUUID().slice(0, 8);
const username = 'google_broker_' + fixture;
const password = 'Fixture-PartyHub-Broker-123!';
const email = 'broker-' + fixture + '@example.test';
const clientId = 'partyhub-stub';
const clientSecret = randomUUID();
const {privateKey, publicKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const jwk = {...publicKey.export({format: 'jwk'}), kid: 'stub-key', use: 'sig', alg: 'RS256'};
let identity = {sub: 'unknown-google-account', email: 'unknown@example.test'};
const codes = new Map();

function json(res, data) {
  res.writeHead(200, {'content-type': 'application/json'});
  res.end(JSON.stringify(data));
}

function idToken(params, claims) {
  const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const payload = {
    ...claims, iss: stubBrowser, aud: clientId, iat, exp: iat + 120,
    email_verified: false, given_name: 'Stub', family_name: 'User', nonce: params.get('nonce'),
  };
  const unsigned = `${encode({alg: 'RS256', kid: jwk.kid})}.${encode(payload)}`;
  return `${unsigned}.${sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url')}`;
}

const stub = createServer(async (req, res) => {
  const url = new URL(req.url, stubBrowser);
  if (url.pathname === '/authorize' &&
      url.searchParams.get('redirect_uri') === callback &&
      url.searchParams.get('client_id') === clientId) {
    const code = randomUUID();
    codes.set(code, {params: url.searchParams, claims: {...identity}});
    const redirect = new URL(callback);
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
    if (!entry || form.get('client_secret') !== clientSecret || form.get('redirect_uri') !== callback) {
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
    firstBrokerLoginFlowAlias: 'partyhub-google-link',
  };
  let providerCreated = false;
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

  async function signedIn(page) {
    await page.waitForURL(base + '/profile/**');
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
      username, email, firstName: 'Broker', lastName: 'Fixture', enabled: true,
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
    });
    console.log('PASS built-in Google provider starts OAuth with Keycloak callback and identity scopes');
    await request(providerPath + '/google', 'DELETE', undefined, 204);
    providerCreated = false;

    await request(providerPath, 'POST', {...provider, providerId: 'oidc', config: {
      clientId, clientSecret, clientAuthMethod: 'client_secret_post', syncMode: 'IMPORT',
      authorizationUrl: stubBrowser + '/authorize', tokenUrl: stubContainer + '/token',
      issuer: stubBrowser, validateSignature: 'true', useJwksUrl: 'true',
      jwksUrl: stubContainer + '/jwks', disableUserInfo: 'true',
    }}, 201);
    providerCreated = true;

    const noLink = async () => {
      const links = await (await request('/users/' + userId + '/federated-identity')).json();
      assert.deepEqual(links, []);
    };

    await withLogin(async page => {
      const denied = page.waitForResponse(res => res.url().includes('/login-actions/first-broker-login') && res.status() === 401);
      await page.locator('#social-google').click();
      await denied;
      assert.equal(await page.locator('#linkAccount').count(), 0);
    });
    assert.deepEqual(await (await request('/users?exact=true&email=unknown%40example.test')).json(), []);
    console.log('PASS Google identity without a matching account cannot create a user');

    identity = {sub: 'matching-google-account', email};
    await withLogin(async page => {
      await page.locator('#social-google').click();
      await page.locator('#linkAccount').waitFor();
      assert.equal(await page.locator('#updateProfile').count(), 0);
      await noLink();
      await page.locator('#linkAccount').click();
      assert.equal(await page.locator('#social-google').count(), 0);
      assert.equal(await page.locator('#username').inputValue(), username);
      await page.locator('#password').fill('Incorrect-Fixture-Password!');
      await page.locator('#kc-login').click();
      await page.locator('#password').waitFor();
      await noLink();
    });
    console.log('PASS unverified matching email and an incorrect password cannot link');

    await withLogin(async page => {
      await page.locator('#social-google').click();
      await page.locator('#linkAccount').click();
      await page.locator('#password').fill(password);
      await page.locator('#kc-login').click();
      assert.deepEqual(await signedIn(page), existing);
    });
    const links = await (await request('/users/' + userId + '/federated-identity')).json();
    assert.equal(links.length, 1);
    assert.equal(links[0].identityProvider, 'google');
    assert.equal(links[0].userId, identity.sub);
    const linkedUser = await (await request('/users/' + userId)).json();
    assert.equal(linkedUser.email, email);
    assert.equal(linkedUser.emailVerified, false);
    console.log('PASS explicit link keeps the Keycloak subject and PartyHub profile');

    await withLogin(async page => {
      await page.locator('#social-google').click();
      assert.deepEqual(await signedIn(page), existing);
      await page.evaluate(() => { void window.authService.login({prompt: 'login', maxAge: 0}); });
      await page.locator('#password').waitFor();
      assert.equal(await page.locator('#social-google').count(), 0, 'Known-user reauthentication offers the password form');
    });
    console.log('PASS returning Google login reuses the linked PartyHub profile');
  } finally {
    await browser.close();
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
