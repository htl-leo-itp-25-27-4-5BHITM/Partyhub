// Keycloak login and e-mail templates contain no literal text (keycloak-localization spec, task 7.6).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const theme = path.resolve(__dirname, '../../keycloak/themes/partyhub');

// Brand names and fixed tokens that are not translated.
const ALLOWED = /PartyHub|partyhub:\/\/|Party|Hub/g;
// Attributes whose values are human text; `value` only on submit/button inputs (visible label).
const TEXT_ATTRIBUTES = /\s(alt|title|placeholder|aria-label)\s*=\s*"([^"]*)"/g;
const BUTTON_VALUE = /<input\b(?=[^>]*\btype="(?:submit|button)")[^>]*\bvalue="([^"]*)"/g;

function templates() {
  const dirs = ['login', 'email/html', 'email/text'];
  return dirs.flatMap((dir) => fs.readdirSync(path.join(theme, dir))
    .filter((file) => file.endsWith('.ftl'))
    .map((file) => path.join(dir, file)));
}

/** Removes FreeMarker syntax, interpolations, comments and non-text elements. */
function strip(source) {
  return source
    .replace(/<#--[\s\S]*?-->/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, ' ')
    .replace(/<\/?[#@][^>]*>/g, ' ');
}

/** Literal words left in text nodes and text attributes. */
function literals(source) {
  const html = strip(source);
  const found = [];
  const attributes = [...html.matchAll(TEXT_ATTRIBUTES)].map(([, name, value]) => [name, value])
    .concat([...html.matchAll(BUTTON_VALUE)].map(([, value]) => ['value', value]));
  for (const [name, value] of attributes) {
    if (/\p{L}/u.test(value.replace(ALLOWED, ''))) found.push(`${name}="${value}"`);
  }
  const text = html.replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;|&#\d+;/gi, ' ').replace(ALLOWED, ' ');
  for (const word of text.match(/\p{L}[\p{L}'’-]*/gu) ?? []) found.push(word);
  return found;
}

test('the checker finds literal text and ignores messages, brand names and markup', () => {
  assert.deepEqual(literals('<p>${msg("x")}</p><h1>PartyHub</h1><img alt="" src="a.png">'), []);
  assert.deepEqual(literals('<p class="brand">Party<span>Hub</span></p>'), []);
  assert.deepEqual(literals('<p>Discover &amp; Share</p>'), ['Discover', 'Share']);
  assert.deepEqual(literals('<input placeholder="Name">'), ['placeholder="Name"']);
  assert.deepEqual(literals('<input type="submit" value="Send"><input type="hidden" name="x" value="on">'), ['value="Send"']);
  assert.deepEqual(literals('<#-- a comment --><style>body { color: red; }</style>\n${user.firstName!}'), []);
  assert.deepEqual(literals('<#if realm.password && x>Hello</#if>'), ['Hello']);
});

for (const file of templates()) {
  test(`${file} has no literal text`, () => {
    assert.deepEqual(literals(fs.readFileSync(path.join(theme, file), 'utf8')), []);
  });
}

test('every message key used by our templates exists in English', () => {
  const bundles = {
    login: fs.readFileSync(path.join(theme, 'login/messages/messages_en.properties'), 'utf8'),
    email: fs.readFileSync(path.join(theme, 'email/messages/messages_en.properties'), 'utf8'),
  };
  for (const file of templates()) {
    const source = fs.readFileSync(path.join(theme, file), 'utf8');
    const bundle = bundles[file.startsWith('login') ? 'login' : 'email'];
    for (const [, key] of source.matchAll(/msg\("(partyHub\w+|ph\w+)"/g)) {
      assert.match(bundle, new RegExp(`^${key}=`, 'm'), `${file}: ${key} missing in messages_en.properties`);
    }
  }
});

test('e-mail templates set lang and dir from the recipient locale', () => {
  for (const file of templates().filter((f) => f.startsWith('email/html'))) {
    const source = fs.readFileSync(path.join(theme, file), 'utf8');
    // Keycloak's own `ltr` flag reports ltr for Arabic, so dir comes from the generated partyhubRtl list.
    assert.ok(source.includes(`<html lang="\${locale.toLanguageTag()}" dir="\${((properties.partyhubRtl!'')?split(',')?seq_contains(locale.language))?then('rtl','ltr')}">`), file);
  }
});
