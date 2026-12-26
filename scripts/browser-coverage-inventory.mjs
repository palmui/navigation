import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';

export const BROWSER_COVERAGE_ATTACHMENT = 'browser-coverage';

function indexTests(manifest, phase) {
  if (manifest?.status !== 'passed' || !Array.isArray(manifest.tests) || !manifest.tests.length) {
    throw new Error('Missing or unsuccessful browser coverage ' + phase + ' manifest');
  }
  const tests = new Map();
  for (const test of manifest.tests) {
    if (typeof test.id !== 'string' || !test.id) throw new Error('Missing test identity in ' + phase);
    if (tests.has(test.id)) throw new Error('Duplicate test identity in ' + phase + ': ' + test.id);
    tests.set(test.id, test);
  }
  return tests;
}

const label = test => test.id + (Array.isArray(test.title) ? ' (' + test.title.join(' / ') + ')' : '');
const inside = (root, path) => {
  const name = relative(root, path);
  return !!name && !isAbsolute(name) && name !== '..' && !name.startsWith('..' + sep);
};

/** Reconcile independently discovered Playwright identities with successful attempts.
 *  Never merge a failed attempt, an unassociated file, or an incomplete suite. */
export async function collectPassingBrowserCaptures(inventory, execution, resultRoot) {
  const expected = indexTests(inventory, 'discovery');
  const actual = indexTests(execution, 'execution');
  const missing = [...expected.keys()].filter(id => !actual.has(id));
  const unexpected = [...actual.keys()].filter(id => !expected.has(id));
  if (missing.length || unexpected.length) {
    throw new Error('Browser coverage inventory mismatch; missing: ' + missing.join(', ') +
      '; unexpected: ' + unexpected.join(', '));
  }

  const root = await realpath(resultRoot);
  const seenPaths = new Set(), captures = [];
  let retried = 0;
  for (const [id, discovered] of expected) {
    const test = actual.get(id);
    const results = test.results ?? [];
    const final = results.at(-1);
    // A skip, expected failure or interrupted test is not a passing capture.
    if (discovered.expectedStatus !== 'passed' || test.expectedStatus !== 'passed' ||
        final?.status !== 'passed' || results.filter(result => result.status === 'passed').length !== 1) {
      throw new Error('Browser coverage requires one passing final attempt: ' + label(test));
    }
    if (results.length > 1) retried++;
    const attachments = (final.attachments ?? []).filter(attachment => attachment.name === BROWSER_COVERAGE_ATTACHMENT);
    if (attachments.length !== 1) {
      throw new Error('Expected exactly one browser coverage attachment for ' + label(test) + '; found ' + attachments.length);
    }
    const attachment = attachments[0];
    if (attachment.contentType !== 'application/json' || typeof attachment.path !== 'string' || !attachment.path) {
      throw new Error('Invalid browser coverage attachment: ' + label(test));
    }
    const path = resolve(attachment.path);
    if (!inside(resolve(resultRoot), path)) throw new Error('Browser coverage attachment outside result directory: ' + label(test));
    let file, entries;
    try {
      file = await realpath(path);
      if (!inside(root, file)) throw new Error('attachment outside result directory');
      entries = JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      throw new Error('Cannot read browser coverage attachment for ' + label(test) + ': ' + error.message, { cause: error });
    }
    if (seenPaths.has(file)) throw new Error('Browser coverage attachment reused by multiple tests: ' + label(test));
    seenPaths.add(file);
    if (!Array.isArray(entries) || !entries.length) throw new Error('Empty browser coverage capture: ' + label(test));
    captures.push(entries);
  }
  return {
    captures,
    testSuite: { scope: 'all discovered browser tests', discovered: expected.size, passed: actual.size, captures: captures.length, retried, exclusions: [] },
  };
}
