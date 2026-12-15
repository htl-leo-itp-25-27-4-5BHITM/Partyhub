// Where the browser tests find the local server.
// PARTYHUB_TEST_URL is the address Keycloak allows as redirect target (default http://localhost:8080).
// PARTYHUB_SERVER_URL is where the server really runs, when that port is taken by something else. The test browser
// then uses a small proxy that sends its requests for the test address to the server, so the tests keep using the
// test address everywhere (pages, context.request, route.fetch). Calls from outside the browser use `server`.
const http = require('node:http');
const net = require('node:net');
const {chromium} = require('playwright');

const base = process.env.PARTYHUB_TEST_URL || 'http://localhost:8080';
const server = process.env.PARTYHUB_SERVER_URL || base;
for (const url of [base, server]) {
  if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw Error('Use a disposable local test server');
}

/**
 * A plain HTTP proxy for the test browser: requests for the test address go to the server, all others pass.
 * Pages send ordinary proxy requests; Playwright's API requests open a CONNECT tunnel, which is handled too.
 */
function startProxy() {
  const from = new URL(base), to = new URL(server);
  const port = url => url.port || (url.protocol === 'https:' ? 443 : 80);
  const sockets = new Set();
  const track = socket => {
    // Kept-alive upstream sockets are handed out again for later requests: register each one once.
    if (!sockets.has(socket)) { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); }
    return socket;
  };
  const proxy = http.createServer((req, res) => {
    const url = new URL(req.url);
    const target = url.host === from.host ? to : url;
    const upstream = http.request({hostname: target.hostname, port: port(target), path: url.pathname + url.search,
      method: req.method, headers: req.headers}, answer => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    upstream.on('socket', track);
    upstream.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(upstream);
  });
  proxy.on('connection', track);
  proxy.on('connect', (req, client, head) => {
    const [hostname, wanted] = req.url.split(':');
    const target = `${hostname}:${wanted}` === from.host || (hostname === from.hostname && Number(wanted) === port(from))
      ? {hostname: to.hostname, port: port(to)} : {hostname, port: Number(wanted)};
    let connected = false;
    const upstream = track(net.connect(target.port, target.hostname, () => {
      connected = true;
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    }));
    // The server may answer and close before a large request body is sent (413): pass its answer on, then
    // swallow the rest of the body instead of resetting the client mid-upload.
    const drain = () => { client.unpipe(upstream); client.resume(); };
    upstream.on('error', () => (connected ? drain() : client.destroy()));
    upstream.on('end', drain);
    client.on('error', () => upstream.destroy());
  });
  proxy.stop = () => { proxy.close(); for (const socket of sockets) socket.destroy(); };
  return new Promise(resolve => proxy.listen(0, '127.0.0.1', () => resolve(proxy)));
}

/** Starts Chromium (through the proxy when needed); closing the returned browser also stops the proxy. */
async function launchBrowser() {
  const proxy = server !== base ? await startProxy() : null;
  const browser = await chromium.launch({headless: true,
    ...(proxy ? {proxy: {server: `http://127.0.0.1:${proxy.address().port}`}, args: ['--proxy-bypass-list=<-loopback>']} : {}),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})});
  if (proxy) browser.on('disconnected', () => proxy.stop());
  return browser;
}

/**
 * Text as the pages show it: values put into translated texts are wrapped in invisible direction isolates
 * (U+2066–U+2069) for right-to-left languages. The returned pattern finds `text` with or without them.
 */
function uiText(text) {
  const escape = char => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp([...text].map(escape).join('[\u2066-\u2069]*'));
}

/** Page text without the direction isolates, for comparing it with ordinary strings. */
const plainText = text => text.replace(/[\u2066-\u2069]/g, '');

module.exports = {base, server, launchBrowser, uiText, plainText};
