const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname,
  '../../src/main/resources/META-INF/resources/settings/settings-common.js'), 'utf8');

function load(apiCall) {
  const window = { authService: { apiCall } };
  vm.runInNewContext(source, { window });
  return window.settings.capabilities();
}

test('permission hints come only from the current account and are never cached', async () => {
  const local = { canChangeEmail: true, canChangePassword: true, googleManaged: false };
  let called;
  const result = await load(async (url, options) => {
    called = [url, options.cache];
    return { ok: true, json: async () => local };
  });
  assert.deepEqual(called, ['/api/me/email-change/capabilities', 'no-store']);
  assert.deepEqual(result, local);
});

test('missing, malformed and unavailable capability responses leave controls disabled', async () => {
  for (const response of [
    { ok: false }, { ok: true, json: async () => null },
    { ok: true, json: async () => ({ canChangeEmail: 'true', canChangePassword: true, googleManaged: false }) },
  ]) assert.equal(await load(async () => response), null);
  assert.equal(await load(async () => { throw Error('offline'); }), null);
});
