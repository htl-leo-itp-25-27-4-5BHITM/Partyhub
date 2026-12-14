// Extracts Keycloak's built-in login and e-mail message keys (keycloak-localization spec, task 7.6).
// Usage: npm run i18n:keycloak-keys [-- --jar <keycloak-themes.jar>] [-- --check]
//
// Writes keycloak/i18n/required-base-keys.json: every key of the base login and e-mail bundles
// with its English text, and per registry language the keys Keycloak's own bundle lacks. Our
// bundles must translate exactly those (i18n:check). Every base key counts as required: many
// rendered texts come from Keycloak's Java code (errors, subjects) or dynamic advancedMsg() calls,
// so a template scan misses keys such as accountUnusable or linkExpirationFormatter.*.
//
// Without --jar the JAR is copied from the local Keycloak container. Re-run after a Keycloak upgrade.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readRegistry, kcCode, syncFiles, BASE_KEYS_PATH } from './lib.mjs';
import { parseProperties } from './check.mjs';

const TYPES = ['login', 'email'];
const CONTAINER = process.env.KEYCLOAK_CONTAINER || 'partyhub-keycloak-1';

function keycloakVersion() {
  const dockerfile = fs.readFileSync(path.join(path.dirname(BASE_KEYS_PATH), '../../Dockerfile.keycloak'), 'utf8');
  const version = dockerfile.match(/^FROM quay\.io\/keycloak\/keycloak:([\w.-]+)/m)?.[1];
  if (!version) throw Error('Keycloak version not found in Dockerfile.keycloak');
  return version;
}

function themesJar(version, explicit) {
  if (explicit) return explicit;
  const target = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'partyhub-kc-')), 'themes.jar');
  execFileSync('docker', ['cp', `${CONTAINER}:/opt/keycloak/lib/lib/main/org.keycloak.keycloak-themes-${version}.jar`, target]);
  return target;
}

function readBundle(jar, type, name) {
  try {
    const text = execFileSync('unzip', ['-p', jar, `theme/base/${type}/messages/messages_${name}.properties`], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024,
    });
    return text ? parseProperties(text) : null;
  } catch {
    return null;
  }
}

export function extract(jar, version, registry = readRegistry()) {
  const result = { keycloak: version, generatedBy: 'scripts/i18n/keycloak-base-keys.mjs' };
  for (const type of TYPES) {
    const en = readBundle(jar, type, 'en');
    if (!en) throw Error(`theme/base/${type}/messages/messages_en.properties not in ${jar}`);
    const keys = [...en.keys()].sort();
    const missing = {};
    for (const lang of registry.languages) {
      if (lang.code === registry.defaultLocale) continue;
      const code = kcCode(lang);
      const shipped = readBundle(jar, type, code.replace('-', '_'));
      const gaps = shipped ? keys.filter(key => !shipped.has(key)) : keys;
      if (gaps.length) missing[code] = shipped ? gaps : '*';
    }
    result[type] = { en: Object.fromEntries(keys.map(key => [key, en.get(key)])), missing };
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const jarIndex = args.indexOf('--jar');
  const version = keycloakVersion();
  const jar = themesJar(version, jarIndex >= 0 ? args[jarIndex + 1] : null);
  const content = `${JSON.stringify(extract(jar, version), null, 2)}\n`;
  const drift = syncFiles(new Map([[BASE_KEYS_PATH, content]]), { check });
  if (check && drift.length) process.exit(1);
  console.log(check ? 'Keycloak base keys are up to date.' : `Keycloak ${version} base keys written.`);
}
