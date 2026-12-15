const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const registry = JSON.parse(fs.readFileSync(
  path.join(root, 'src/main/resources/META-INF/resources/i18n/registry.json'), 'utf8'));
const languages = registry.languages;

const TARGET = ['en', 'de', 'fr', 'es', 'it', 'pt-PT', 'nl', 'pl', 'cs', 'sk', 'sl', 'hr', 'hu', 'ro', 'bg', 'el',
  'tr', 'uk', 'ru', 'ar', 'he', 'zh-Hans', 'ja', 'ko', 'hi', 'sv', 'da', 'nb', 'fi'];

test('registry contains exactly the target languages', () => {
  assert.deepEqual(languages.map(l => l.code).sort(), [...TARGET].sort());
});

test('codes are canonical BCP-47 and unique', () => {
  const seen = new Set();
  for (const { code, keycloak, aliases = [] } of languages) {
    assert.deepEqual(Intl.getCanonicalLocales(code), [code], code);
    if (keycloak) assert.deepEqual(Intl.getCanonicalLocales(keycloak), [keycloak], keycloak);
    for (const alias of aliases) assert.deepEqual(Intl.getCanonicalLocales(alias), [alias], alias);
    assert.ok(!seen.has(code), `duplicate ${code}`);
    seen.add(code);
  }
});

test('aliases and Keycloak codes do not collide with other entries', () => {
  const codes = new Set(languages.map(l => l.code));
  const aliases = languages.flatMap(l => l.aliases || []);
  assert.equal(new Set(aliases).size, aliases.length, 'alias used twice');
  for (const alias of aliases) assert.ok(!codes.has(alias), `alias ${alias} shadows a code`);
  const kc = languages.map(l => l.keycloak || l.code);
  assert.equal(new Set(kc).size, kc.length, 'Keycloak code used twice');
});

test('entries have the required fields', () => {
  for (const l of languages) {
    assert.ok(l.endonym && l.englishName, l.code);
    assert.match(l.flag, /^[a-z]{2}$/, l.code);
    assert.ok(['ltr', 'rtl'].includes(l.dir), l.code);
    assert.ok(['complete', 'incomplete'].includes(l.status), l.code);
    if (l.status === 'complete' && l.code !== 'en') {
      assert.ok(l.review && l.review.by && /^\d{4}-\d{2}-\d{2}$/.test(l.review.date), `${l.code} needs a review`);
    }
  }
});

test('exactly ar and he are right-to-left', () => {
  assert.deepEqual(languages.filter(l => l.dir === 'rtl').map(l => l.code).sort(), ['ar', 'he']);
});

test('English is the complete default', () => {
  assert.equal(registry.defaultLocale, 'en');
  assert.equal(languages.find(l => l.code === 'en').status, 'complete');
});
