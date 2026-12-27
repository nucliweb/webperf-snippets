import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { chromium } from "playwright";
import { loadSnippet } from "../../src/load-snippet.js";

// What a snippet recommends must not be a problem for another one, and a budget of the network is
// compared with the bytes that cross it.

const HERE = dirname(fileURLToPath(import.meta.url));
const hero = readFileSync(join(HERE, "../fixtures/hero.png"));
const KB = 1024;
// 60 KB of rules that repeat, which gzip leaves under 2 KB
const REPETITIVE_CSS = ".card { color: #222; margin: 0 auto; padding: 1rem; }\n".repeat(1150);
// 40 KB of random names: about 20 KB with gzip, over the budget compressed too
const DENSE_CSS = Array.from({ length: 1000 }, () => `.c${randomBytes(16).toString("hex")} {}`).join("\n");

const html = (head, body = "<h1>Page</h1>") => `<!DOCTYPE html><html><head><title>t</title>${head}</head><body>${body}</body></html>`;
const LOW = 'fetchpriority="low"';
const IMG = '<img src="/hero.png" width="600" height="400" alt="hero" fetchpriority="high">';
const pagesOf = (other) => ({
  "/recommended": html(`<link rel="preload" as="script" href="/app.js" ${LOW}><script async src="/app.js"></script>`),
  "/recommended-without-low": html('<link rel="preload" as="script" href="/app.js"><script async src="/app.js"></script>'),
  "/low-font": html(`<link rel="preload" as="font" href="/font.woff2" crossorigin ${LOW}>`),
  "/low-lcp": html(`<link rel="preload" as="image" href="/hero.png" ${LOW}>`, IMG),
  "/low-lcp-srcset": html(`<link rel="preload" as="image" imagesrcset="/hero.png 1x, /hero.png?2x 2x" ${LOW}>`, IMG),
  "/low-other-image": html(`<link rel="preload" as="image" href="/hero.png?slide=2" ${LOW}>`, IMG),
  "/low-blocking-script": html(`<link rel="preload" as="script" href="/app.js" ${LOW}><script src="/app.js"></script>`),
  "/low-stylesheet": html(`<link rel="preload" as="style" href="/small.css" ${LOW}><link rel="stylesheet" href="/small.css">`),
  "/low-print-stylesheet": html(`<link rel="preload" as="style" href="/small.css" ${LOW}><link rel="stylesheet" href="/small.css" media="print">`),
  "/css-repetitive": html('<style>h1{margin:0}</style><link rel="stylesheet" href="/repetitive.css">'),
  "/css-dense": html('<style>h1{margin:0}</style><link rel="stylesheet" href="/dense.css">'),
  "/css-hidden-size": html(`<style>h1{margin:0}</style><link rel="stylesheet" href="${other}/dense.css">`),
});
const css = (text) => ({ type: "text/css", body: gzipSync(text), headers: { "Content-Encoding": "gzip", "Cache-Control": "max-age=3600" } });
const FILES = {
  "/app.js": { type: "application/javascript", body: "window.app = 1" },
  "/font.woff2": { type: "font/woff2", body: "x" },
  "/hero.png": { type: "image/png", body: hero },
  "/small.css": css("h1 { color: #222 }"),
  "/repetitive.css": css(REPETITIVE_CSS),
  "/dense.css": css(DENSE_CSS),
};

let servers;
let base;
let browser;

const listen = async (handler) => {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
};

beforeAll(async () => {
  let pages = {};
  const handler = (req, res) => {
    const path = req.url.split("?")[0];
    if (pages[path]) return res.writeHead(200, { "Content-Type": "text/html" }).end(pages[path]);
    const file = FILES[path];
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": file.type, ...file.headers }).end(file.body);
  };
  servers = [await listen(handler), await listen(handler)];
  base = `http://127.0.0.1:${servers[0].address().port}`;
  pages = pagesOf(`http://localhost:${servers[1].address().port}`);
  browser = await chromium.launch();
}, 30000);

afterAll(async () => {
  await browser.close();
  await Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve))));
});

const source = (name) => loadSnippet(name).trim().replace(/;\s*$/, "");

// The results of the snippets on a page. `reload` reads it a second time, with its files in the HTTP cache
async function run(path, names, { reload = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  try {
    await page.goto(`${base}${path}`, { waitUntil: "load" });
    if (reload) await page.goto(`${base}${path}?again`, { waitUntil: "load" });
    const results = [];
    for (const name of names) results.push(await page.evaluate(source(name)));
    return results;
  } finally {
    await page.close();
  }
}

const PRIORITY = "Loading/Priority-Hints-Audit";
const PRELOAD = "Loading/Validate-Preload-Async-Defer-Scripts";
const CSS = "Loading/Critical-CSS-Detection";
const toFix = (r) => r.issues.filter((i) => i.severity !== "info").map((i) => i.code);

describe('a preload with fetchpriority="low"', () => {
  it("is what Validate-Preload asks for on an async script, and Priority-Hints-Audit has nothing against it", async () => {
    const [before] = await run("/recommended-without-low", [PRELOAD]);
    expect(before.issues.some((i) => i.message.includes('fetchpriority="low"'))).toBe(true);

    const [preload, priority] = await run("/recommended", [PRELOAD, PRIORITY]);
    expect(toFix(preload)).toEqual([]);
    expect(toFix(priority)).toEqual([]);
    expect(priority.details.lowCount).toBe(1);
  }, 30000);

  it.each(["/low-font", "/low-other-image", "/low-print-stylesheet"])("is not a contradiction on a resource the first paint does not wait for: %s", async (path) => {
    const [r] = await run(path, [PRIORITY]);
    expect(toFix(r)).toEqual([]);
  }, 30000);

  it.each([
    ["/low-lcp", "/hero.png"],
    ["/low-lcp-srcset", "/hero.png"],
    ["/low-blocking-script", "/app.js"],
    ["/low-stylesheet", "/small.css"],
  ])("is an error on a resource the paint waits for: %s", async (path, file) => {
    const [r] = await run(path, [PRIORITY]);
    expect(toFix(r)).toEqual(["preload-low-priority"]);
    expect(r.issues[0]).toMatchObject({ severity: "error", target: `${base}${file}` });
  }, 30000);
});

describe("the 14 KB budget of Critical-CSS-Detection", () => {
  const overBudget = (r) => r.issues.find((i) => i.code === "render-blocking-over-budget");

  it("is compared with the compressed size, the one the network carries", async () => {
    const [r] = await run("/css-repetitive", [CSS]);
    expect(r.details.renderBlockingDecodedBytes).toBeGreaterThan(50 * KB);
    expect(r.details.renderBlockingEncodedBytes).toBeGreaterThan(0);
    expect(r.details.renderBlockingEncodedBytes).toBeLessThan(2 * KB);
    expect(overBudget(r)).toBeUndefined();
  }, 30000);

  it("is exceeded by CSS that is over it compressed, also when it comes from the cache", async () => {
    const [first] = await run("/css-dense", [CSS]);
    expect(first.details.renderBlockingEncodedBytes).toBe(FILES["/dense.css"].body.length);
    expect(overBudget(first)).toMatchObject({ severity: "error" });

    const [cached] = await run("/css-dense", [CSS], { reload: true });
    expect(cached.items[0].transferBytes).toBe(0);
    expect(cached.details.renderBlockingEncodedBytes).toBe(first.details.renderBlockingEncodedBytes);
    expect(cached.issues).toEqual(first.issues);
  }, 30000);

  it("says when the size of a stylesheet is hidden, instead of counting it as 0", async () => {
    const [r] = await run("/css-hidden-size", [CSS]);
    expect(r.corsLimitedAnalysis).toBe(true);
    expect(r.details.sizeUnknownCount).toBe(1);
    expect(r.issues.find((i) => i.code === "unknown-size")).toMatchObject({ severity: "info" });
    expect(overBudget(r)).toBeUndefined();
  }, 30000);
});
