const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('src/main/resources/META-INF/resources/advancedPartyInfos/advancedPartyInfos.js', 'utf8');

function openPreview(visibility, navigator = {}) {
  const elements = {};
  const getElementById = id => elements[id] ??= {
    hidden: true,
    showModal() { this.hidden = false; },
    focus() {},
    select() { this.selected = true; },
  };
  getElementById('party-time').textContent = 'Saturday 20:00';
  const context = vm.createContext({
    document: { getElementById, addEventListener() {} },
    window: { location: { origin: 'https://partyhub.example' }, partyhubI18n: { t: key => key, language: () => "de" } },
    navigator, URL,
  });
  vm.runInContext(source, context);
  context.setupPartySharing({ id: 8, title: '<Danube Disco>', visibility });
  elements.sharePartyBtn.onclick();
  return elements;
}

test('public preview supports copying without native share', async () => {
  let copied;
  const ui = openPreview('PUBLIC', { clipboard: { writeText(text) { copied = text; } } });
  assert.equal(ui.sharePartyDialog.hidden, false);
  assert.equal(ui.sharePartyNative.hidden, true);
  assert.equal(ui.sharePartyPoster.src, '/og/party/8.jpg');
  assert.equal(ui.sharePartyTitle.textContent, '<Danube Disco>');
  assert.equal(ui.sharePartySummary.textContent, 'Saturday 20:00');
  await ui.sharePartyCopy.onclick();
  assert.equal(copied, 'https://partyhub.example/p/8?lang=de');
  assert.equal(ui.sharePartyFeedback.textContent, 'party.share.copied');
});

test('private or unknown visibility never sends party details to native share', async () => {
  for (const visibility of ['PRIVATE', undefined]) {
    let payload;
    const ui = openPreview(visibility, { share(data) { payload = data; } });
    assert.equal(ui.sharePartyNative.hidden, false);
    assert.equal(ui.sharePartyPoster.src, '/og/invite.jpg');
    assert.equal(ui.sharePartySummary.textContent, 'party.share.privateHint');
    await ui.sharePartyNative.onclick();
    assert.deepEqual({ ...payload }, {
      url: 'https://partyhub.example/invite?lang=de#8', title: 'party.details.privateParty',
    });
  }
});

test('cancel is silent and missing clipboard leaves a selectable URL', async () => {
  const ui = openPreview('PUBLIC', { share() { throw new DOMException('cancelled', 'AbortError'); } });
  await ui.sharePartyNative.onclick();
  assert.equal(ui.sharePartyFeedback.textContent, '');
  await ui.sharePartyCopy.onclick();
  assert.equal(ui.sharePartyLink.selected, true);
  assert.equal(ui.sharePartyFeedback.textContent, 'party.share.copyFailed');
});
