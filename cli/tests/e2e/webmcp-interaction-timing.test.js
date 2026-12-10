import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { chromium } from "playwright";
import { loadSnippet } from "../../src/load-snippet.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = readFileSync(join(HERE, "../fixtures/webmcp-interaction-timing.html"), "utf8");
const SNIPPET = loadSnippet("Interaction/WebMCP-Interaction-Timing").trim().replace(/;\s*$/, "");
const WEBMCP_FLAGS = ["--enable-features=WebMCPTesting", "--enable-experimental-web-platform-features"];

let server;
let baseUrl;
let webmcpBrowser;
let plainBrowser;

beforeAll(async () => {
  await new Promise((resolve) => {
    server = createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(FIXTURE);
    });
    server.listen(0, "127.0.0.1", () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
  webmcpBrowser = await chromium.launch({ args: WEBMCP_FLAGS });
  plainBrowser = await chromium.launch();
}, 30000);

afterAll(async () => {
  await Promise.all([webmcpBrowser?.close(), plainBrowser?.close()]);
  await new Promise((resolve) => server.close(resolve));
});

const flushObservers = (page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 250)))));

describe("WebMCP-Interaction-Timing in Chromium", () => {
  it("flags overlap when a click waits during a blocking DOM-updating executeTool() call", async () => {
    const page = await webmcpBrowser.newPage({ viewport: { width: 1000, height: 700 } });
    try {
      await page.goto(baseUrl, { waitUntil: "load" });
      await page.waitForTimeout(350);

      const started = await page.evaluate(SNIPPET);
      expect(started.script).toBe("WebMCP-Interaction-Timing");
      expect(started.status).toBe("tracking");
      expect(started.getDataFn).toBe("getWebMCPTimingSummary");

      const box = await page.locator("#action").boundingBox();
      const toolRun = page.evaluate(() => window.invokeFixtureTool("blocking_dom_tool"));
      await page.waitForTimeout(40);
      await page.mouse.click(box.x + 20, box.y + 20);
      await toolRun;
      await flushObservers(page);

      const summary = await page.evaluate(() => window.getWebMCPTimingSummary());
      expect(summary.status).toBe("ok");
      expect(summary.details.runtimeSurface).toBe("document.modelContext");
      expect(summary.details.loafSupported).toBe(true);
      expect(summary.details.eventTimingSupported).toBe(true);
      expect(summary.details.toolCallbackLoafCount).toBeGreaterThanOrEqual(1);
      expect(summary.details.delayedInteractionCount).toBeGreaterThanOrEqual(1);
      expect(summary.details.overlappingInteractionCount).toBeGreaterThanOrEqual(1);
      expect(summary.count).toBe(summary.details.overlappingInteractionCount);
      expect(summary.items).toHaveLength(summary.count);
      expect(summary.items[0].maxInputDelayMs).toBeGreaterThanOrEqual(100);
      expect(summary.items[0].scriptDurationMs).toBeGreaterThan(0);
      expect(summary.issues).toEqual([
        expect.objectContaining({ code: "webmcp-concurrent-inp-delay", severity: "warning" }),
      ]);
      expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
    } finally {
      await page.close();
    }
  }, 30000);

  it("flags overlap when a compute-only tool runs through CDP WebMCP.invokeTool", async () => {
    const context = await webmcpBrowser.newContext({ viewport: { width: 1000, height: 700 } });
    const page = await context.newPage();
    try {
      const cdp = await context.newCDPSession(page);
      const tools = [];
      cdp.on("WebMCP.toolsAdded", (event) => tools.push(...(event.tools ?? [])));
      await cdp.send("WebMCP.enable");

      await page.goto(baseUrl, { waitUntil: "load" });
      await page.waitForTimeout(350);
      await page.evaluate(SNIPPET);

      const computeTool = tools.find((t) => t.name === "blocking_compute_tool");
      expect(computeTool).toBeDefined();

      const box = await page.locator("#action").boundingBox();
      const invoke = cdp.send("WebMCP.invokeTool", {
        frameId: computeTool.frameId,
        toolName: computeTool.name,
        input: {},
      });
      await page.waitForTimeout(40);
      await page.mouse.click(box.x + 20, box.y + 20);
      await invoke;
      await page.waitForTimeout(350);
      await flushObservers(page);

      const summary = await page.evaluate(() => window.getWebMCPTimingSummary());
      expect(summary.status).toBe("ok");
      expect(summary.details.toolCallbackLoafCount).toBeGreaterThanOrEqual(1);
      expect(summary.details.overlappingInteractionCount).toBeGreaterThanOrEqual(1);
      expect(summary.count).toBe(summary.details.overlappingInteractionCount);
      expect(summary.issues[0].code).toBe("webmcp-concurrent-inp-delay");
    } finally {
      await context.close();
    }
  }, 30000);

  it("does not raise an overlap issue for a non-WebMCP setTimeout busy loop", async () => {
    const page = await webmcpBrowser.newPage({ viewport: { width: 1000, height: 700 } });
    try {
      await page.goto(baseUrl, { waitUntil: "load" });
      await page.waitForTimeout(350);
      await page.evaluate(SNIPPET);

      const box = await page.locator("#action").boundingBox();
      await page.evaluate(() => window.runTimerControl());
      await page.waitForTimeout(60);
      await page.mouse.click(box.x + 20, box.y + 20);
      await page.waitForTimeout(350);
      await flushObservers(page);

      const summary = await page.evaluate(() => window.getWebMCPTimingSummary());
      expect(summary.status).toBe("ok");
      expect(summary.details.toolCallbackLoafCount).toBe(0);
      expect(summary.details.delayedInteractionCount).toBeGreaterThanOrEqual(1);
      expect(summary.details.overlappingInteractionCount).toBe(0);
      expect(summary.count).toBe(0);
      expect(summary.items).toEqual([]);
      expect(summary.issues).toEqual([]);
    } finally {
      await page.close();
    }
  }, 30000);

  it("returns unsupported on pages without WebMCP instead of duplicating Interactions", async () => {
    const page = await plainBrowser.newPage({ viewport: { width: 1000, height: 700 } });
    try {
      await page.goto(baseUrl, { waitUntil: "load" });
      await page.waitForTimeout(200);

      const first = await page.evaluate(SNIPPET);
      const second = await page.evaluate(() => window.getWebMCPTimingSummary());
      expect(first.status).toBe("unsupported");
      expect(first.error).toMatch(/WebMCP/);
      expect(first).not.toHaveProperty("count");
      expect(second).toEqual(first);
    } finally {
      await page.close();
    }
  }, 30000);

  it("reports null overlap and omits count when long-animation-frame is unavailable", async () => {
    const page = await webmcpBrowser.newPage({ viewport: { width: 1000, height: 700 } });
    try {
      await page.addInitScript(() => {
        const types = PerformanceObserver.supportedEntryTypes.filter((t) => t !== "long-animation-frame");
        Object.defineProperty(PerformanceObserver, "supportedEntryTypes", { get: () => types });
      });
      await page.goto(baseUrl, { waitUntil: "load" });
      await page.waitForTimeout(200);

      const started = await page.evaluate(SNIPPET);
      expect(started.status).toBe("tracking");

      const summary = await page.evaluate(() => window.getWebMCPTimingSummary());
      expect(summary.status).toBe("ok");
      expect(summary).not.toHaveProperty("count");
      expect(summary).not.toHaveProperty("items");
      expect(summary.details.loafSupported).toBe(false);
      expect(summary.details.eventTimingSupported).toBe(true);
      expect(summary.details.toolCallbackLoafCount).toBeNull();
      expect(summary.details.toolCallbackFrames).toBeNull();
      expect(summary.details.overlappingInteractionCount).toBeNull();
      expect(summary.issues).toEqual([]);
    } finally {
      await page.close();
    }
  }, 30000);
});
