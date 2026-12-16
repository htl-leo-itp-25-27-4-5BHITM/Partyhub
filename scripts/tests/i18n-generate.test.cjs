const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const script = path.join(root, 'scripts/i18n/generate.mjs');
const web = 'src/main/resources/META-INF/resources';

/** Copies the generator's inputs and outputs into a temporary repo root. */
function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-i18n-gen-'));
  for (const rel of [`${web}/i18n`, `${web}/vendor`, `${web}/format.js`, 'keycloak/themes/partyhub/login/theme.properties',
    'keycloak/themes/partyhub/email/theme.properties', 'keycloak/themes/partyhub/login/messages',
    'keycloak/themes/partyhub/login/resources/flags', 'keycloak/realm-dev.json', 'keycloak/realm-staging.json',
    'scripts/keycloak-configure-i18n.sh']) {
    fs.cpSync(path.join(root, rel), path.join(dir, rel), { recursive: true });
  }
  return dir;
}

const run = (dir, ...args) => spawnSync(process.execPath, [script, ...args],
  { env: { ...process.env, PARTYHUB_I18N_ROOT: dir }, encoding: 'utf8' });

test('the committed generated files match the registry', () => {
  const result = run(root, '--check');
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('a registry change without regeneration fails --check, regeneration fixes it', () => {
  const dir = fixture();
  try {
    const registryFile = path.join(dir, web, 'i18n/registry.json');
    const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8'));
    // Start from English only, whatever the real registry has completed.
    for (const l of registry.languages) if (l.code !== 'en') { l.status = 'incomplete'; delete l.review; }
    Object.assign(registry.languages.find(l => l.code === 'pt-PT'),
      { status: 'complete', review: { by: 'test', date: '2026-12-13' } });
    fs.writeFileSync(registryFile, JSON.stringify(registry, null, 2));

    const stale = run(dir, '--check');
    assert.equal(stale.status, 1);
    assert.match(stale.stdout, /realm-dev\.json/);
    assert.match(stale.stdout, /login\/theme\.properties/);
    assert.match(stale.stdout, /keycloak-configure-i18n\.sh/);

    assert.equal(run(dir).status, 0);
    assert.equal(run(dir, '--check').status, 0);
    const realm = JSON.parse(fs.readFileSync(path.join(dir, 'keycloak/realm-staging.json'), 'utf8'));
    assert.deepEqual(realm.supportedLocales, ['en', 'pt'], 'pt-PT uses its Keycloak code');
    const props = fs.readFileSync(path.join(dir, 'keycloak/themes/partyhub/login/theme.properties'), 'utf8');
    assert.match(props, /^locales=en,pt$/m);
    const configure = fs.readFileSync(path.join(dir, 'scripts/keycloak-configure-i18n.sh'), 'utf8');
    assert.match(configure, /^SUPPORTED_LOCALES="en,pt"$/m);
    assert.match(configure, /^DEFAULT_LOCALE="en"$/m);
    assert.match(configure, /^set -euo pipefail\n\n# BEGIN generated/m, 'block stays near the top');
    assert.match(fs.readFileSync(path.join(dir, web, 'i18n/boot.generated.js'), 'utf8'),
      /"code": "pt-PT",[\s\S]*?"keycloak": "pt"/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('hand-written lines outside the generated block are kept', () => {
  const dir = fixture();
  try {
    const props = path.join(dir, 'keycloak/themes/partyhub/login/theme.properties');
    fs.appendFileSync(props, 'custom=kept\n');
    assert.equal(run(dir).status, 0);
    const text = fs.readFileSync(props, 'utf8');
    assert.match(text, /^parent=base$/m);
    assert.match(text, /^custom=kept$/m);
    assert.equal(text.match(/BEGIN generated/g).length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
