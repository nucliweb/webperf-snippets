import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { cliEnv } from "../helpers/cli-env.js";
import { failLoad } from "../helpers/failed-load.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const BIN = join(HERE, "../../src/bin.js");
const png = readFileSync(join(HERE, "../fixtures/hero.png"));
const run = promisify(execFile);

// The LCP entry needs a moment after load to be reported, as the other tests of the CLI note
const WAIT_MS = "500";
const said = (stdout = "", stderr = "") => `stderr:\n${stderr}\nstdout:\n${stdout.slice(0, 3000)}`;

// /fast and /slow are the same product page; the image of /slow arrives 800 ms later, far beyond the
// default threshold of LCP, so the verdict does not depend on the noise of the machine. /styled adds
// a stylesheet that blocks rendering, an error of the render-blocking snippet.
const page = (img, head = "") =>
  `<!DOCTYPE html><html><head><title>Product</title>${head}</head><body><h1>Product</h1><img src="${img}" width="600" height="400" alt="Product photo"></body></html>`;
let server;
let base;
let dir;
// Every request the server gets: a run that fails before the browser makes none
let requests = 0;
// /product is fast until a test makes it slow: the same URL in the baseline and in the run
let slowProduct = false;
// /scripts blocks rendering with one script of its own in <head>, and with one more from another site
// once a test adds it
let thirdPartyScript = false;
// The load of /fast that fails, counted from when a test sets it: a run that fails
let loadsUntilFailure = 0;

beforeAll(async () => {
  server = await new Promise((resolve) => {
    const s = createServer((req, res) => {
      requests++;
      const path = req.url.split("?")[0];
      if (path === "/fast" && loadsUntilFailure > 0 && --loadsUntilFailure === 0) return failLoad(res);
      if (path === "/fast" || path === "/news") return res.writeHead(200, { "Content-Type": "text/html" }).end(page("/hero.png"));
      if (path === "/product") return res.writeHead(200, { "Content-Type": "text/html" }).end(page(slowProduct ? "/hero.png?slow" : "/hero.png"));
      if (path === "/slow") return res.writeHead(200, { "Content-Type": "text/html" }).end(page("/hero.png?slow"));
      if (path === "/styled") return res.writeHead(200, { "Content-Type": "text/html" }).end(page("/hero.png", `<link rel="stylesheet" href="/style.css">`));
      if (path === "/style.css") return res.writeHead(200, { "Content-Type": "text/css" }).end("h1{color:#333}");
      if (path === "/scripts") {
        const tag = thirdPartyScript ? `<script src="http://localhost:${s.address().port}/tag.js"></script>` : "";
        return res.writeHead(200, { "Content-Type": "text/html" }).end(page("/hero.png", `<script src="/app.js"></script>${tag}`));
      }
      if (path === "/app.js" || path === "/tag.js") return res.writeHead(200, { "Content-Type": "text/javascript" }).end("1;");
      if (path === "/hero.png") {
        const delay = req.url.includes("slow") ? 800 : 0;
        return setTimeout(() => res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" }).end(png), delay);
      }
      res.writeHead(404).end();
    });
    s.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;
  dir = mkdtempSync(join(tmpdir(), "webperf-baseline-"));
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

const cli = (...args) =>
  run("node", [BIN, ...args], { env: cliEnv() }).then(
    ({ stdout, stderr }) => ({ code: 0, stdout, stderr, said: said(stdout, stderr) }),
    (err) => ({ code: err.code, stdout: err.stdout, stderr: err.stderr, said: said(err.stdout, err.stderr) })
  );

// Measures a page with --json and keeps its output as a baseline file. A page with an error exits with 1
async function saveBaseline(name, ...args) {
  return saveBaselineExiting(0, name, ...args);
}

async function saveBaselineExiting(exitCode, name, ...args) {
  const { code, stdout, said: output } = await cli(...args, "--wait", WAIT_MS, "--json");
  expect(code, output).toBe(exitCode);
  const file = join(dir, name);
  writeFileSync(file, stdout);
  return file;
}

describe("--baseline with a page", () => {
  let fastBaseline;
  beforeAll(async () => {
    fastBaseline = await saveBaseline("fast.json", `${base}/fast`, "--runs", "3");
  }, 120000);

  it("reports a slower page as regressed, and keeps the exit code of today without --fail-on-regression", async () => {
    const { code, stdout, said: output } = await cli(`${base}/slow`, "--runs", "3", "--wait", WAIT_MS, "--baseline", fastBaseline, "--json");
    expect(code, output).toBe(0);
    const { baseline } = JSON.parse(stdout);
    expect(baseline).toMatchObject({ file: fastBaseline, url: `${base}/fast`, runs: { count: 3, medianBy: "LCP" } });
    expect(baseline.metrics.LCP.verdict).toBe("regressed");
    expect(baseline.metrics.LCP.delta).toBeGreaterThan(500);
    expect(baseline.warnings).toContain("the baseline measured /fast and this run /slow");
  }, 120000);

  it("exits with 1 for a regression with --fail-on-regression, and says what got worse", async () => {
    const { code, stderr, said: output } = await cli(`${base}/slow`, "--runs", "3", "--wait", WAIT_MS, "--baseline", fastBaseline, "--fail-on-regression");
    expect(code, output).toBe(1);
    expect(stderr).toMatch(/Regression against .*fast\.json: LCP ▲ \+\d+ms/);
  }, 120000);

  // With three runs a side, the noise of a busy machine took the same page past the threshold of 100 ms
  // (improved): 400 ms is still far below the 800 ms of /slow
  it("reports the same page as unchanged, and exits with 0 with --fail-on-regression", async () => {
    const { code, stdout, said: output } = await cli(`${base}/fast`, "--runs", "3", "--wait", WAIT_MS, "--baseline", fastBaseline, "--threshold", "LCP=400ms", "--fail-on-regression", "--json");
    expect(code, output).toBe(0);
    const { baseline } = JSON.parse(stdout);
    expect(baseline.metrics.LCP.verdict).toBe("unchanged");
    expect(baseline.metrics.LCP.stats).toBeUndefined();
    expect(baseline.warnings).toEqual([expect.stringMatching(/^no statistics for .*LCP.*: the baseline has 3 values, and this run 3; they need 5 a side, so measure both with 5 runs or more$/)]);
  }, 120000);

  it("says when a run that fails leaves a metric without statistics, and not when five values remain", async () => {
    const five = await saveBaseline("five-runs.json", `${base}/fast`, "--snippet", "LCP", "--runs", "5");
    const compareFailing = async (runs) => {
      loadsUntilFailure = 2;
      const { code, stdout, stderr, said: output } = await cli(`${base}/fast`, "--snippet", "LCP", "--runs", runs, "--wait", WAIT_MS, "--baseline", five, "--json");
      expect(code, output).toBe(0);
      const report = JSON.parse(stdout);
      expect(report.runs.failed, output).toBe(1);
      return { ...report.baseline, stderr };
    };

    const four = await compareFailing("5");
    const line = "no statistics for LCP: the baseline has 5 values, and this run 4 after 1 failed run; they need 5 a side, so measure both with 5 runs or more";
    expect(four.metrics.LCP.stats).toBeUndefined();
    expect(four.warnings).toEqual([line]);
    expect(four.stderr).toContain(`Warning: ${line}`);

    const six = await compareFailing("6");
    expect(six.metrics.LCP.stats).toMatchObject({ p: expect.any(Number) });
    expect(six.warnings).toEqual(["the baseline has 5 runs, and this run 6"]);
  }, 180000);

  it("adds the comparison to the human and markdown reports, with its warnings", async () => {
    const human = await cli(`${base}/slow`, "--runs", "3", "--wait", WAIT_MS, "--baseline", fastBaseline);
    expect(human.code, human.said).toBe(0);
    expect(human.stdout).toContain(`Compared with ${fastBaseline} (${base}/fast, 3 runs, median by LCP)`);
    expect(human.stdout).toMatch(/LCP\s+\S+\s+\S+\s+▲ \+\d+ms \(\+\d+%\)\s+regressed/);
    expect(human.stdout).toContain("Warning: the baseline measured /fast and this run /slow");
    expect(human.stderr).toContain("Warning: the baseline measured /fast and this run /slow");

    const markdown = await cli(`${base}/news`, "--snippet", "LCP", "--wait", WAIT_MS, "--baseline", fastBaseline, "--markdown");
    expect(markdown.code, markdown.said).toBe(0);
    expect(markdown.stdout).toContain("### Compared with `");
    expect(markdown.stdout).toContain("| Metric | Baseline | Now | Change | Verdict |");
    expect(markdown.stdout).toContain("> ⚠️ the baseline was measured with workflow core-web-vitals, and this run with snippet CoreWebVitals/LCP");
  }, 120000);

  // A CLI that does not record its browser launched the headless shell, with Playwright 1.49 or later;
  // this one launches the full Chromium when it is installed, which can move the timings of the same page
  it("warns when the baseline does not name its browser and this run used the full Chromium", async () => {
    const file = await saveBaseline("no-browser.json", `${base}/fast`, "--snippet", "LCP");
    const { conditions: { browser, ...earlier }, ...old } = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(file, JSON.stringify({ ...old, conditions: { ...earlier, cliVersion: "1.14.1" } }));
    const { code, stdout, said: output } = await cli(`${base}/fast`, "--snippet", "LCP", "--wait", WAIT_MS, "--baseline", file, "--json");
    expect(code, output).toBe(0);
    const report = JSON.parse(stdout);
    const warning = expect.stringMatching(/^the baseline does not name its browser \(CLI 1\.14\.1 launched the headless shell with Playwright 1\.49 or later\), and this run used the full Chromium \d/);
    if (report.conditions.browser.build === "chromium") expect(report.baseline.warnings, output).toContainEqual(warning);
    else expect(report.baseline.warnings, output).not.toContainEqual(warning);
  }, 120000);

  it("lists an error that only this run has as new", async () => {
    const plain = await saveBaseline("plain.json", `${base}/fast`, "--snippet", "render-blocking");
    const { stdout, said: output } = await cli(`${base}/styled`, "--snippet", "render-blocking", "--wait", WAIT_MS, "--baseline", plain, "--json");
    const { baseline } = JSON.parse(stdout);
    expect(baseline.errors.new, output).toEqual([expect.objectContaining({ id: "render-blocking", message: expect.stringMatching(/render-blocking resource/) })]);
    expect(baseline.errors.fixed).toEqual([]);
  }, 120000);

  it("pairs the errors of a snippet by their code, and lists the one with a new code as new", async () => {
    thirdPartyScript = false;
    const own = await saveBaselineExiting(1, "own-script.json", `${base}/scripts`, "--snippet", "Script-Loading");
    thirdPartyScript = true;
    const { stdout, said: output } = await cli(`${base}/scripts`, "--snippet", "Script-Loading", "--wait", WAIT_MS, "--baseline", own, "--json");
    thirdPartyScript = false;
    const { baseline } = JSON.parse(stdout);
    // blocking-in-head is in both runs, with 1 and then 2 scripts; third-party-blocking is new
    expect(baseline.errors.new, output).toEqual([expect.objectContaining({ code: "third-party-blocking", message: "1 third-party blocking script(s)" })]);
    expect(baseline.errors.fixed, output).toEqual([]);
  }, 120000);
});

describe("--baseline with a matrix", () => {
  // A matrix of pages on one device, written to the folder of the test
  const writeMatrix = (name, urls) => {
    const file = join(dir, name);
    writeFileSync(file, JSON.stringify({ urls, devices: ["mobile"], runs: 2 }));
    return file;
  };
  let lastWeek;
  let today;
  // The product page is 800 ms slower; the home page is the same, and with two runs a side its noise on a
  // busy runner of CI went past the threshold of 100 ms. 400 ms keeps both verdicts apart
  const THRESHOLD = ["--threshold", "LCP=400ms"];

  beforeAll(async () => {
    slowProduct = false;
    const before = writeMatrix("before.json", { home: `${base}/fast`, product: `${base}/product`, legacy: `${base}/fast` });
    const { code, stdout, said: output } = await cli("--matrix", before, "--wait", WAIT_MS, "--json");
    expect(code, output).toBe(0);
    lastWeek = join(dir, "last-week.json");
    writeFileSync(lastWeek, stdout);
    // This week the product page is slower, a page is new and another one is gone
    today = writeMatrix("today.json", { home: `${base}/fast`, product: `${base}/product`, about: `${base}/fast` });
    slowProduct = true;
  }, 180000);

  afterAll(() => {
    slowProduct = false;
  });

  it("compares each combination with the one of the same id, and lists the ones only one side has", async () => {
    const { code, stdout, said: output } = await cli("--matrix", today, "--wait", WAIT_MS, "--baseline", lastWeek, ...THRESHOLD, "--json");
    expect(code, output).toBe(0);
    const report = JSON.parse(stdout);
    expect(report.baseline).toEqual({ file: lastWeek, added: ["about · mobile"], missing: ["legacy · mobile"], warnings: [] });
    const byId = Object.fromEntries(report.combinations.map((c) => [c.id, c]));
    expect(byId["product · mobile"].baseline.metrics.LCP.verdict).toBe("regressed");
    expect(byId["home · mobile"].baseline.metrics.LCP.verdict).toBe("unchanged");
    expect(byId["about · mobile"]).not.toHaveProperty("baseline");
  }, 180000);

  it("exits with 1 when any combination regressed with --fail-on-regression, and names it", async () => {
    const { code, stderr, said: output } = await cli("--matrix", today, "--wait", WAIT_MS, "--baseline", lastWeek, ...THRESHOLD, "--fail-on-regression");
    expect(code, output).toBe(1);
    expect(stderr).toMatch(/Regression against .*last-week\.json in product · mobile: LCP ▲ \+\d+ms/);
    expect(stderr).not.toMatch(/in home · mobile/);
  }, 180000);

  it("adds a change column to the table, and the comparison below it, in the human and markdown reports", async () => {
    const human = await cli("--matrix", today, "--wait", WAIT_MS, "--baseline", lastWeek, ...THRESHOLD);
    expect(human.code, human.said).toBe(0);
    // A cell is the rating and the value, and ±N% when the runs of the combination vary
    expect(human.stdout).toMatch(/product\s+mobile\s+\S+ \S+(?: ±\d+%)?\s+▲ \+\d+ms/);
    expect(human.stdout).toMatch(/about\s+mobile\s+\S+ \S+(?: ±\d+%)?\s+new/);
    expect(human.stdout).toContain(`Compared with ${lastWeek}`);
    expect(human.stdout).toContain("Added: about · mobile");
    expect(human.stdout).toContain("Missing: legacy · mobile");
    // Both matrices were measured the same way, with the same runs: only the two runs a side to warn about
    const warnings = human.stdout.split("\n").filter((line) => line.includes("Warning:"));
    expect(warnings.length, human.said).toBeGreaterThan(0);
    for (const warning of warnings) expect(warning).toMatch(/no statistics for .*: the baseline has 2 values, and this run 2; they need 5 a side/);

    const markdown = await cli("--matrix", today, "--wait", WAIT_MS, "--baseline", lastWeek, ...THRESHOLD, "--markdown");
    expect(markdown.code, markdown.said).toBe(0);
    expect(markdown.stdout).toMatch(/\| Page \| Device \| LCP \| Δ \|/);
    expect(markdown.stdout).toMatch(/\| product \| mobile \| \S+ \S+(?: ±\d+%)? \| ▲ \+\d+ms \|/);
    expect(markdown.stdout).toContain("- Added: `about · mobile`");
    // The report of each combination, folded in its details block, carries its own comparison
    const details = markdown.stdout.slice(markdown.stdout.indexOf("<details><summary>product · mobile</summary>"));
    expect(details).toContain("### Compared with `");
  }, 180000);

  it("refuses the baseline of a page for a matrix, before any page load", async () => {
    const pageBaseline = join(dir, "one-page.json");
    writeFileSync(pageBaseline, JSON.stringify({ url: `${base}/fast`, results: [] }));
    const before = requests;
    const { code, stderr, said: output } = await cli("--matrix", today, "--baseline", pageBaseline);
    expect(code, output).toBe(2);
    expect(stderr).toContain("is the baseline of a page: compare it with a URL, not --matrix");
    expect(requests).toBe(before);
  }, 30000);
});

describe("--baseline fails before opening the browser", () => {
  const invalid = (name, text) => {
    const file = join(dir, name);
    writeFileSync(file, text);
    return file;
  };

  it.each([
    ["a missing file", () => ["--baseline", join(dir, "missing.json")], /Cannot read the baseline .*missing\.json: the file does not exist/],
    ["a file that is not an output of the CLI", () => ["--baseline", invalid("other.json", '{"lcp":2100}')], /is not an output of webperf-snippets --json/],
    ["the baseline of a matrix for a page", () => ["--baseline", invalid("matrix.json", '{"matrix":"m.json","runs":1,"combinations":[]}')], /is the baseline of a matrix: compare it with --matrix/],
    ["a threshold without its unit", () => ["--baseline", invalid("page.json", '{"url":"https://example.com/","results":[]}'), "--threshold", "LCP=200"], /Invalid threshold "LCP=200"/],
    ["--threshold without --baseline", () => ["--threshold", "LCP=15%"], /--threshold needs --baseline/],
    ["--fail-on-regression without --baseline", () => ["--fail-on-regression"], /--fail-on-regression needs --baseline/],
    ["--fail-on-inconclusive without --baseline", () => ["--fail-on-inconclusive"], /--fail-on-inconclusive needs --baseline/],
    ["--max-runs without a live baseline", () => ["--baseline", invalid("page.json", '{"url":"https://example.com/","results":[]}'), "--runs", "5", "--max-runs", "7"], /--max-runs needs a live baseline: --baseline with the URL/],
    ["--max-runs without --runs", () => ["--baseline", `${base}/fast`, "--max-runs", "7"], /--max-runs needs --runs/],
    ["--max-runs not greater than --runs", () => ["--baseline", `${base}/fast`, "--runs", "5", "--max-runs", "5"], /Invalid --max-runs "5": use a whole number greater than --runs \(5\) and at most 9/],
  ])("with exit code 2 for %s", async (_, args, message) => {
    const before = requests;
    const { code, stderr, said: output } = await cli(`${base}/fast`, ...args());
    expect(code, output).toBe(2);
    expect(stderr).toMatch(message);
    expect(requests).toBe(before);
  }, 30000);

  it("with exit code 2 for a live baseline with --matrix", async () => {
    const matrix = invalid("live-matrix.json", JSON.stringify({ urls: [`${base}/fast`], devices: ["mobile"] }));
    const before = requests;
    const { code, stderr, said: output } = await cli("--matrix", matrix, "--baseline", `${base}/fast`);
    expect(code, output).toBe(2);
    expect(stderr).toContain("A live baseline (--baseline with a URL) compares one page, so it does not take --matrix");
    expect(requests).toBe(before);
  }, 30000);
});

describe("--baseline with a URL, a live baseline", () => {
  it("measures both pages in this run, alternating their runs, and exits with 1 for a slower page with --fail-on-regression", async () => {
    const { code, stdout, stderr, said: output } = await cli(`${base}/slow`, "--snippet", "LCP", "--runs", "2", "--wait", WAIT_MS, "--baseline", `${base}/fast`, "--fail-on-regression", "--json");
    expect(code, output).toBe(1);
    const { baseline, runs } = JSON.parse(stdout);
    expect(baseline).toMatchObject({ live: true, url: `${base}/fast`, runs: { count: 2, medianBy: "LCP" } });
    expect(baseline).not.toHaveProperty("file");
    expect(baseline.metrics.LCP.verdict, output).toBe("regressed");
    expect(runs.count).toBe(2);
    expect(stderr).toMatch(new RegExp(`Regression against ${base}/fast: LCP ▲ \\+\\d+ms`));
    const progress = stderr.split("\n").filter((line) => line.startsWith("["));
    expect(progress).toEqual([
      `[1/4] baseline ${base}/fast · run 1/2`,
      `[2/4] current ${base}/slow · run 1/2`,
      `[3/4] baseline ${base}/fast · run 2/2`,
      `[4/4] current ${base}/slow · run 2/2`,
    ]);
  }, 120000);

  // 400 ms keeps the noise of a busy machine on one run a side far from the threshold
  it("exits with 0 for the same page on both sides, and names the baseline by its URL in the report", async () => {
    const { code, stdout, said: output } = await cli(`${base}/fast`, "--snippet", "LCP", "--wait", WAIT_MS, "--baseline", `${base}/fast`, "--threshold", "LCP=400ms", "--fail-on-regression");
    expect(code, output).toBe(0);
    expect(stdout).toContain(`Compared with ${base}/fast (measured in this run, 1 run)`);
    expect(stdout).toMatch(/LCP\s+\S+\s+\S+\s+\S+ [−+]?\d+ms \([−+]?\d+%\)\s+unchanged/);
    expect(stdout.split("\n")[1], output).toMatch(new RegExp(`^No regressions against ${base}/fast`));
  }, 120000);

  // The comment of a pull request is read from the top: the verdict goes under the title, before the results
  it("opens the markdown and human reports with the verdict of the comparison", async () => {
    const markdown = await cli(`${base}/slow`, "--snippet", "LCP", "--wait", WAIT_MS, "--baseline", `${base}/fast`, "--markdown");
    expect(markdown.code, markdown.said).toBe(0);
    const lines = markdown.stdout.split("\n");
    expect(lines[0]).toBe(`## WebPerf Results — ${base}/slow`);
    expect(lines[1], markdown.said).toMatch(new RegExp(`^\\*\\*❌ Regressed against ${base}/fast: LCP ▲ \\+\\d+ms \\(\\+\\d+%\\)\\*\\*$`));

    const human = await cli(`${base}/slow`, "--snippet", "LCP", "--wait", WAIT_MS, "--baseline", `${base}/fast`);
    expect(human.code, human.said).toBe(0);
    expect(human.stdout.split("\n")[1], human.said).toMatch(new RegExp(`^Regressed against ${base}/fast: LCP ▲ \\+\\d+ms`));
  }, 120000);
});
