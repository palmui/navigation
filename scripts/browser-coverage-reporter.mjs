import { writeFile } from 'node:fs/promises';

// The same reporter is used for discovery (--list) and execution. Playwright
// assigns the unique test IDs, including project/repetition identity.
export default class BrowserCoverageReporter {
  printsToStdio() { return false; }
  onBegin(_config, suite) { this.suite = suite; }
  async onEnd(result) {
    const tests = this.suite.allTests().map(test => ({
      id: test.id,
      title: test.titlePath(),
      expectedStatus: test.expectedStatus,
      results: test.results.map(attempt => ({
        status: attempt.status,
        retry: attempt.retry,
        attachments: attempt.attachments.map(({ name, contentType, path }) => ({ name, contentType, path })),
      })),
    }));
    await writeFile(process.env.PALMUI_BROWSER_COVERAGE_MANIFEST, JSON.stringify({ status: result.status, tests }, null, 2));
  }
}
