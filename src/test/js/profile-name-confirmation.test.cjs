const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('src/main/resources/META-INF/resources/settings/confirm-name.js', 'utf8');

for (const suggestions of [{ firstName: 'Áda', lastName: 'Lovelace', username: 'ada.lovelace' }, { firstName: 'Ada', lastName: '', username: 'ada' }, { firstName: '李', lastName: '', username: 'member_123' }, { firstName: '', lastName: '', username: 'member_123' }]) {
  test(`name confirmation prefills editable claims: ${JSON.stringify(suggestions)}`, async () => {
    const nodes = {};
    const requests = [];
    let ready;
    const document = {
      addEventListener: (_, callback) => { ready = callback; },
      getElementById: id => nodes[id] ||= { value: '', addEventListener(type, cb) { this[type] = cb; } },
    };
    const window = { partyhubI18n: require('./i18n-test-helper.cjs').englishI18n(),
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
    assert.equal(nodes.distinctName.value, suggestions.username);
    nodes.firstName.value = 'Grace';
    nodes.lastName.value = 'Hopper';
    nodes.firstName.input();
    assert.equal(nodes.distinctName.value, 'grace.hopper');
    nodes.distinctName.value = 'chosen.name';
    nodes.distinctName.input();
    nodes.firstName.value = 'Chosen';
    nodes.lastName.value = '';
    nodes.lastName.input();
    assert.equal(nodes.distinctName.value, 'chosen.name');
    await nodes.nameForm.submit({ preventDefault() {} });
    const sent = JSON.parse(requests.at(-1).options.body);
    assert.deepEqual(sent, { firstName: 'Chosen', lastName: '', distinctName: 'chosen.name' });
    assert.equal(nodes.confirmBtn.disabled, false);
  });
}
