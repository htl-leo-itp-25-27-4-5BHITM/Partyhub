// Translation validator (translation-quality spec). Usage: npm run i18n:check [-- --lang <code>] [-- --json]
//
// Checks app catalogs (i18n/locales/<code>/<namespace>.json) and the Keycloak .properties
// bundles of every registry language against English. Findings for `complete` languages
// fail the run; findings for `incomplete` languages are only reported.
//
// Complete languages are also checked against the glossary (docs/i18n/glossary.json defines the
// terms, docs/i18n/languages/<code>.json holds a language's approved term stems, its forbidden
// form of address and its keys that are rightly identical to English). `--lang <code>` checks one
// language as if it were complete (glossary included) and fails on any of its findings: use it
// while translating.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, WEB, KC_THEME, BASE_KEYS_PATH, readRegistry, kcCode, listFiles, requiredBaseKeys } from './lib.mjs';

const CLDR_ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
// Plural forms other than these may drop {{count}} ("eine Party", Arabic dual), and any
// placeholder that the English form of the same category drops as well.
const COUNT_OPTIONAL = new Set(['zero', 'one', 'two']);
const MARKER = /\b(TODO|FIXME|TBD|XXX)\b|lorem ipsum|\[(MT|machine translat\w*)\]/i;
const JSON_PLACEHOLDER = /\{\{\s*(?:-\s*)?([\w.]+)(?:\s*,[^}]*)?\s*\}\}/g;
// Keycloak uses {0}, the server bundle named {party} placeholders.
const PROPS_PLACEHOLDER = /\{(\w+)(?:,[^}]*)?\}/g;
// Keys the generator writes identically into every bundle (language endonyms).
const GENERATED_PROPERTY = /^locale_/;

/**
 * .properties bundles, each checked against its messages_en.properties. Keycloak names its files
 * with the Keycloak code and `_` (zh_Hans, pt); the server bundle uses the app code (zh-Hans, pt-PT).
 */
const kcBundleFile = lang => `messages_${kcCode(lang).replace('-', '_')}.properties`;
export const PROPERTY_BUNDLES = [
  { name: 'keycloak-login', dir: path.join(KC_THEME, 'login/messages'), file: kcBundleFile, base: 'login' },
  { name: 'keycloak-email', dir: path.join(KC_THEME, 'email/messages'), file: kcBundleFile, base: 'email' },
  { name: 'server', dir: path.join(ROOT, 'src/main/resources/i18n/server'), file: lang => `messages_${lang.code}.properties` },
];

/**
 * `baseKeys` (keycloak/i18n/required-base-keys.json) adds to each Keycloak bundle the built-in keys
 * Keycloak itself does not translate for that language; any other built-in key may be overridden.
 */
export function validate({ registry = readRegistry(), web = WEB, bundles = PROPERTY_BUNDLES, baseKeys = readJson(BASE_KEYS_PATH), strictLang = null } = {}) {
  const findings = [];
  const add = (locale, file, key, message) => findings.push({ locale, file, key, message });
  const allowlist = readJson(path.join(web, 'i18n/untranslated-allowlist.json')) ?? {};
  const allowedValues = new Set(allowlist.values ?? []);
  const languageFile = code => readJson(path.join(ROOT, `docs/i18n/languages/${code}.json`)) ?? {};
  const allowedKeys = locale => new Set([...(allowlist.keys?.[locale] ?? []), ...(languageFile(locale).untranslated ?? [])]);
  const glossary = readJson(path.join(ROOT, 'docs/i18n/glossary.json'));
  const glossaryChecks = new Map(registry.languages
    .filter(l => l.code !== registry.defaultLocale && (l.status === 'complete' || l.code === strictLang))
    .map(l => [l.code, glossaryChecker(l.code, glossary, languageFile(l.code), add)]));
  const checkTerms = (code, file, key, enValue, value) => glossaryChecks.get(code)?.(file, key, enValue, value);

  // Registry status rules.
  for (const lang of registry.languages) {
    if (!['complete', 'incomplete'].includes(lang.status)) add(lang.code, 'registry.json', null, `invalid status "${lang.status}"`);
    if (lang.status === 'complete' && lang.code !== registry.defaultLocale && !(lang.review?.by && lang.review?.date)) {
      add(lang.code, 'registry.json', null, 'complete without a recorded review {by, date}');
    }
  }

  // --- App catalogs ------------------------------------------------------------------------------
  const localesDir = path.join(web, 'i18n/locales');
  const codes = new Set(registry.languages.map(l => l.code));
  if (fs.existsSync(localesDir)) {
    for (const dir of fs.readdirSync(localesDir)) {
      if (!codes.has(dir)) add(dir, `locales/${dir}`, null, 'catalog folder for a language that is not in the registry');
    }
  }
  const sourceDir = path.join(localesDir, registry.defaultLocale);
  const source = {};
  for (const file of jsonFiles(sourceDir)) {
    const ns = path.basename(file, '.json');
    const parsed = parseJson(file, registry.defaultLocale, add);
    if (parsed === undefined) continue;
    source[ns] = flatten(parsed, registry.defaultLocale, `${ns}.json`, add);
    for (const [key, value] of source[ns]) checkValue(registry.defaultLocale, `${ns}.json`, key, value, add);
  }

  for (const lang of registry.languages) {
    if (lang.code === registry.defaultLocale) continue;
    const dir = path.join(localesDir, lang.code);
    // Node versions return the categories in different orders; report them in CLDR order.
    const available = new Intl.PluralRules(lang.code).resolvedOptions().pluralCategories;
    const categories = new Set(CLDR_ORDER.filter(c => available.includes(c)));
    for (const file of jsonFiles(dir)) {
      if (!source[path.basename(file, '.json')]) add(lang.code, path.basename(file), null, 'namespace does not exist in English');
    }
    for (const [ns, en] of Object.entries(source)) {
      const fileName = `${ns}.json`;
      const file = path.join(dir, fileName);
      if (!fs.existsSync(file)) { add(lang.code, fileName, null, 'catalog file missing'); continue; }
      const parsed = parseJson(file, lang.code, add);
      if (parsed === undefined) continue;
      const target = flatten(parsed, lang.code, fileName, add);
      compareCatalog({ code: lang.code, fileName, en, target, categories, allowedValues, allowedKeys: allowedKeys(lang.code), add, checkTerms });
    }
  }

  // --- Properties bundles --------------------------------------------------------------------------
  for (const bundle of bundles) {
    const english = { code: registry.defaultLocale };
    const enFile = path.join(bundle.dir, bundle.file(english));
    if (!fs.existsSync(enFile)) continue;
    const en = parseProperties(fs.readFileSync(enFile, 'utf8'));
    const enRel = `${bundle.name}/${bundle.file(english)}`;
    for (const [key, value] of en) checkValue('en', enRel, key, value, add);
    for (const lang of registry.languages) {
      if (lang.code === registry.defaultLocale) continue;
      const fileName = bundle.file(lang);
      const rel = `${bundle.name}/${fileName}`;
      const file = path.join(bundle.dir, fileName);
      if (!fs.existsSync(file)) { add(lang.code, rel, null, 'bundle file missing'); continue; }
      const target = parseProperties(fs.readFileSync(file, 'utf8'));
      const builtIn = requiredBaseKeys(baseKeys, bundle.base, kcCode(lang)).filter(([key]) => !en.has(key));
      const builtInKeys = new Set(builtIn.map(([key]) => key));
      for (const [key, enValue] of [...en, ...builtIn]) {
        if (!target.has(key)) {
          add(lang.code, rel, key, builtInKeys.has(key) ? 'missing key (Keycloak has no translation)' : 'missing key');
          continue;
        }
        const value = target.get(key);
        if (checkValue(lang.code, rel, key, value, add)) continue;
        comparePlaceholders(lang.code, rel, key, placeholders(enValue, PROPS_PLACEHOLDER), placeholders(value, PROPS_PLACEHOLDER), add);
        if (!GENERATED_PROPERTY.test(key) && isEnglishCopy(value, enValue, key, allowedValues, allowedKeys(lang.code))) {
          add(lang.code, rel, key, 'untranslated (identical to English)');
        }
        if (en.has(key) && !GENERATED_PROPERTY.test(key)) checkTerms(lang.code, rel, key, enValue, value);
      }
      const overridable = new Set(Object.keys(baseKeys?.[bundle.base]?.en ?? {}));
      for (const key of target.keys()) {
        if (!en.has(key) && !overridable.has(key)) add(lang.code, rel, key, 'key does not exist in English');
      }
    }
  }
  return findings;
}

function compareCatalog({ code, fileName, en, target, categories, allowedValues, allowedKeys, add, checkTerms }) {
  // English plural groups: base -> placeholders of its `_other` form.
  const pluralBases = new Map();
  for (const [key, value] of en) {
    const m = key.match(PLURAL_SUFFIX);
    if (m && en.has(key.replace(PLURAL_SUFFIX, '_other'))) {
      const base = key.replace(PLURAL_SUFFIX, '');
      if (!pluralBases.has(base)) pluralBases.set(base, placeholders(en.get(`${base}_other`), JSON_PLACEHOLDER));
    } else if (!target.has(key)) {
      add(code, fileName, key, 'missing key');
    } else {
      compareEntry(key, value, placeholders(value, JSON_PLACEHOLDER), new Set());
    }
  }
  for (const [base, enPlaceholders] of pluralBases) {
    const missing = [...categories].filter(c => !target.has(`${base}_${c}`));
    if (missing.length) add(code, fileName, base, `missing plural categories: ${missing.join(', ')}`);
    for (const c of categories) {
      const key = `${base}_${c}`;
      if (!target.has(key)) continue;
      const optional = new Set();
      if (COUNT_OPTIONAL.has(c)) {
        optional.add('count');
        if (en.has(key)) {
          const own = placeholders(en.get(key), JSON_PLACEHOLDER);
          for (const p of enPlaceholders) if (!own.has(p)) optional.add(p);
        }
      }
      compareEntry(key, en.get(key) ?? en.get(`${base}_other`), enPlaceholders, optional);
    }
  }
  for (const key of target.keys()) {
    const m = key.match(PLURAL_SUFFIX);
    const base = m && key.replace(PLURAL_SUFFIX, '');
    if (m && pluralBases.has(base)) {
      if (!categories.has(m[1])) add(code, fileName, key, `plural category "${m[1]}" does not exist in ${code}`);
    } else if (!en.has(key)) {
      add(code, fileName, key, 'key does not exist in English');
    }
  }

  function compareEntry(key, enValue, enPlaceholders, optional) {
    const value = target.get(key);
    if (typeof enValue !== typeof value) { add(code, fileName, key, 'type differs from English'); return; }
    if (checkValue(code, fileName, key, value, add)) return;
    const expected = new Set(enPlaceholders);
    const actual = placeholders(value, JSON_PLACEHOLDER);
    for (const p of optional) if (!actual.has(p)) expected.delete(p);
    comparePlaceholders(code, fileName, key, expected, actual, add);
    if (isEnglishCopy(value, enValue, key, allowedValues, allowedKeys)) add(code, fileName, key, 'untranslated (identical to English)');
    checkTerms(code, fileName, key, enValue, value);
  }
}

/**
 * Glossary and form of address for one language. A term applies when its English pattern matches
 * the English value; the translation must then contain one of the language's approved stems
 * (case-insensitive). `address.forbidden` is a case-sensitive pattern of the wrong form of address.
 * Keys listed in a term's `ignore` (shared) or the language's `ignore[term]` are exempt.
 */
function glossaryChecker(code, glossary, language, add) {
  const terms = (glossary?.terms ?? []).map(term => ({
    ...term,
    pattern: new RegExp(term.match, 'i'),
    stems: (language.terms?.[term.id] ?? []).map(stem => stem.toLocaleLowerCase(code)),
    ignore: new Set([...(term.ignore ?? []), ...(language.ignore?.[term.id] ?? [])]),
  }));
  const forbidden = language.address?.forbidden ? new RegExp(language.address.forbidden, 'u') : null;
  if (glossary && terms.some(t => !t.stems.length)) {
    add(code, `docs/i18n/languages/${code}.json`, null, `glossary terms without approved stems: ${terms.filter(t => !t.stems.length).map(t => t.id).join(', ')}`);
  }
  return (file, key, enValue, value) => {
    if (typeof value !== 'string' || typeof enValue !== 'string') return;
    const lower = value.toLocaleLowerCase(code);
    // Placeholder names ({{guests}}) are not English text.
    const enText = enValue.replace(JSON_PLACEHOLDER, '').replace(PROPS_PLACEHOLDER, '');
    for (const term of terms) {
      if (!term.stems.length || term.ignore.has(key) || !term.pattern.test(enText)) continue;
      if (!term.stems.some(stem => lower.includes(stem))) {
        add(code, file, key, `glossary: "${term.id}" must use ${term.stems.map(s => `"${s}"`).join(' or ')}`);
      }
    }
    const wrong = forbidden && value.match(forbidden);
    if (wrong) add(code, file, key, `form of address: "${wrong[0]}" (${language.address.form} required)`);
  };
}

/** Empty values and placeholder markers. Returns true when the value is unusable. */
function checkValue(code, file, key, value, add) {
  if (typeof value !== 'string' || !value.trim()) { add(code, file, key, 'empty value'); return true; }
  if (MARKER.test(value)) { add(code, file, key, 'placeholder marker (TODO/FIXME/TBD/XXX/lorem ipsum/machine marker)'); return true; }
  return false;
}

function comparePlaceholders(code, file, key, expected, actual, add) {
  const missing = [...expected].filter(p => !actual.has(p));
  const extra = [...actual].filter(p => !expected.has(p));
  if (missing.length) add(code, file, key, `missing placeholder ${missing.map(wrap(file)).join(', ')}`);
  if (extra.length) add(code, file, key, `unknown placeholder ${extra.map(wrap(file)).join(', ')}`);
}
const wrap = file => p => (file.endsWith('.properties') ? `{${p}}` : `{{${p}}}`);

function isEnglishCopy(value, enValue, key, allowedValues, allowedKeys) {
  if (value !== enValue || allowedKeys.has(key) || allowedValues.has(value)) return false;
  // Values without letters (numbers, symbols, bare placeholders) are language-neutral.
  const letters = value.replace(JSON_PLACEHOLDER, '').replace(PROPS_PLACEHOLDER, '');
  return /\p{L}/u.test(letters);
}

function placeholders(value, pattern) {
  return new Set(typeof value === 'string' ? [...value.matchAll(pattern)].map(m => m[1]) : []);
}

/** Flattens nested catalogs to dotted keys; arrays and non-string leaves are structural errors. */
function flatten(object, code, file, add, prefix = '', out = new Map()) {
  for (const [key, value] of Object.entries(object)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) flatten(value, code, file, add, full, out);
    else if (typeof value === 'string') out.set(full, value);
    else { add(code, file, full, 'value must be a string or an object'); out.set(full, value); }
  }
  return out;
}

function parseJson(file, code, add) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    add(code, path.basename(file), null, 'catalog must be a JSON object');
  } catch (error) {
    add(code, path.basename(file), null, `invalid JSON: ${error.message}`);
  }
  return undefined;
}

function readJson(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

const jsonFiles = dir => listFiles(dir).filter(f => f.endsWith('.json') && path.dirname(f) === dir).sort();

/** Minimal java.util.Properties reader: comments, `=`/`:` separators, continuations, \uXXXX. */
export function parseProperties(text) {
  const out = new Map();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/^\s+/, '');
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    while (/(^|[^\\])(\\\\)*\\$/.test(line) && i + 1 < lines.length) {
      line = line.slice(0, -1) + lines[++i].replace(/^\s+/, '');
    }
    const m = line.match(/^((?:\\.|[^=:\s\\])+)\s*[=:\s]\s*(.*)$/) ?? [null, line, ''];
    out.set(unescape(m[1]), unescape(m[2]));
  }
  return out;
}
const unescape = s => s.replace(/\\u([0-9a-fA-F]{4})|\\(.)/g, (_, hex, ch) =>
  hex ? String.fromCharCode(parseInt(hex, 16)) : ({ t: '\t', n: '\n', r: '\r', f: '\f' }[ch] ?? ch));

// --- CLI -----------------------------------------------------------------------------------------------
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const registry = readRegistry();
  const langIndex = process.argv.indexOf('--lang');
  const strictLang = langIndex > 0 ? process.argv[langIndex + 1] : null;
  if (strictLang && !registry.languages.some(l => l.code === strictLang)) {
    console.error(`Unknown language "${strictLang}".`);
    process.exit(2);
  }
  const status = new Map(registry.languages.map(l => [l.code, strictLang && l.code === strictLang ? 'complete' : l.status]));
  let findings = validate({ registry, strictLang });
  if (strictLang) findings = findings.filter(f => f.locale === strictLang);
  const blockingCount = findings.filter(f => status.get(f.locale) !== 'incomplete').length;
  if (process.argv.includes('--json')) {
    // exitCode, not exit(): exit() can cut off piped output larger than the pipe buffer.
    console.log(JSON.stringify(findings.map(f => ({ ...f, blocking: status.get(f.locale) !== 'incomplete' })), null, 2));
    process.exitCode = blockingCount ? 1 : 0;
  } else {
    report(findings, status);
  }
}

function report(findings, status) {
  const byLocale = Map.groupBy(findings, f => f.locale);
  let failing = 0;
  for (const [locale, list] of byLocale) {
    const blocking = status.get(locale) === 'complete' || !status.has(locale);
    if (blocking) failing += list.length;
    console.log(`\n${blocking ? 'FAIL' : 'report'} ${locale} (${status.get(locale) ?? 'not registered'}): ${list.length} finding(s)`);
    for (const f of list.slice(0, blocking ? Infinity : 5)) {
      console.log(`  ${f.file}${f.key ? `  ${f.key}` : ''}: ${f.message}`);
    }
    if (!blocking && list.length > 5) console.log(`  ... ${list.length - 5} more (npm run i18n:check -- --json)`);
  }
  console.log(failing
    ? `\ni18n:check failed: ${failing} finding(s) in complete languages.`
    : `\ni18n:check passed${findings.length ? ` (${findings.length} finding(s) in incomplete languages reported)` : ''}.`);
  process.exitCode = failing ? 1 : 0;
}
