const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { createServer } = require("node:http");
const { chromium } = require("playwright");

const base = "http://localhost:8080";
const endpoint = base + "/api/integrations/google-calendar";
const scope = "https://www.googleapis.com/auth/calendar.events.owned";

async function body(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString();
}

function fakeProvider() {
  const authorizations = new Map();
  const events = new Map();
  const attempts = [];
  let exchanges = 0;
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1:8787");
    function send(status, value) {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(value));
    }

    try {
      if (url.pathname === "/authorize") {
        const params = url.searchParams;
        assert.equal(params.get("client_id"), "calendar-test");
        assert.equal(params.get("scope"), scope);
        assert.equal(params.get("access_type"), "offline");
        assert.equal(params.get("code_challenge_method"), "S256");
        assert.equal(params.get("redirect_uri"), endpoint + "/callback");
        const code = "calendar-test-code-" + (authorizations.size + 1);
        authorizations.set(code, params);
        response.writeHead(200, { "Content-Type": "text/html" });
        response.end('<h1>Fake Google Calendar consent</h1><a href="/allow?code=' + code + '">Allow</a>');
      } else if (url.pathname === "/allow") {
        const code = url.searchParams.get("code");
        const params = authorizations.get(code);
        const callback = new URL(params.get("redirect_uri"));
        callback.searchParams.set("code", code);
        callback.searchParams.set("state", params.get("state"));
        response.writeHead(303, { Location: callback.toString() }).end();
      } else if (url.pathname === "/token") {
        const form = new URLSearchParams(await body(request));
        assert.equal(form.get("client_id"), "calendar-test");
        assert.equal(form.get("client_secret"), "calendar-test");
        if (form.get("grant_type") === "authorization_code") {
          const code = form.get("code");
          const params = authorizations.get(code);
          assert.ok(params);
          assert.equal(form.get("redirect_uri"), params.get("redirect_uri"));
          assert.equal(createHash("sha256").update(form.get("code_verifier")).digest("base64url"),
            params.get("code_challenge"));
          authorizations.set(code, null); // A code can be exchanged once.
          exchanges++;
          send(200, { refresh_token: "fake-refresh", access_token: "fake-access", scope });
        } else {
          assert.equal(form.get("grant_type"), "refresh_token");
          assert.equal(form.get("refresh_token"), "fake-refresh");
          send(200, { access_token: "fake-access" });
        }
      } else if (url.pathname === "/events") {
        assert.equal(request.headers.authorization, "Bearer fake-access");
        const event = JSON.parse(await body(request));
        assert.match(event.id, /^[0-9a-v]{5,1024}$/);
        assert.equal(event.start.timeZone, "Europe/Vienna");
        assert.equal(event.start.dateTime, "2032-01-20T18:00:00+01:00");
        assert.equal(event.end.dateTime, "2032-01-20T22:00:00+01:00");
        attempts.push(event);
        if (events.has(event.id)) {
          send(409, { error: "duplicate" });
        } else {
          events.set(event.id, event);
          // Simulate Google committing the insert while PartyHub sees a transient failure.
          send(503, { error: "temporary" });
        }
      } else {
        send(404, {});
      }
    } catch (error) {
      console.error(error);
      send(400, { error: "unexpected_fixture_request" });
    }
  });
  return { server, events, attempts, get exchanges() { return exchanges; } };
}

async function login(browser, username) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base + "/settings/index.html");
  await page.locator("#username").fill(username);
  await page.locator("#password").fill("Demo-" + username + "-2026!");
  await page.locator("#kc-login").click();
  await page.waitForURL(base + "/settings/index.html");
  await page.waitForFunction(() => window.authService?.getAccessToken());
  const token = await page.evaluate(() => window.authService.getAccessToken());
  return { context, page, headers: { Authorization: "Bearer " + token } };
}

async function until(predicate, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (!predicate()) {
    assert.ok(Date.now() < deadline, "Timed out waiting for calendar delivery");
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

async function run() {
  const fake = fakeProvider();
  await new Promise((resolve, reject) => fake.server.once("error", reject).listen(8787, "127.0.0.1", resolve));
  let browser;
  const parties = [];
  let host;
  let guest;
  try {
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    });
    guest = await login(browser, "viki_vej");
    host = await login(browser, "carla_dimmler");
    const api = guest.context.request;
    const options = { headers: guest.headers };
    assert.equal((await api.post(endpoint + "/connect")).status(), 401);
    assert.equal((await api.post(endpoint + "/complete")).status(), 401);
    assert.equal((await api.delete(endpoint)).status(), 401);

    async function create(title) {
      const response = await host.context.request.post(base + "/api/parties", {
        headers: host.headers,
        data: { title, time_start: "2032-01-20T18:00:00", time_end: "2032-01-20T22:00:00",
          latitude: 48.3, longitude: 14.3, location_address: "Calendar test", visibility: "PUBLIC" },
      });
      assert.equal(response.status(), 201, await response.text());
      const id = response.headers().location.split("/").at(-1);
      parties.push(id);
      return "/api/parties/" + id;
    }

    assert.equal((await api.delete(endpoint, options)).status(), 204);
    await guest.page.reload();
    const unconnectedParty = await create("Calendar before opt-in");
    assert.equal((await api.post(base + unconnectedParty + "/join", options)).status(), 204);

    // A valid callback result and verifier may only complete for the actor who started it.
    const start = await api.post(endpoint + "/connect", options);
    assert.equal(start.status(), 200, await start.text());
    const url = new URL((await start.json()).authorizationUrl);
    const callback = endpoint + "/callback?code=unused&state=" + url.searchParams.get("state");
    await api.get(callback, { maxRedirects: 0 });
    await host.context.addCookies(await guest.context.cookies(endpoint));
    assert.equal((await host.context.request.post(endpoint + "/complete", { headers: host.headers })).status(), 400);
    assert.equal(fake.exchanges, 0);
    await host.context.request.get(callback, { maxRedirects: 0 });
    assert.equal((await host.context.request.post(endpoint + "/complete", options)).status(), 400);
    assert.equal(fake.exchanges, 0);

    // The same browser and actor still cannot exchange a callback with mismatched state.
    await api.get(endpoint + "/callback?code=unused&state=" + "a".repeat(43), { maxRedirects: 0 });
    assert.equal((await api.post(endpoint + "/complete", options)).status(), 400);
    assert.equal(fake.exchanges, 0);

    await guest.page.getByRole("button", { name: "Connect Google Calendar", exact: true }).click();
    await guest.page.getByRole("heading", { name: "Fake Google Calendar consent" }).waitFor();
    const verifierCookies = await guest.context.cookies(endpoint);
    assert.ok(verifierCookies.some(cookie => cookie.name === "partyhub_calendar_verifier" && cookie.httpOnly));
    await guest.page.getByRole("link", { name: "Allow" }).click();
    await guest.page.getByRole("button", { name: "Disconnect Google Calendar", exact: true }).waitFor();
    assert.equal(fake.exchanges, 1);
    assert.equal((await api.post(endpoint + "/complete", options)).status(), 400);
    assert.equal(fake.exchanges, 1);

    const party = await create("Calendar auto-add");
    const join = base + party + "/join";
    await guest.page.goto(base + "/advancedPartyInfos/advancedPartyInfos.html?id=" + party.split("/").at(-1));
    const joined = guest.page.waitForResponse(response => response.url() === join && response.request().method() === "POST");
    await guest.page.locator("#joinPartyBtn").click();
    assert.equal((await joined).status(), 204);
    assert.equal((await (await api.get(join + "/status", options)).json()).attending, true);
    assert.equal((await api.post(join, options)).status(), 204);
    await until(() => fake.attempts.length >= 2);
    assert.equal(fake.events.size, 1);
    assert.equal(fake.attempts[0].summary, "Calendar auto-add");
    assert.equal(fake.attempts[0].location, "Calendar test");
    const partyUrl = base + "/advancedPartyInfos/advancedPartyInfos.html?id=" + party.split("/").at(-1);
    assert.equal(fake.attempts[0].description, '<a href="' + partyUrl + '">Open in PartyHub</a>');
    assert.deepEqual(fake.attempts[0].source, { title: "PartyHub", url: partyUrl });
    assert.equal(fake.attempts[0].id, fake.attempts[1].id);

    assert.equal((await api.delete(join, options)).status(), 200);
    assert.equal((await api.post(join, options)).status(), 204);
    await until(() => fake.attempts.length >= 3);
    assert.equal(fake.events.size, 1);
    assert.equal(fake.attempts[0].id, fake.attempts[2].id);

    const invitedParty = await create("Calendar accepted invitation");
    const invitedPartyId = Number(invitedParty.split("/").at(-1));
    const guestUser = await (await api.get(base + "/api/users/me", options)).json();
    const invite = await host.context.request.post(base + "/api/invitations", {
      headers: host.headers, data: { recipient: guestUser.id, partyId: invitedPartyId },
    });
    assert.equal(invite.status(), 201, await invite.text());
    const invitations = await (await api.get(base + "/api/invitations", options)).json();
    const invitation = invitations.find(item => item.partyId === invitedPartyId);
    const accept = base + "/api/invitations/" + invitation.id + "/accept";
    assert.equal((await api.post(accept, options)).status(), 200);
    assert.equal((await api.post(accept, options)).status(), 204);
    await until(() => fake.attempts.length >= 5);
    assert.equal(fake.events.size, 2);
    assert.equal(fake.attempts[3].summary, "Calendar accepted invitation");
    assert.equal(fake.attempts[3].id, fake.attempts[4].id);

    await guest.page.goto(base + "/settings/index.html");
    await guest.page.getByRole("button", { name: "Disconnect Google Calendar", exact: true }).click();
    await guest.page.getByRole("button", { name: "Connect Google Calendar", exact: true }).waitFor();
    assert.deepEqual(await (await api.get(endpoint, options)).json(), { enabled: true, connected: false });
    const disconnectedParty = await create("Calendar after disconnect");
    assert.equal((await api.post(base + disconnectedParty + "/join", options)).status(), 204);
    await new Promise(resolve => setTimeout(resolve, 5500)); // Allow a scheduler cycle.
    assert.equal(fake.attempts.length, 5);
    console.log("Passed OAuth browser/actor binding, replay, opt-in, UI join, invitation acceptance, 503 retry, deduplication and disconnect");
  } finally {
    for (const id of parties) {
      await host.context.request.delete(base + "/api/parties/" + id, { headers: host.headers });
    }
    if (guest) await guest.context.request.delete(endpoint, { headers: guest.headers });
    await browser?.close();
    fake.server.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
