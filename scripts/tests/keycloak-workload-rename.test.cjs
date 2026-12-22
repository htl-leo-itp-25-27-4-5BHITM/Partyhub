const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '../..');

// Model API failures at each boundary: no apply may race a surviving old writer.
for (const failure of ['', 'validate', 'delete']) {
  test(`database rename ordering with ${failure || 'no'} failure`, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keycloak-rename-'));
    try {
      fs.writeFileSync(path.join(dir, 'keycloak-db.yaml'), 'placeholder');
      fs.writeFileSync(path.join(dir, 'kubectl'), `#!/usr/bin/env bash
set -eu
printf '%s\\n' "$*" >> "$CALL_LOG"
if [[ "$*" == *--dry-run=server* ]]; then
  [[ "$FAIL_AT" != validate ]]
elif [[ "$1" == delete ]]; then
  [[ "$FAIL_AT" != delete ]]
fi
`, { mode: 0o755 });
      const log = path.join(dir, 'calls');
      const result = spawnSync(path.join(root, 'scripts/apply-k8s.sh'), [dir], {
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, CALL_LOG: log, FAIL_AT: failure },
        encoding: 'utf8'
      });
      assert.equal(result.status, failure ? 1 : 0, result.stderr);
      const calls = fs.readFileSync(log, 'utf8').trim().split('\n');
      const expected = [
        `apply --dry-run=server -f ${dir}`,
        'delete deployment keycloak-db --ignore-not-found --cascade=foreground --wait=true --timeout=180s',
        `apply -f ${dir}`
      ];
      assert.deepEqual(calls, expected.slice(0, failure === 'validate' ? 1 : failure === 'delete' ? 2 : 3));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

test('cloud deployment uses the safe apply and waits for the renamed workload', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/deploy.yml'), 'utf8');
  assert.match(workflow, /scripts\/apply-k8s.sh rendered/);
  assert.match(workflow, /rollout status deployment\/keycloak-postgres /);
  assert.doesNotMatch(workflow, /rollout status deployment\/keycloak-db /);
});
