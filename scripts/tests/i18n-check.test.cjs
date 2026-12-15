const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const script = path.resolve(__dirname, '../i18n/check.mjs');
const WEB = 'src/main/resources/META-INF/resources';
const LOGIN = 'keycloak/themes/partyhub/login/messages';

const EN = {
  settings: { title: 'Settings', language: { searchHint: 'Search languages' } },
  party: { card: { guests_one: '{{count}} guest', guests_other: '{{count}} guests', host: 'Hosted by {{name}}' } },
  inbox: { stats: '{{guests}} · {{hosts}}', requests_one: 'Your open request will be accepted', requests_other: 'Your {{amount}} open requests will be accepted' },
  brand: 'PartyHub',
  separator: '·',
};
const KC_EN = 'phRuleLength=At least 8 characters\nwelcome=Hello {0}\nlocale_en=English\n';

/**
 * Builds a temporary repo with a registry, catalogs and Keycloak bundles.
 * `langs` maps code -> { status, catalog?, kc?, raw? }.
 */
function fixture(langs, { allowlist, baseKeys, glossary, languageFiles = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-i18n-check-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  const languages = [{ code: 'en', status: 'complete', dir: 'ltr' }];
  write(`${WEB}/i18n/locales/en/common.json`, JSON.stringify(EN));
  write(`${LOGIN}/messages_en.properties`, KC_EN);
  for (const [code, { status = 'complete', catalog, raw, kc, keycloak }] of Object.entries(langs)) {
    languages.push({ code, status, dir: 'ltr', keycloak, review: { by: 'test', date: '2026-12-13' } });
    if (raw !== undefined) write(`${WEB}/i18n/locales/${code}/common.json`, raw);
    else if (catalog) write(`${WEB}/i18n/locales/${code}/common.json`, JSON.stringify(catalog));
    if (kc !== undefined) write(`${LOGIN}/messages_${(keycloak || code).replace('-', '_')}.properties`, kc);
  }
  write(`${WEB}/i18n/registry.json`, JSON.stringify({ defaultLocale: 'en', languages }));
  if (allowlist) write(`${WEB}/i18n/untranslated-allowlist.json`, JSON.stringify(allowlist));
  if (baseKeys) write('keycloak/i18n/required-base-keys.json', JSON.stringify(baseKeys));
  if (glossary) write('docs/i18n/glossary.json', JSON.stringify(glossary));
  for (const [code, file] of Object.entries(languageFiles)) write(`docs/i18n/languages/${code}.json`, JSON.stringify(file));
  return root;
}

function check(langs, options, args = []) {
  const root = fixture(langs, options);
  try {
    const result = spawnSync(process.execPath, [script, '--json', ...args],
      { env: { ...process.env, PARTYHUB_I18N_ROOT: root }, encoding: 'utf8' });
    return { status: result.status, findings: JSON.parse(result.stdout), stderr: result.stderr };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const de = (overrides = {}) => structuredClone({
  settings: { title: 'Einstellungen', language: { searchHint: 'Sprachen suchen' } },
  party: { card: { guests_one: '{{count}} Gast', guests_other: '{{count}} Gäste', host: 'Veranstaltet von {{name}}' } },
  inbox: { stats: '{{guests}} · {{hosts}}', requests_one: 'Deine offene Anfrage wird angenommen', requests_other: 'Deine {{amount}} offenen Anfragen werden angenommen' },
  brand: 'PartyHub',
  separator: '·',
  ...overrides,
});
const KC_DE = 'phRuleLength=Mindestens 8 Zeichen\nwelcome=Hallo {0}\nlocale_en=English\n';
const messages = r => r.findings.map(f => `${f.locale} ${f.key ?? ''}: ${f.message}`);

test('a correct translation passes (brand names allowlisted, symbols ignored)', () => {
  const r = check({ de: { catalog: de(), kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  assert.equal(r.status, 0, messages(r).join('\n'));
  assert.deepEqual(r.findings, []);
});

test('invalid JSON fails', () => {
  const r = check({ de: { raw: '{"settings": ', kc: KC_DE } });
  assert.equal(r.status, 1);
  assert.match(messages(r).join('\n'), /invalid JSON/);
});

test('missing, extra and structurally different keys fail', () => {
  const catalog = de({ extra: 'Neu', settings: 'flach' });
  const r = check({ de: { catalog, kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  const out = messages(r).join('\n');
  assert.equal(r.status, 1);
  assert.match(out, /settings\.title: missing key/);
  assert.match(out, /extra: key does not exist in English/);
  assert.match(out, /de settings: key does not exist in English/);
});

test('empty and whitespace values fail', () => {
  const catalog = de();
  catalog.settings.title = '   ';
  const r = check({ de: { catalog, kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  assert.match(messages(r).join('\n'), /settings\.title: empty value/);
});

test('a dropped placeholder fails and names file, key and placeholder', () => {
  const catalog = de();
  catalog.party.card.host = 'Veranstaltet von jemandem';
  catalog.party.card.guests_other = 'Gäste';
  const r = check({ de: { catalog, kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  assert.equal(r.status, 1);
  const host = r.findings.find(f => f.key === 'party.card.host');
  assert.equal(host.file, 'common.json');
  assert.match(host.message, /missing placeholder \{\{name\}\}/);
  assert.ok(r.findings.find(f => f.key === 'party.card.guests_other' && /\{\{count\}\}/.test(f.message)));
});

test('the one form may omit {{count}}, unknown placeholders fail', () => {
  const catalog = de();
  catalog.party.card.guests_one = 'ein Gast';
  catalog.settings.title = 'Einstellungen {{user}}';
  const r = check({ de: { catalog, kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  assert.deepEqual(messages(r), ['de settings.title: unknown placeholder {{user}}']);
});

test('the one form may omit a placeholder that the English one form omits too', () => {
  const catalog = de();
  catalog.inbox.requests_other = 'Deine offenen Anfragen werden angenommen';
  const r = check({ de: { catalog, kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  assert.deepEqual(messages(r), ['de inbox.requests_other: missing placeholder {{amount}}']);
});

test('an incomplete Arabic plural lists the missing CLDR categories', () => {
  const ar = de();
  ar.party.card = { guests_one: 'ضيف واحد', guests_other: '{{count}} ضيف', host: 'المضيف {{name}}' };
  ar.settings = { title: 'الإعدادات', language: { searchHint: 'ابحث' } };
  const r = check({ ar: { catalog: ar, kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  assert.equal(r.status, 1);
  const plural = r.findings.find(f => f.key === 'party.card.guests');
  assert.equal(plural.message, 'missing plural categories: zero, two, few, many');
});

test('a plural category the language does not have is reported', () => {
  const catalog = de();
  catalog.party.card.guests_few = '{{count}} Gäste';
  const r = check({ de: { catalog, kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  assert.match(messages(r).join('\n'), /guests_few: plural category "few" does not exist in de/);
});

test('an English copy is reported as untranslated unless allowlisted', () => {
  const sv = de();
  sv.settings = { title: 'Settings', language: { searchHint: 'Sök språk' } };
  sv.party.card = { guests_one: '{{count}} gäst', guests_other: '{{count}} gäster', host: 'Värd: {{name}}' };
  const r = check({ sv: { catalog: sv, kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  assert.deepEqual(messages(r), ['sv settings.title: untranslated (identical to English)']);
  const allowed = check({ sv: { catalog: sv, kc: KC_DE } },
    { allowlist: { values: ['PartyHub'], keys: { sv: ['settings.title'] } } });
  assert.deepEqual(allowed.findings, []);
});

test('TODO markers fail for complete languages and are only reported for incomplete ones', () => {
  const catalog = de();
  catalog.settings.title = 'TODO translate';
  const complete = check({ de: { catalog, kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  assert.equal(complete.status, 1);
  assert.match(messages(complete).join('\n'), /settings\.title: placeholder marker/);
  const incomplete = check({ de: { status: 'incomplete', catalog, kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  assert.equal(incomplete.status, 0);
  assert.equal(incomplete.findings.length, 1);
  assert.equal(incomplete.findings[0].blocking, false);
});

test('a work-in-progress language with missing keys passes and is reported', () => {
  const r = check({ hi: { status: 'incomplete', catalog: { brand: 'PartyHub' } } }, { allowlist: { values: ['PartyHub'] } });
  assert.equal(r.status, 0);
  assert.ok(r.findings.length > 0);
  assert.ok(r.findings.every(f => f.blocking === false));
});

test('a Keycloak bundle missing a key fails', () => {
  const r = check({ fr: { catalog: de(), kc: 'welcome=Bonjour {0}\nlocale_en=English\n' } }, { allowlist: { values: ['PartyHub'] } });
  assert.equal(r.status, 1);
  assert.ok(r.findings.find(f => f.file === 'keycloak-login/messages_fr.properties' && f.key === 'phRuleLength'
    && f.message === 'missing key'));
});

test('Keycloak {0} placeholders must match, generated locale_* labels are exempt', () => {
  const r = check({ de: { catalog: de(), kc: 'phRuleLength=Mindestens 8 Zeichen\nwelcome=Hallo\nlocale_en=English\n' } },
    { allowlist: { values: ['PartyHub'] } });
  assert.deepEqual(messages(r), ['de welcome: missing placeholder {0}']);
});

test('Keycloak bundles use the registry Keycloak code with Java naming', () => {
  const zh = { catalog: { ...de(), settings: { title: '设置', language: { searchHint: '搜索语言' } } }, keycloak: 'zh-CN',
    kc: 'phRuleLength=至少 8 个字符\nwelcome=你好 {0}\nlocale_en=English\n' };
  zh.catalog.party = { card: { guests_other: '{{count}} 位客人', host: '主办人 {{name}}' } };
  zh.catalog.inbox = { stats: '{{guests}} · {{hosts}}', requests_other: '你的 {{amount}} 个请求将被接受' };
  const r = check({ 'zh-Hans': zh }, { allowlist: { values: ['PartyHub'] } });
  assert.deepEqual(messages(r), []);
});

// Keycloak built-in keys: `hi` is not shipped at all, `fi` lacks one key.
const BASE_KEYS = {
  login: {
    en: { doLogIn: 'Sign In', invalidUserMessage: 'Invalid username or password.', loginTitle: 'Sign in to {0}' },
    missing: { hi: '*', fi: ['invalidUserMessage'] },
  },
  email: { en: {}, missing: {} },
};
const KC_HI = 'phRuleLength=कम से कम 8 अक्षर\nwelcome=नमस्ते {0}\nlocale_en=English\n';

test('a language Keycloak does not ship must translate every built-in key', () => {
  const options = { allowlist: { values: ['PartyHub'] }, baseKeys: BASE_KEYS };
  const missing = check({ hi: { catalog: de(), kc: KC_HI } }, options);
  assert.equal(missing.status, 1);
  assert.deepEqual(missing.findings.filter(f => f.message === 'missing key (Keycloak has no translation)').map(f => f.key).sort(),
    ['doLogIn', 'invalidUserMessage', 'loginTitle']);
  const translated = check({ hi: { catalog: de(), kc: `${KC_HI}doLogIn=साइन इन करें\ninvalidUserMessage=अमान्य उपयोगकर्ता नाम या पासवर्ड।\nloginTitle={0} में साइन इन करें\n` } }, options);
  assert.deepEqual(messages(translated), []);
  const placeholder = check({ hi: { catalog: de(), kc: `${KC_HI}doLogIn=साइन इन करें\ninvalidUserMessage=अमान्य\nloginTitle=साइन इन करें\n` } }, options);
  assert.deepEqual(messages(placeholder), ['hi loginTitle: missing placeholder {0}']);
});

test('a partially shipped language translates only its gaps and may override other built-in keys', () => {
  const kc = 'phRuleLength=Vähintään 8 merkkiä\nwelcome=Hei {0}\nlocale_en=English\n';
  const options = { allowlist: { values: ['PartyHub'] }, baseKeys: BASE_KEYS };
  const gap = check({ fi: { catalog: de(), kc } }, options);
  assert.deepEqual(gap.findings.filter(f => f.locale === 'fi').map(f => `${f.key}: ${f.message}`),
    ['invalidUserMessage: missing key (Keycloak has no translation)']);
  const filled = check({ fi: { catalog: de(), kc: `${kc}invalidUserMessage=Virheellinen käyttäjätunnus tai salasana.\ndoLogIn=Kirjaudu\n` } }, options);
  assert.deepEqual(messages(filled), []);
});

test('the server bundle uses app codes and named placeholders', () => {
  const root = fixture({ 'pt-PT': { catalog: de(), keycloak: 'pt', kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  try {
    const server = path.join(root, 'src/main/resources/i18n/server');
    fs.mkdirSync(server, { recursive: true });
    fs.writeFileSync(path.join(server, 'messages_en.properties'), 'mail.partyDeleted.body=The party "{party}" was deleted.\n');
    fs.writeFileSync(path.join(server, 'messages_pt-PT.properties'), 'mail.partyDeleted.body=A festa foi apagada.\n');
    const r = spawnSync(process.execPath, [script, '--json'], { env: { ...process.env, PARTYHUB_I18N_ROOT: root }, encoding: 'utf8' });
    const findings = JSON.parse(r.stdout);
    assert.equal(r.status, 1);
    assert.deepEqual(findings.filter(f => f.file.startsWith('server/')).map(f => `${f.file} ${f.key}: ${f.message}`),
      ['server/messages_pt-PT.properties mail.partyDeleted.body: missing placeholder {party}']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a complete language without a recorded review fails', () => {
  const root = fixture({ de: { catalog: de(), kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  try {
    const file = path.join(root, WEB, 'i18n/registry.json');
    const registry = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete registry.languages[1].review;
    fs.writeFileSync(file, JSON.stringify(registry));
    const r = spawnSync(process.execPath, [script, '--json'], { env: { ...process.env, PARTYHUB_I18N_ROOT: root }, encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /complete without a recorded review/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('catalog folders for unregistered languages fail', () => {
  const root = fixture({ de: { catalog: de(), kc: KC_DE } }, { allowlist: { values: ['PartyHub'] } });
  try {
    fs.mkdirSync(path.join(root, WEB, 'i18n/locales/xx'));
    const r = spawnSync(process.execPath, [script, '--json'], { env: { ...process.env, PARTYHUB_I18N_ROOT: root }, encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /not in the registry/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const GLOSSARY = { terms: [{ id: 'host', match: '\\bhost(s|ed|ing)?\\b' }, { id: 'guest', match: '\\bguests?\\b', ignore: ['settings.title'] }] };
const DE_TERMS = { address: { form: 'du', forbidden: '(?<![\\p{L}\\p{M}])(Sie|Ihr|Ihre)(?![\\p{L}\\p{M}])' }, terms: { host: ['gastgeb', 'veranstalt'], guest: ['gast', 'gäste'] } };

test('glossary terms and the form of address are enforced for complete languages', () => {
  const options = { allowlist: { values: ['PartyHub'] }, glossary: GLOSSARY, languageFiles: { de: DE_TERMS } };
  assert.deepEqual(check({ de: { catalog: de(), kc: KC_DE } }, options).findings, []);
  const wrong = de({ party: { card: { guests_one: '{{count}} Besucher', guests_other: '{{count}} Gäste', host: 'Organisiert von {{name}}' } } });
  const r = check({ de: { catalog: wrong, kc: KC_DE } }, options);
  assert.equal(r.status, 1);
  assert.deepEqual(messages(r).sort(), [
    'de party.card.guests_one: glossary: "guest" must use "gast" or "gäste"',
    'de party.card.host: glossary: "host" must use "gastgeb" or "veranstalt"',
  ]);
  const formal = de({ settings: { title: 'Ihre Einstellungen', language: { searchHint: 'Sprachen suchen' } } });
  assert.deepEqual(messages(check({ de: { catalog: formal, kc: KC_DE } }, options)), ['de settings.title: form of address: "Ihre" (du required)']);
});

test('placeholder names in the English text do not trigger glossary terms', () => {
  const options = { allowlist: { values: ['PartyHub'] }, glossary: GLOSSARY, languageFiles: { de: DE_TERMS } };
  // inbox.stats is '{{guests}} · {{hosts}}' in both languages: no "guest" or "host" finding.
  assert.deepEqual(check({ de: { catalog: de(), kc: KC_DE } }, options).findings, []);
});

test('glossary findings of an incomplete language are not checked; --lang checks it as complete', () => {
  const wrong = de({ party: { card: { guests_one: '{{count}} Gast', guests_other: '{{count}} Gäste', host: 'Organisiert von {{name}}' } } });
  const options = { allowlist: { values: ['PartyHub'] }, glossary: GLOSSARY, languageFiles: { de: DE_TERMS } };
  const langs = { de: { status: 'incomplete', catalog: wrong, kc: KC_DE }, fr: { status: 'incomplete' } };
  const relaxed = check(langs, options);
  assert.equal(relaxed.status, 0);
  assert.ok(!messages(relaxed).some(m => m.includes('glossary')));
  const strict = check(langs, options, ['--lang', 'de']);
  assert.equal(strict.status, 1);
  assert.deepEqual(messages(strict), ['de party.card.host: glossary: "host" must use "gastgeb" or "veranstalt"']);
});

test('a language file may allowlist keys that are rightly identical to English', () => {
  const same = de({ settings: { title: 'Settings', language: { searchHint: 'Sprachen suchen' } } });
  const options = { allowlist: { values: ['PartyHub'] } };
  assert.match(messages(check({ de: { catalog: same, kc: KC_DE } }, options)).join(), /untranslated/);
  const allowed = check({ de: { catalog: same, kc: KC_DE } }, { ...options, languageFiles: { de: { untranslated: ['settings.title'] } } });
  assert.deepEqual(allowed.findings, []);
});
