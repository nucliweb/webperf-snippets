import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir, cpus, arch, totalmem } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { cliEnv } from "../helpers/cli-env.js";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { cliVersion } from "../../src/report-to.js";

const BIN = join(dirname(fileURLToPath(import.meta.url)), "../../src/bin.js");
const run = promisify(execFile);

// The LCP entry needs a moment after load to be reported; with a short wait a loaded runner sometimes
// returns "No LCP entries buffered" and the CLI exits 1, as the other tests of the CLI note.
const WAIT_MS = "500";

// What the CLI printed, for the message of a failed exit code: without it a failure in CI only says
// which code came out, not why.
const said = (stdout = "", stderr = "") => `stderr:\n${stderr}\nstdout:\n${stdout.slice(0, 3000)}`;

let server;
let baseUrl;
let dir;

beforeAll(async () => {
  await new Promise((resolve) => {
    server = createServer((req, res) => {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(`<!doctype html><title>${req.url}</title><h1>The page ${req.url}, measured to read its conditions</h1>`);
    });
    server.listen(0, "127.0.0.1", () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
  dir = mkdtempSync(join(tmpdir(), "conditions-e2e-"));
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

const cli = (...args) =>
  run("node", [BIN, "--wait", WAIT_MS, ...args], { env: cliEnv() }).then(
    ({ stdout, stderr }) => ({ code: 0, stdout, stderr, said: said(stdout, stderr) }),
    (err) => ({ code: err.code, stdout: err.stdout, stderr: err.stderr, said: said(err.stdout, err.stderr) })
  );

// The machine the CLI ran on, as the operating system reports it, and a benchmark index measured once
// per command
// The browser the CLI launched: the full Chromium in its headless mode, or the headless shell when it is
// the only one installed (chromium-binary.test.js checks the binary itself)
const browser = { build: existsSync(chromium.executablePath()) ? "chromium" : "chromium-headless-shell", mode: "headless", version: expect.stringMatching(/^\d+\.\d+\.\d+\.\d+$/), profile: "persistent" };

const machine = { cpu: cpus()[0].model, cores: cpus().length, arch: arch(), memoryGB: Math.round(totalmem() / 2 ** 30), benchmarkIndex: expect.any(Number) };

describe("the conditions in the JSON", () => {
  it("of a page measured with a workflow name its viewport, workflow, wait, browser and CLI version", async () => {
    const { code, stdout, said: output } = await cli(`${baseUrl}/home`, "--json", "--viewport", "desktop");
    expect(code, output).toBe(0);
    expect(JSON.parse(stdout).conditions).toEqual({ viewport: "desktop", workflow: "core-web-vitals", waitMs: 500, browser, cliVersion, machine });
  }, 60000);

  it("of a page measured with one snippet name the snippet, the same for its alias and its path", async () => {
    const alias = await cli(`${baseUrl}/home`, "--json", "--snippet", "LCP");
    expect(alias.code, alias.said).toBe(0);
    expect(JSON.parse(alias.stdout).conditions).toEqual({ viewport: "mobile", snippet: "CoreWebVitals/LCP", waitMs: 500, browser, cliVersion, machine });

    // The same conditions but the benchmark index, which is measured again
    const path = await cli(`${baseUrl}/home`, "--json", "--snippet", "CoreWebVitals/LCP");
    const withoutIndex = ({ machine: { benchmarkIndex, ...rest }, ...conditions }) => ({ ...conditions, machine: rest });
    expect(withoutIndex(JSON.parse(path.stdout).conditions)).toEqual(withoutIndex(JSON.parse(alias.stdout).conditions));
  }, 60000);

  it("of a matrix go in each combination, with the viewport of its device", async () => {
    const matrixPath = join(dir, "matrix.json");
    writeFileSync(matrixPath, JSON.stringify({ urls: { home: `${baseUrl}/home` }, devices: { phone: { viewport: "mobile" }, wide: { viewport: "desktop" } } }));
    // The exit code is left out: cache-strategy reports an error on a page without resources, so the
    // loading workflow exits 1 here, and that says nothing about the conditions
    const { stdout } = await cli("--matrix", matrixPath, "--json", "--workflow", "loading");
    const { combinations } = JSON.parse(stdout);
    expect(combinations.map((c) => c.conditions)).toEqual([
      { viewport: "mobile", workflow: "loading", waitMs: 500, browser, cliVersion, machine },
      { viewport: "desktop", workflow: "loading", waitMs: 500, browser, cliVersion, machine },
    ]);
    // Measured once for the whole matrix
    expect(combinations[0].conditions.machine).toEqual(combinations[1].conditions.machine);
  }, 120000);

  it("of a throttled page name its CPU factor and its network", async () => {
    const { code, stdout, said: output } = await cli(`${baseUrl}/home`, "--json", "--snippet", "TTFB", "--cpu", "4", "--network", "fast-4g");
    expect(code, output).toBe(0);
    expect(JSON.parse(stdout).conditions).toEqual({ viewport: "mobile", snippet: "Loading/TTFB", waitMs: 500, cpu: 4, network: "fast-4g", browser, cliVersion, machine });
  }, 60000);

  it("of a matrix name the throttling of each combination, and none where it has none", async () => {
    const matrixPath = join(dir, "matrix-throttled.json");
    const network = { downloadKbps: 50000, uploadKbps: 10000, latencyMs: 20 };
    writeFileSync(matrixPath, JSON.stringify({ urls: { home: `${baseUrl}/home` }, devices: { phone: { viewport: "mobile", cpu: 4, network }, wide: { viewport: "desktop" } } }));
    const { stdout, said: output } = await cli("--matrix", matrixPath, "--json", "--snippet", "TTFB");
    const { combinations } = JSON.parse(stdout);
    expect(combinations.map((c) => c.conditions), output).toEqual([
      { viewport: "mobile", snippet: "Loading/TTFB", waitMs: 500, cpu: 4, network, browser, cliVersion, machine },
      { viewport: "desktop", snippet: "Loading/TTFB", waitMs: 500, browser, cliVersion, machine },
    ]);
  }, 120000);

  it("say that a page was loaded with a saved storage state, and the comparison with a run without it warns", async () => {
    const statePath = join(dir, "consent.json");
    writeFileSync(statePath, JSON.stringify({ cookies: [{ name: "consent", value: "secret-value", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] }));
    const plain = await cli(`${baseUrl}/home`, "--json", "--snippet", "TTFB");
    const baselinePath = join(dir, "plain.json");
    writeFileSync(baselinePath, plain.stdout);
    const { stdout, said: output } = await cli(`${baseUrl}/home`, "--json", "--snippet", "TTFB", "--storage-state", statePath, "--baseline", baselinePath);
    const report = JSON.parse(stdout);
    expect(report.conditions, output).toEqual({ viewport: "mobile", snippet: "Loading/TTFB", waitMs: 500, storageState: true, browser, cliVersion, machine });
    expect(report.baseline.warnings).toContainEqual(expect.stringMatching(/storage state/));
    expect(stdout).not.toMatch(/consent\.json|secret-value/);
  }, 60000);

  it("of a matrix say which combinations used a storage state", async () => {
    writeFileSync(join(dir, "state.json"), JSON.stringify({ cookies: [], origins: [] }));
    const matrixPath = join(dir, "matrix-variants.json");
    writeFileSync(matrixPath, JSON.stringify({ urls: { home: `${baseUrl}/home` }, devices: { phone: { viewport: "mobile" } }, variants: { "no-consent": {}, consent: { storageState: "state.json" } } }));
    const { stdout, said: output } = await cli("--matrix", matrixPath, "--json", "--snippet", "TTFB");
    expect(JSON.parse(stdout).combinations.map((c) => [c.variant, c.conditions.storageState]), output).toEqual([["no-consent", undefined], ["consent", true]]);
  }, 60000);

  it("leave the human and markdown reports as they are", async () => {
    const human = await cli(`${baseUrl}/home`);
    expect(human.code, human.said).toBe(0);
    expect(human.stdout).not.toMatch(/conditions|cliVersion/i);
    const markdown = await cli(`${baseUrl}/home`, "--markdown");
    expect(markdown.stdout).not.toMatch(/conditions|cliVersion/i);
  }, 60000);
});
