import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { launch, startContractServers } from "../helpers/contract.js";
import { loadSnippet } from "../../src/load-snippet.js";

// missing-dimensions is about the space of an image before its file arrives. The width and height
// attributes reserve it, and so do an aspect-ratio with a width or a height, and the width and height
// of the <source> that gave the image its file.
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

const missing = (r) => r.issues.filter((i) => i.code === "missing-dimensions");

describe("Image-Element-Audit, missing-dimensions", () => {
  it.each([
    ["an aspect-ratio and a width", "/dimensions-aspect-ratio"],
    ["an aspect-ratio and a height", "/dimensions-aspect-ratio-height"],
    ["the width and height of its <source>", "/dimensions-source"],
  ])("does not report an image whose space is reserved by %s", async (_, path) => {
    const r = await runOn(path);
    expect(missing(r)).toEqual([]);
    // The field still says what the <img> declares
    expect(r.items[0].hasDimensions).toBe(false);
  }, 60000);

  it.each([
    ["no dimensions at all", "/dimensions-none"],
    ["an aspect-ratio without a width or a height", "/dimensions-aspect-ratio-auto"],
  ])("reports an image with %s", async (_, path) => {
    const r = await runOn(path);
    expect(missing(r)).toEqual([expect.objectContaining({ severity: "warning", target: expect.any(String) })]);
  }, 60000);
});
