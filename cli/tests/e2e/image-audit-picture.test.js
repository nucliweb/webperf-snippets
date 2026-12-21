import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { launch, startContractServers } from "../helpers/contract.js";
import { loadSnippet } from "../../src/load-snippet.js";

// Image-Element-Audit checks the <source>s of a <picture>: the browser takes the first one it can
// use, by its type and its media, and trusts the type without looking at the file.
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

const PICTURE_CODES = ["picture-type-mismatch", "picture-source-without-type", "picture-duplicate-source", "picture-format-order"];
const pictureIssues = (r) => r.issues.filter((i) => PICTURE_CODES.includes(i.code));
const codes = (r) => r.issues.map((i) => i.code);

describe("Image-Element-Audit, <picture>", () => {
  it.each([
    ["/picture-type-mismatch", "picture-type-mismatch", "error", /image\/avif.*jpg|jpg.*image\/avif/],
    ["/picture-source-without-type", "picture-source-without-type", "warning", /first/],
    ["/picture-duplicate", "picture-duplicate-source", "info", /image\/webp/],
    ["/picture-format-order", "picture-format-order", "info", /WebP.*AVIF/],
  ])("%s gives %s", async (path, code, severity, message) => {
    const r = await runOn(path);
    const found = pictureIssues(r);
    expect(found).toEqual([expect.objectContaining({ code, severity, target: expect.any(String) })]);
    expect(found[0].message).toMatch(message);
  }, 60000);

  it.each([
    ["a type that matches the file", "/picture-type-ok"],
    ["a CDN URL that picks the format", "/picture-type-cdn"],
    ["a file of another origin whose format cannot be read", "/picture-type-cors"],
    ["AVIF before WebP, JPEG XL before AVIF, and art direction by media", "/picture-ok"],
  ])("finds nothing wrong with %s", async (_, path) => {
    const r = await runOn(path);
    expect(pictureIssues(r)).toEqual([]);
  }, 60000);

  it("reports no modern format in a <picture> that has no modern source, and not in one that has", async () => {
    const plain = await runOn("/picture-no-modern");
    expect(codes(plain)).toContain("no-modern-format");
    const modern = await runOn("/picture-modern");
    expect(codes(modern)).not.toContain("no-modern-format");
  }, 60000);
});
