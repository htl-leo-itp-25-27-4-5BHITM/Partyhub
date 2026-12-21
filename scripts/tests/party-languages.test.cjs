const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { englishI18n } = require('../../src/test/js/i18n-test-helper.cjs');
const source = fs.readFileSync('src/main/resources/META-INF/resources/party-languages.js', 'utf8');

function boot(stored) {
  function element() {
    return {
      children: [], events: {},
      addEventListener(name, callback) { this.events[name] = callback; },
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; },
      setAttribute() {}, showModal() {}, close() {}, focus() {}
    };
  }
  const container = element(), body = element(), editor = element();
  const languages = ['de', 'en'].map(code => ({ code, endonym: code }));
  const window = { partyhubI18n: { ...englishI18n(), languages: () => languages }, addEventListener() {} };
  const document = { body, getElementById: () => container, createElement: element };
  const sessionStorage = { getItem: () => stored, setItem(key, value) { stored = value; } };
  vm.runInNewContext(source, { window, document, sessionStorage, URLSearchParams });
  window.partyLanguages.setupEditor(editor);
  const filter = window.partyLanguages.setupFilter(() => {});
  const [, list, actions] = body.children[0].children;
  return { editor, filter, saved: () => stored, reset: container.children[1].events.click,
    choose(codes) {
      for (const row of list.children) {
        const input = row.children[0];
        input.checked = codes.includes(input.value);
      }
      actions.children[1].events.click();
    }
  };
}

test('discovery and editor start independent of UI language, preserve selection across pages and reset', () => {
  const page = boot();
  assert.deepEqual(page.editor.children.map(option => option.value), ['und', 'mul', 'de', 'en']);
  assert.equal(page.filter.url(), '/api/parties');
  page.choose(['und', 'de']);
  const map = boot(page.saved());
  assert.equal(map.filter.url(), '/api/parties?language=und&language=de');
  assert.equal(map.filter.url('/api/parties/recommended'), '/api/parties/recommended?language=und&language=de');
  map.filter.setEnabled(false);
  assert.equal(map.filter.url(), '/api/parties', 'personal views ignore discovery preferences');
  map.filter.setEnabled(true);
  assert.equal(map.filter.url(), '/api/parties?language=und&language=de');
  map.reset();
  assert.equal(boot(map.saved()).filter.url(), '/api/parties');
});

test('unknown, duplicate or corrupted stored codes never reach the API', () => {
  assert.equal(boot('["en","en","unsupported","de&limit=1"]').filter.url(), '/api/parties?language=en');
  assert.equal(boot('bad json').filter.url(), '/api/parties');
});
