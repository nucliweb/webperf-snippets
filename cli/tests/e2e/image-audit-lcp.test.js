import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { launch, startContractServers } from "../helpers/contract.js";
import { loadSnippet } from "../../src/load-snippet.js";

// Image-Element-Audit judges "the LCP image", so it has to follow the element the browser
// reports as the Largest Contentful Paint, not the largest image in the viewport.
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

const lcpIssues = (r) => r.issues.filter((i) => /LCP image/.test(i.message));

describe("Image-Element-Audit, LCP image", () => {
  it("audits the image that is the LCP element", async () => {
    const r = await runOn("/lcp-image");
    expect(r.details.lcpCandidate).not.toBeNull();
    expect(r.items.filter((i) => i.isLCP)).toHaveLength(1);
    expect(r.items[0].isLCP).toBe(true);
    expect(lcpIssues(r).length).toBeGreaterThan(0);
  }, 60000);

  it("names no LCP image when the LCP element is text, even if an image is in the viewport", async () => {
    const r = await runOn("/lcp-text");
    expect(r.details.lcpCandidate).toBeNull();
    expect(r.items.some((i) => i.isLCP)).toBe(false);
    expect(lcpIssues(r)).toEqual([]);
    expect(r.issues.some((i) => i.severity === "info" && /LCP element is not an <img>/.test(i.message))).toBe(true);
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "lcp-not-img" }));
    // Every other issue is about one image, named by its URL
    expect(r.issues.filter((i) => i.code !== "lcp-not-img").every((i) => typeof i.target === "string")).toBe(true);
  }, 60000);

  const codes = (r) => r.issues.map((i) => i.code);

  it("tells a preload of another URL, which downloads a second file, from no preload", async () => {
    const r = await runOn("/lcp-preload-mismatch");
    const mismatch = r.issues.filter((i) => i.code === "lcp-preload-mismatch");
    expect(mismatch).toEqual([expect.objectContaining({ severity: "warning", target: `${servers.base}/hero.png` })]);
    expect(mismatch[0].message).toContain("/hero.png?preloaded");
    expect(codes(r)).not.toContain("lcp-not-preloaded");
    expect(r.details.lcpCandidate.preloaded).toBe(false);
    expect(r.details.lcpCandidate.preloadMismatch).toBe(`${servers.base}/hero.png?preloaded`);
  }, 60000);

  it.each([
    ["a preload of the same URL", "/lcp-preload-match"],
    ["a preload with imagesrcset and no href that includes the file of the image", "/lcp-preload-srcset"],
  ])("finds %s", async (_, path) => {
    const r = await runOn(path);
    expect(codes(r)).not.toContain("lcp-preload-mismatch");
    expect(codes(r)).not.toContain("lcp-not-preloaded");
    expect(r.details.lcpCandidate.preloaded).toBe(true);
    expect(r.details.lcpCandidate.preloadMismatch).toBeNull();
  }, 60000);

  it.each([
    ["another element uses", "/lcp-preload-other-image"],
    ["the browser skips by its type", "/lcp-preload-unsupported-type"],
  ])("does not call a preload that %s a mismatch", async (_, path) => {
    const r = await runOn(path);
    expect(codes(r)).not.toContain("lcp-preload-mismatch");
    expect(codes(r)).toContain("lcp-not-preloaded");
    expect(r.details.lcpCandidate.preloadMismatch).toBeNull();
  }, 60000);

  it("asks for no decoding value on the LCP image, which does not paint it sooner, and still returns the attribute", async () => {
    const r = await runOn("/lcp-image");
    expect(r.issues.filter((i) => /decoding/i.test(i.code) || /decoding/i.test(i.message))).toEqual([]);
    expect(r.items.find((i) => i.isLCP).decoding).toBe("(not set)");
  }, 60000);

  it("rates a missing preload as info when the image is in the HTML, where the browser finds it early", async () => {
    const r = await runOn("/lcp-image");
    expect(r.issues.filter((i) => i.code === "lcp-not-preloaded")).toEqual([expect.objectContaining({ severity: "info" })]);
  }, 60000);

  it("rates a missing preload as a warning when the image is requested after the HTML is parsed", async () => {
    const r = await runOn("/lcp-late");
    expect(r.items.find((i) => i.isLCP)?.url).toBe(`${servers.base}/hero.png?late`);
    expect(r.issues.filter((i) => i.code === "lcp-not-preloaded")).toEqual([expect.objectContaining({ severity: "warning" })]);
  }, 60000);

  it("notes a preload whose imagesizes differs from the sizes of the image", async () => {
    const r = await runOn("/lcp-preload-sizes");
    expect(r.issues.filter((i) => i.code === "lcp-preload-sizes-mismatch")).toEqual([expect.objectContaining({ severity: "info" })]);
    const same = await runOn("/lcp-preload-srcset");
    expect(codes(same)).not.toContain("lcp-preload-sizes-mismatch");
  }, 60000);

  it("names no LCP image when the LCP element is a CSS background", async () => {
    const r = await runOn("/lcp-background");
    expect(r.details.lcpCandidate).toBeNull();
    expect(r.items.some((i) => i.isLCP)).toBe(false);
    expect(lcpIssues(r)).toEqual([]);
  }, 60000);
});
