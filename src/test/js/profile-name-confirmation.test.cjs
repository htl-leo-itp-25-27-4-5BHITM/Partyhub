const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('src/main/resources/META-INF/resources/settings/confirm-name.js', 'utf8');

for (const suggestions of [{ firstName: 'Ada', lastName: 'Lovelace' }, { firstName: '', lastName: '' }]) {
  test(`name confirmation prefills editable claims: ${JSON.stringify(suggestions)}`, async () => {
    const nodes = {};
    const requests = [];
    let ready;
    const document = {
      addEventListener: (_, callback) => { ready = callback; },
      getElementById: id => nodes[id] ||= { value: '', addEventListener(type, cb) { this[type] = cb; } },
    };
    const window = {
      settings: { ready: async () => true, api: async (url, options) => {
        requests.push({ url, options });
        return { ok: true, json: async () => url.endsWith('name-suggestions') ? suggestions :
          { id: 1, distinctName: 'member_123', profileConfirmationPending: true } };
      } },
      authService: { storeUser() {} }, location: { replace() {} },
    };
    vm.runInNewContext(source, { document, window, sessionStorage: { setItem() {} } });
    await ready();
    assert.equal(nodes.firstName.value, suggestions.firstName);
    assert.equal(nodes.lastName.value, suggestions.lastName);
    assert.equal(nodes.distinctName.value, 'member_123');
    nodes.distinctName.value = 'chosen.name';
    nodes.firstName.value = 'Chosen';
    nodes.lastName.value = '';
    await nodes.nameForm.submit({ preventDefault() {} });
    const sent = JSON.parse(requests.at(-1).options.body);
    assert.deepEqual(sent, { firstName: 'Chosen', lastName: '', distinctName: 'chosen.name' });
    assert.equal(nodes.confirmBtn.disabled, false);
  });
}
