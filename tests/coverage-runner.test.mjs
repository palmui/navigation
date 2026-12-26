import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const runner = fileURLToPath(new URL('../scripts/run-browser-coverage.mjs', import.meta.url));

async function withProject(source, run) {
  // A real Playwright discovery/run, but no browser or server is required.
  // Keep the disposable project under the package so normal dependency
  // resolution works on CI and local platforms.
  const cwd = await mkdtemp(join(packageRoot, '.coverage-runner-'));
  try {
    await writeFile(join(cwd, 'playwright.config.mjs'), "export default { testDir: './specs', workers: 1 };\n");
    await mkdir(join(cwd, 'specs'));
    await writeFile(join(cwd, 'specs', 'probe.spec.mjs'), source);
    await mkdir(join(cwd, 'coverage', 'browser'), { recursive: true });
    const output = join(cwd, 'coverage', 'browser');
    await writeFile(join(output, 'summary.json'), '{"stale":true}');
    await run(cwd, output);
    await assert.rejects(() => readFile(join(output, 'summary.json')), { code: 'ENOENT' });
  } finally { await rm(cwd, { recursive: true, force: true }); }
}

test('coverage runner fails even when every test passed and unassociated files exist', { timeout: 30000 }, async () => {
  await withProject(`
    import { test } from '@playwright/test';
    import { writeFile } from 'node:fs/promises';
    test('attached', async ({}, info) => {
      const path = info.outputPath('browser-coverage.json');
      await writeFile(path, '[{}]');
      await info.attach('browser-coverage', { path, contentType: 'application/json' });
    });
    test('unassociated', async ({}, info) => {
      await writeFile(info.outputPath('browser-coverage.json'), '[{}]');
    });
  `, async (cwd, output) => {
    await assert.rejects(() => exec(process.execPath, [runner], { cwd }), error => {
      assert.notEqual(error.code, 0);
      assert.match(error.stderr, /Expected exactly one browser coverage attachment.*unassociated.*found 0/);
      return true;
    });
    const run = JSON.parse(await readFile(join(output, 'execution.json'), 'utf8'));
    assert.equal(run.tests.length, 2);
    assert.ok(run.tests.every(test => test.results.at(-1).status === 'passed'));
  });
});

test('coverage runner rejects a different passing identity with the same total count', { timeout: 30000 }, async () => {
  await withProject(`
    import { test } from '@playwright/test';
    test(process.env.PALMUI_BROWSER_COVERAGE === '1' ? 'changed' : 'discovered', () => {});
  `, async (cwd, output) => {
    await assert.rejects(() => exec(process.execPath, [runner], { cwd }), error => {
      assert.notEqual(error.code, 0);
      assert.match(error.stderr, /Browser coverage inventory mismatch; missing: .+; unexpected: .+/);
      return true;
    });
    const inventory = JSON.parse(await readFile(join(output, 'inventory.json'), 'utf8'));
    const execution = JSON.parse(await readFile(join(output, 'execution.json'), 'utf8'));
    assert.equal(inventory.tests.length, 1);
    assert.equal(execution.tests.length, 1);
    assert.notEqual(inventory.tests[0].id, execution.tests[0].id);
    assert.equal(execution.tests[0].results.at(-1).status, 'passed');
  });
});
