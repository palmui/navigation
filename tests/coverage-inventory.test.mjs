import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectPassingBrowserCaptures } from '../scripts/browser-coverage-inventory.mjs';

const manifest = (...tests) => ({ status: 'passed', tests });
const discovered = id => ({ id, expectedStatus: 'passed', results: [] });
const attachment = path => ({ name: 'browser-coverage', path, contentType: 'application/json' });
const attempted = (status, ...attachments) => ({ status, attachments });
const executed = (id, ...results) => ({ ...discovered(id), results });

async function withCaptures(run) {
  const dir = await mkdtemp(join(tmpdir(), 'palm-inventory-'));
  const root = join(dir, 'results');
  await mkdir(root);
  const write = async (name, data) => {
    const path = join(root, name);
    await writeFile(path, JSON.stringify(data));
    return path;
  };
  try { await run(root, write, dir); }
  finally { await rm(dir, { recursive: true, force: true }); }
}

test('reconciles independent identities, not order, and ignores failed retry captures', async () => {
  await withCaptures(async (root, write) => {
    const a = attachment(await write('a.json', [{ probe: 'a' }]));
    const b = attachment(await write('b.json', [{ probe: 'b' }]));
    const result = await collectPassingBrowserCaptures(
      manifest(discovered('a'), discovered('b')),
      manifest(executed('b', attempted('passed', b)),
        executed('a', attempted('failed', attachment(join(root, 'missing-failed.json'))), attempted('passed', a))), root);
    assert.deepEqual(result.captures, [[{ probe: 'a' }], [{ probe: 'b' }]]);
    assert.deepEqual(result.testSuite, { scope: 'all discovered browser tests', discovered: 2, passed: 2, captures: 2, retried: 1, exclusions: [] });
  });
});

test('rejects equal counts with different identities, missing or extra tests', async () => {
  await withCaptures(async root => {
    for (const actual of [manifest(discovered('a'), discovered('c')), manifest(discovered('a')), manifest(discovered('a'), discovered('b'), discovered('c'))]) {
      await assert.rejects(() => collectPassingBrowserCaptures(manifest(discovered('a'), discovered('b')), actual, root), /inventory mismatch/);
    }
  });
});

test('rejects duplicate test identities independently in discovery and execution', async () => {
  await withCaptures(async root => {
    const one = manifest(discovered('a'));
    const duplicate = manifest(discovered('a'), discovered('a'));
    await assert.rejects(() => collectPassingBrowserCaptures(duplicate, one, root), /Duplicate test identity in discovery/);
    await assert.rejects(() => collectPassingBrowserCaptures(one, duplicate, root), /Duplicate test identity in execution/);
  });
});

test('rejects an empty or unsuccessful manifest', async () => {
  await withCaptures(async root => {
    const one = manifest(discovered('a'));
    for (const bad of [manifest(), { ...one, status: 'failed' }, undefined]) {
      await assert.rejects(() => collectPassingBrowserCaptures(bad, one, root), /discovery manifest/);
      await assert.rejects(() => collectPassingBrowserCaptures(one, bad, root), /execution manifest/);
    }
  });
});

test('skips, expected failures, no attempt and nonpassing or duplicate passing attempts cannot certify coverage', async () => {
  await withCaptures(async (root, write) => {
    const a = attachment(await write('a.json', [{ probe: 'a' }]));
    const pass = attempted('passed', a);
    for (const actual of [discovered('a'), executed('a', attempted('skipped')), executed('a', attempted('failed', a)),
      executed('a', attempted('timedOut', a)), executed('a', attempted('interrupted')), executed('a', pass, pass),
      executed('a', pass, attempted('failed')), { ...executed('a', pass), expectedStatus: 'failed' }]) {
      await assert.rejects(() => collectPassingBrowserCaptures(manifest(discovered('a')), manifest(actual), root), /one passing final attempt/);
    }
    await assert.rejects(() => collectPassingBrowserCaptures(manifest({ ...discovered('a'), expectedStatus: 'skipped' }),
      manifest(executed('a', pass)), root), /one passing final attempt/);
  });
});

test('a passing test must own exactly one named JSON attachment', async () => {
  await withCaptures(async (root, write) => {
    const a = attachment(await write('a.json', [{ probe: 'a' }]));
    const one = manifest(discovered('a'));
    const run = (...attachments) => collectPassingBrowserCaptures(one, manifest(executed('a', attempted('passed', ...attachments))), root);
    await assert.rejects(() => run(), /exactly one.*found 0/);
    await assert.rejects(() => run({ ...a, name: 'other' }), /exactly one.*found 0/);
    await assert.rejects(() => run(a, a), /exactly one.*found 2/);
    await assert.rejects(() => run({ ...a, contentType: 'text/plain' }), /Invalid browser coverage attachment/);
    await assert.rejects(() => run({ ...a, path: undefined }), /Invalid browser coverage attachment/);
  });
});

test('rejects reuse of the same capture by separate passing tests', async () => {
  await withCaptures(async (root, write) => {
    const a = attachment(await write('a.json', [{ probe: 'a' }]));
    await assert.rejects(() => collectPassingBrowserCaptures(manifest(discovered('a'), discovered('b')),
      manifest(executed('a', attempted('passed', a)), executed('b', attempted('passed', a))), root), /attachment reused/);
  });
});

test('rejects outside, missing, malformed, nonarray and empty capture files', async () => {
  await withCaptures(async (root, write, dir) => {
    const outside = join(dir, 'outside.json');
    await writeFile(outside, '[{}]');
    const malformed = join(root, 'malformed.json');
    await writeFile(malformed, 'not JSON');
    const run = path => collectPassingBrowserCaptures(manifest(discovered('a')),
      manifest(executed('a', attempted('passed', attachment(path)))), root);
    await assert.rejects(() => run(outside), /outside result directory/);
    await assert.rejects(() => run(join(root, 'missing.json')), /Cannot read browser coverage attachment/);
    await assert.rejects(() => run(malformed), /Cannot read browser coverage attachment/);
    const empty = await write('empty.json', []);
    const nonarray = await write('nonarray.json', {});
    await assert.rejects(() => run(empty), /Empty browser coverage capture/);
    await assert.rejects(() => run(nonarray), /Empty browser coverage capture/);
  });
});
