import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { launch, startContractServers } from "../helpers/contract.js";
import { loadSnippet } from "../../src/load-snippet.js";

// Image-Element-Audit validates the srcset and sizes of each image and of the <source>s of its
// <picture>: the errors the browser drops without a word, so the page loads a file other than the
// one its markup meant.
let browser;
let servers;

beforeAll(async () => {
  browser = await launch();
  servers = await startContractServers();
}, 30000);

afterAll(async () => {
  await browser.close();
  await servers.close();
});

const source = (name) => loadSnippet(name).trim().replace(/;\s*$/, "");

async function runOn(path) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  try {
    await page.goto(`${servers.base}${path}`, { waitUntil: "load" });
    await page.waitForTimeout(600);
    return await page.evaluate(source("Media/Image-Element-Audit"));
  } finally {
    await page.close();
  }
}

const MARKUP_CODES = [
  "srcset-invalid-descriptor",
  "srcset-mixed-descriptors",
  "srcset-w-without-sizes",
  "sizes-invalid-length",
  "sizes-without-w-descriptors",
  "sizes-unreachable-condition",
];
const markupIssues = (r) => r.issues.filter((i) => MARKUP_CODES.includes(i.code));

describe("Image-Element-Audit, srcset and sizes", () => {
  it.each([
    ["/srcset-px", "srcset-invalid-descriptor", "error", /600px/],
    ["/srcset-mixed", "srcset-mixed-descriptors", "error", /w and x/],
    ["/srcset-w-no-sizes", "srcset-w-without-sizes", "warning", /100vw/],
    ["/sizes-w-units", "sizes-invalid-length", "error", /600w/],
    ["/sizes-percent", "sizes-invalid-length", "error", /50%/],
    ["/sizes-x", "sizes-without-w-descriptors", "info", /no effect/],
    ["/sizes-unreachable", "sizes-unreachable-condition", "warning", /\(min-width: 1200px\)/],
    ["/sizes-after-default", "sizes-unreachable-condition", "warning", /\(max-width: 400px\)/],
  ])("%s gives %s", async (path, code, severity, message) => {
    const r = await runOn(path);
    const found = markupIssues(r);
    expect(found).toEqual([expect.objectContaining({ code, severity, target: expect.stringContaining(`${servers.base}/hero.png`) })]);
    expect(found[0].message).toMatch(message);
  }, 60000);

  it("checks the <source>s of a <picture> and names the element", async () => {
    const r = await runOn("/sizes-picture");
    const found = markupIssues(r);
    expect(found.map((i) => i.code)).toEqual(["sizes-unreachable-condition"]);
    expect(found[0].message).toContain('<source type="image/avif">');
  }, 60000);

  it("leaves alone an image that fills the viewport with w descriptors and no sizes, where 100vw is right", async () => {
    const r = await runOn("/srcset-w-no-sizes-full");
    expect(markupIssues(r)).toEqual([]);
  }, 60000);

  it("finds nothing in correct markup: sizes in order, x descriptors, calc(), max-width, a CDN path with commas, sizes=auto", async () => {
    const r = await runOn("/srcset-valid");
    expect(markupIssues(r)).toEqual([]);
  }, 60000);

  it("returns the kind of descriptor of each image", async () => {
    const valid = await runOn("/srcset-valid");
    const byUrl = Object.fromEntries(valid.items.map((i) => [new URL(i.url).search, i.srcsetDescriptor]));
    expect(byUrl["?c"]).toBe("x");
    // calc(100vw - 2rem) is about 968px on this viewport: the browser picks the 1200w candidate
    expect(byUrl["?f"]).toBe("w");
    const plain = await runOn("/lcp-image");
    expect(plain.items[0].srcsetDescriptor).toBeNull();
  }, 60000);
});
