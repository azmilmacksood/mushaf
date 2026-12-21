import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('./native-build-number.mjs', import.meta.url));

function run(offset, runNumber, expected) {
  const directory = mkdtempSync(join(tmpdir(), 'mushaf-build-number-'));
  const output = join(directory, 'env');
  try {
    const result = spawnSync(process.execPath, [script], {
      env: {
        ...process.env,
        NATIVE_BUILD_NUMBER_OFFSET: offset,
        GITHUB_RUN_NUMBER: runNumber,
        GITHUB_ENV: output,
      },
      encoding: 'utf8',
    });
    if (expected !== undefined) {
      assert.equal(result.status, 0, result.stderr);
      assert.equal(readFileSync(output, 'utf8'), `NATIVE_BUILD_NUMBER=${expected}\n`);
    } else {
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /must be positive integers|offset must be at least/);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('new counters stay above both existing store builds', () => {
  run('1000', '1', 1001);
  run('1000', '2', 1002);
  run('198', '1', 199);
  run('1000', '8999', 9999);
});

test('invalid, missing, unsafe and exhausted counters fail closed', () => {
  for (const [offset, runNumber] of [
    ['', '1'], ['1000', ''], ['0', '1'], ['197', '1'],
    ['-1', '1'], ['1.5', '1'], ['1000', '0'], ['1000', '-1'],
    ['1000', '1.5'], ['1000', '1e2'], ['01000', '1'],
    ['1000', '9000'], ['9007199254740992', '1'],
  ]) {
    run(offset, runNumber);
  }
});
