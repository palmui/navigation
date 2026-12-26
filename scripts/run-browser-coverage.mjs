import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { summarizeBrowserCoverage } from './browser-coverage.mjs';
import { collectPassingBrowserCaptures } from './browser-coverage-inventory.mjs';

const require = createRequire(import.meta.url);
const resultRoot = resolve('test-results/browser-coverage');
const outputRoot = resolve('coverage/browser');
await rm(outputRoot, { recursive: true, force: true });
await rm(resultRoot, { recursive: true, force: true });
await mkdir(outputRoot, { recursive: true });
const cli = require.resolve('@playwright/test/cli');
const reporter = fileURLToPath(new URL('./browser-coverage-reporter.mjs', import.meta.url));

function run(args, manifest, coverage) {
  const result = spawnSync(process.execPath, [cli, 'test', '--forbid-only', ...args], {
    env: { ...process.env, PALMUI_BROWSER_COVERAGE: coverage, PALMUI_BROWSER_COVERAGE_MANIFEST: manifest },
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const inventoryPath = resolve(outputRoot, 'inventory.json');
const executionPath = resolve(outputRoot, 'execution.json');
// Discover the whole configured functional suite independently; do not
// derive the expected test identities from whichever captures happen to exist.
run(['--list', '--reporter=' + reporter], inventoryPath, '0');
run(['--reporter=line,' + reporter, '--output=' + resultRoot], executionPath, '1');
const inventory = JSON.parse(await readFile(inventoryPath, 'utf8'));
const execution = JSON.parse(await readFile(executionPath, 'utf8'));
const { captures, testSuite } = await collectPassingBrowserCaptures(inventory, execution, resultRoot);
const report = await summarizeBrowserCoverage(captures, resolve('dist'), outputRoot, { allowUnobserved: true, testSuite });
console.table(report.modules.map(row => ({ file: row.file, lines: row.lines.pct, functions: row.functions.pct, 'V8 blocks': row.v8Blocks.pct })));
if (report.unobservedModules.length) console.log('UNOBSERVED_MODULES ' + JSON.stringify(report.unobservedModules));
console.log('BROWSER_COVERAGE ' + JSON.stringify(report));
