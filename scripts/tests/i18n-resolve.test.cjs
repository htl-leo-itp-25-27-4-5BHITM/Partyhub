const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const { resolveLocale } = require(path.join(root, 'src/main/resources/META-INF/resources/i18n/resolve.js'));
const real = require(path.join(root, 'src/main/resources/META-INF/resources/i18n/registry.json'));

// The real registry with every language complete except ja, as in the spec scenarios.
const registry = {
  ...real,
  languages: real.languages.map(l => ({ ...l, status: l.code === 'ja' ? 'incomplete' : 'complete' })),
};
const browser = (navigatorLanguages, extra = {}) => resolveLocale({ navigatorLanguages, registry, ...extra });

test('Austrian German browser: German texts, Austrian region', () => {
  assert.deepEqual(browser(['de-AT']), { locale: 'de', source: 'browser', formatRegion: 'AT', dir: 'ltr' });
});

test('French browser', () => {
  assert.equal(browser(['fr-FR']).locale, 'fr');
});

test('second preference applies when the first is incomplete', () => {
  assert.equal(browser(['ja-JP', 'fr']).locale, 'fr');
});

test('nothing matches: English', () => {
  assert.deepEqual(browser(['ja-JP']), { locale: 'en', source: 'default', formatRegion: null, dir: 'ltr' });
});

test('a saved selection beats the browser', () => {
  assert.equal(browser(['de'], { guest: 'it' }).locale, 'it');
  assert.equal(browser(['de'], { explicit: 'it', account: 'fr', guest: 'es' }).source, 'explicit');
  assert.equal(browser(['de'], { account: 'fr', guest: 'es' }).locale, 'fr');
});

test('base language mapping', () => {
  assert.equal(browser(['pt-BR']).locale, 'pt-PT');
  assert.equal(browser(['pt-BR']).formatRegion, 'BR');
  assert.equal(browser(['zh-CN']).locale, 'zh-Hans');
  assert.equal(browser(['zh']).locale, 'zh-Hans');
  assert.equal(browser(['nn']).locale, 'nb');
  assert.equal(browser(['no']).locale, 'nb');
  assert.equal(browser(['en-GB']).locale, 'en');
  assert.equal(browser(['en-GB']).formatRegion, 'GB');
});

test('right-to-left languages report rtl', () => {
  assert.equal(browser(['he-IL']).dir, 'rtl');
  assert.equal(browser(['ar']).dir, 'rtl');
});

test('invalid, unknown and incomplete stored values are ignored', () => {
  for (const bad of ['../../admin', 'xx', 'ja', '', null, 42, '<script>', 'de-AT']) {
    const result = browser(['fr'], { guest: bad, account: bad });
    assert.equal(result.locale, 'fr', String(bad));
    assert.equal(result.source, 'browser', String(bad));
  }
});

test('invalid browser tags are skipped', () => {
  assert.equal(browser(['../../admin', 'not a tag', 'es-MX']).locale, 'es');
});

test('stored codes are matched case-insensitively after canonicalization', () => {
  assert.equal(browser([], { guest: 'ZH-hans' }).locale, 'zh-Hans');
});

test('incomplete languages are never chosen, English is the default', () => {
  const onlyEnglish = { ...real, languages: real.languages.map(l => ({ ...l, status: l.code === 'en' ? 'complete' : 'incomplete' })) };
  assert.equal(resolveLocale({ navigatorLanguages: ['de-AT'], registry: onlyEnglish, guest: 'de' }).locale, 'en');
});

test('the region only comes from a browser tag of the same language', () => {
  assert.equal(browser(['en-US', 'de-AT'], { guest: 'de' }).formatRegion, 'AT');
  assert.equal(browser(['en-US'], { guest: 'de' }).formatRegion, null);
});

test('a single navigator.language string is accepted', () => {
  assert.equal(browser('sv-SE').locale, 'sv');
});
