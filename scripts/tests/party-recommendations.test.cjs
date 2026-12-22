const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { englishI18n } = require('../../src/test/js/i18n-test-helper.cjs');

const source = fs.readFileSync('src/main/resources/META-INF/resources/listPartys/listPartys.js', 'utf8');

async function boot(loggedIn) {
  function element() {
    return {
      dataset: {}, events: {}, children: [], classList: { add() {} },
      addEventListener(name, callback) { this.events[name] = callback; },
      appendChild(node) { this.children.push(node); },
      replaceChildren(...nodes) { this.children = nodes; },
      set innerHTML(_) { this.children = []; },
      querySelector() { return this; }
    };
  }
  const elements = {
    partySort: element(), recommendedSort: element(), partiesContainer: element(),
    partyFilter: { ...element(), options: [], selectedOptions: [] }, partySearch: element()
  };
  const document = {
    ...element(), getElementById: id => elements[id], querySelector: () => null, createElement: element
  };
  const calls = [];
  let enabled = true;
  const window = {
    addEventListener() {}, loadPartyCover() {}, partyhubI18n: englishI18n(),
    partyhubFormat: { time: String, date: String, numericDate: String },
    partyLanguages: { setupFilter: () => ({
      url: (path = '/api/parties') => path + (enabled ? '?language=de&language=en' : ''),
      setEnabled(value) { enabled = value; }
    }) },
    authService: {
      isLoggedIn: () => loggedIn, getCurrentUserId: () => loggedIn ? 1 : null,
      async apiCall(url, options) {
        if (url.startsWith('/api/invitations')) return { ok: true, json: async () => [] };
        calls.push([url, options.authRequired]);
        const parties = url.startsWith('/api/parties/recommended')
          ? [{ id: 2, title: 'Zulu', time_start: '2099-12-10', recommendationReason: 'friends' },
             { id: 3, title: 'Alpha', time_start: '2099-12-01', recommendationReason: '<invalid>' }]
          : [{ id: 1, title: 'Mine', hostId: 1 }];
        return { ok: true, json: async () => parties };
      }
    }
  };
  vm.runInNewContext(source, { window, document });
  await document.events.DOMContentLoaded();
  return { calls, elements, cards: () => elements.partiesContainer.children,
    change(id, value) {
      elements[id].value = value;
      return elements[id].events.change();
    }
  };
}

test('guests have no For you option and browse with optional authentication', async () => {
  const page = await boot(false);
  assert.equal(page.elements.recommendedSort.hidden, true);
  assert.equal(page.elements.recommendedSort.disabled, true);
  assert.deepEqual(page.calls, [['/api/parties?language=de&language=en', false]]);
});

test('For you preserves server order and languages, localizes only known reasons, and exits for hosted parties', async () => {
  const page = await boot(true);
  assert.equal(page.elements.recommendedSort.hidden, false);
  await page.change('partySort', 'recommended');
  assert.deepEqual(page.calls.at(-1), ['/api/parties/recommended?language=de&language=en', true]);
  assert.deepEqual(page.cards().map(card => card.dataset.partyId), [2, 3]);
  assert.equal(page.cards()[0].children[0].textContent, 'Friends are going');
  assert.equal(page.cards()[1].children.length, 0);
  await page.change('partyFilter', 'hosted');
  assert.deepEqual(page.calls.at(-1), ['/api/parties', false]);
  assert.equal(page.elements.partySort.value, 'soonest');
  assert.equal(page.elements.recommendedSort.disabled, true);
  assert.deepEqual(page.cards().map(card => card.dataset.partyId), [1]);
});

test('changing back to a regular sort restores the full browsing endpoint', async () => {
  const page = await boot(true);
  await page.change('partySort', 'recommended');
  await page.change('partySort', 'title');
  assert.deepEqual(page.calls.at(-1), ['/api/parties?language=de&language=en', false]);
  assert.deepEqual(page.cards().map(card => card.dataset.partyId), [1]);
});
