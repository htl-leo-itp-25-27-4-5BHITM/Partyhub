// Shared helpers for the i18n tooling scripts (vendor, generate, check).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// PARTYHUB_I18N_ROOT lets the Node tests run the scripts against a temporary copy of the repo.
export const ROOT = process.env.PARTYHUB_I18N_ROOT
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const WEB = path.join(ROOT, 'src/main/resources/META-INF/resources');
export const REGISTRY_PATH = path.join(WEB, 'i18n/registry.json');
export const KC_THEME = path.join(ROOT, 'keycloak/themes/partyhub');
export const BASE_KEYS_PATH = path.join(ROOT, 'keycloak/i18n/required-base-keys.json');

export function readRegistry(file = REGISTRY_PATH) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Keycloak-facing code of a registry entry. */
export const kcCode = entry => entry.keycloak || entry.code;

/**
 * Writes generated files, or in check mode reports every file whose content differs.
 * `files` maps absolute path -> string | Buffer. `ownedDirs` lists directories whose
 * contents are fully generated: extra files there count as drift and are removed on write.
 */
export function syncFiles(files, { check, ownedDirs = [], log = console.log } = {}) {
  const drift = [];
  for (const [file, content] of files) {
    const want = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    let have = null;
    try { have = fs.readFileSync(file); } catch { /* missing */ }
    if (have && have.equals(want)) continue;
    drift.push(path.relative(ROOT, file) + (have ? ' (differs)' : ' (missing)'));
    if (!check) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, want);
    }
  }
  for (const dir of ownedDirs) {
    for (const file of listFiles(dir)) {
      if (files.has(file)) continue;
      drift.push(path.relative(ROOT, file) + ' (unexpected)');
      if (!check) fs.rmSync(file);
    }
  }
  if (check && drift.length) {
    log(`Out of date:\n  ${drift.join('\n  ')}`);
  } else if (!check && drift.length) {
    log(`Updated ${drift.length} file(s).`);
  }
  return drift;
}

export function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter(d => d.isFile())
    .map(d => path.join(d.parentPath ?? d.path, d.name));
}

/**
 * Keycloak built-in keys our bundle must translate for one Keycloak code, from
 * keycloak/i18n/required-base-keys.json (scripts/i18n/keycloak-base-keys.mjs): [key, English][].
 */
export function requiredBaseKeys(baseKeys, type, code) {
  const entry = baseKeys?.[type];
  const missing = entry?.missing?.[code];
  if (!missing) return [];
  const keys = missing === '*' ? Object.keys(entry.en) : missing;
  return keys.map(key => [key, entry.en[key]]);
}
