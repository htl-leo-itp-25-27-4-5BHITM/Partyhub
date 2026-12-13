const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const web = path.resolve(__dirname, '../../src/main/resources/META-INF/resources');

// Fees are formatted with the party's own currency (format.js), never a hard-coded euro.
// Allowed: format.js and the one DEFAULT_CURRENCY constant of the currency selector.
test('no hard-coded euro symbol or EUR literal in app JS and HTML', () => {
  const offenders = [];
  for (const entry of fs.readdirSync(web, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(js|html)$/.test(entry.name)) continue;
    const file = path.join(entry.parentPath ?? entry.path, entry.name);
    const rel = path.relative(web, file);
    if (rel.startsWith('vendor') || rel.startsWith('i18n') || rel === 'format.js') continue;
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (rel === path.join('addParty', 'addParty.js') && /const DEFAULT_CURRENCY = "EUR";/.test(line)) return;
      if (/€|["'`]EUR["'`]/.test(line)) offenders.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, []);
});
