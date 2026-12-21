import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

// The e2e tests that compare timings: a page of 50 ms against the same page, a slower one against a
// faster one, the median run of a series. Each of them failed in CI by timing alone, when a test file
// that ran beside it in the same runner loaded the CPU and the page measured 0.4 to 1.5 s. Run one file at
// a time, after the others, they did not fail once in 12 passes on runners of GitHub (2026-12-04), so they
// run that way here. A new test that asserts on timings belongs in this list.
const TIMING = [
  "baseline",
  "conditions",
  "crux",
  "interaction-baseline",
  "loading",
  "matrix",
  "mcp-baseline",
  "mcp-run-snippet",
  "mcp-runs",
  "mcp-workflow",
  "observer-entries",
  "own-requests",
  "piped-output",
  "resource-hints-connection",
  "runs",
  "throttling",
].map((name) => `tests/e2e/${name}.test.js`);

// The e2e tests launch Chromium, the full Chromium in its headless mode: seven processes and several
// hundred MB each. With a file per core, as vitest runs by default (the cores minus one), a machine of
// many cores saturates and the tests that read timings lose their margin. Four files at once at most:
// a runner of GitHub (4 cores) keeps its three, and a machine of ten cores takes about a third longer.
//
// Two groups, one after the other: every other file, with that parallelism, and then the timing tests,
// one file at a time. With --shard, each shard takes its part of each group.
export default defineConfig({
  test: {
    maxWorkers: Math.max(1, Math.min(4, availableParallelism() - 1)),
    projects: [
      { extends: true, test: { name: "parallel", exclude: [...TIMING, "**/node_modules/**"], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: "timing", include: TIMING, fileParallelism: false, sequence: { groupOrder: 1 } } },
    ],
  },
});
