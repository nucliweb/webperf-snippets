import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { launch, startContractServers } from "../helpers/contract.js";
import { loadSnippet } from "../../src/load-snippet.js";

// Image-Element-Audit reads the format of an image from the content type the browser already has in
// Resource Timing, and requests the file only when the browser does not give it.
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

// The result of the snippet and the requests the page made while it ran, which are the snippet's own
async function runOn(path) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  try {
    await page.goto(`${servers.base}${path}`, { waitUntil: "load" });
    await page.waitForTimeout(600);
    let ownRequests = 0;
    page.on("request", () => ownRequests++);
    const result = await page.evaluate(source("Media/Image-Element-Audit"));
    return { result, ownRequests };
  } finally {
    await page.close();
  }
}

describe("Image-Element-Audit, format of each image", () => {
  it("reads the format of a same-origin image without a request of its own", async () => {
    const { result, ownRequests } = await runOn("/priority");
    expect(result.items[0].format).toBe("png");
    expect(result.details.formatGuessedCount).toBe(0);
    expect(ownRequests).toBe(0);
  }, 60000);

  it("reads the format the response declares, not the one of the URL", async () => {
    const { result, ownRequests } = await runOn("/picture-type-mismatch");
    expect(result.items[0].format).toBe("jpg");
    expect(ownRequests).toBe(0);
  }, 60000);

  it("requests an image of another origin, whose content type the browser hides, and guesses when it cannot read it", async () => {
    const { result } = await runOn("/cors-images");
    expect(result.details.formatGuessedCount).toBe(1);
    expect(result.corsLimitedAnalysis).toBe(true);
  }, 60000);
});
