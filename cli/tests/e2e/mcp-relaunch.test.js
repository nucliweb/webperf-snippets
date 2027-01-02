import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { launchChromium } from "../../src/browser.js";
import { createServer } from "../../src/mcp/server.js";
import { startContractServers } from "../helpers/contract.js";

// A real Chromium that crashes (SIGKILL) or freezes (SIGSTOP) between two calls: the server launches
// another one, so the client does not have to restart the server.
let servers;
let client;
let launched;

beforeAll(async () => {
  servers = await startContractServers();
}, 30000);

afterAll(async () => {
  await servers.close();
});

async function pidOf(browser) {
  const session = await browser.newBrowserCDPSession();
  const { processInfo } = await session.send("SystemInfo.getProcessInfo");
  return processInfo.find(({ type }) => type === "browser").id;
}

afterEach(async () => {
  await client?.close();
  client = undefined;
  // A test that failed can leave a frozen Chromium, which answers no close
  for (const { browser, pid } of launched) if (browser.isConnected()) process.kill(pid, "SIGKILL");
});

async function connect(options = {}) {
  launched = [];
  const launchBrowser = async () => {
    const browser = await launchChromium();
    launched.push({ browser, pid: await pidOf(browser) });
    return browser;
  };
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createServer({ launchBrowser, answerMs: 3000, ...options }).connect(serverTransport);
  client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientTransport);
}

const call = (name, args) => client.callTool({ name, arguments: args });
const open = () => call("open_page", { url: `${servers.base}/slow-click`, track: ["INP"], waitMs: 0 });
const disconnected = (browser) => expect.poll(() => browser.isConnected(), { timeout: 5000 }).toBe(false);

describe("a Chromium lost between calls", () => {
  it("is replaced after a crash, and its page says what happened", async () => {
    await connect({ maxPages: 1 });
    const { sessionId } = (await open()).structuredContent;
    const [{ browser, pid }] = launched;
    process.kill(pid, "SIGKILL");
    await disconnected(browser);

    const read = await call("read_results", { sessionId });
    expect(read.isError).toBe(true);
    expect(read.content[0].text).toMatch(/Chromium.*open_page/);
    expect((await open()).isError).toBeFalsy();
    expect(launched).toHaveLength(2);
  }, 60000);

  it.skipIf(process.platform === "win32")("is killed and replaced by the open_page that finds it frozen", async () => {
    await connect();
    await open();
    const [{ browser, pid }] = launched;
    process.kill(pid, "SIGSTOP");

    expect((await open()).isError).toBeFalsy();
    expect(launched).toHaveLength(2);
    await disconnected(browser);
  }, 60000);

  it.skipIf(process.platform === "win32")("does not hold up the queue when it freezes under an interaction", async () => {
    await connect({ callLimitMs: 8000 });
    const { sessionId } = (await open()).structuredContent;
    process.kill(launched[0].pid, "SIGSTOP");

    const [interacted, opened] = await Promise.all([call("interact", { sessionId, steps: [{ action: "click", selector: "#slow" }] }), open()]);
    expect(interacted.isError).toBe(true);
    expect(opened.isError).toBeFalsy();
    expect(launched).toHaveLength(2);
  }, 60000);

  // No step of Playwright is in progress to time out: only the kill ends what the call waits for
  it.skipIf(process.platform === "win32")("does not hold up the queue when it freezes during a wait step", async () => {
    await connect({ callLimitMs: 6000 });
    const { sessionId } = (await open()).structuredContent;
    const interacting = call("interact", { sessionId, steps: [{ action: "wait", ms: 1500 }] });
    const opening = open();
    setTimeout(() => process.kill(launched[0].pid, "SIGSTOP"), 500);

    const interacted = await interacting;
    expect(interacted.isError).toBe(true);
    expect(interacted.content[0].text).toMatch(/did not answer.*open_page/);
    expect((await opening).isError).toBeFalsy();
    expect(launched).toHaveLength(2);
  }, 60000);

  it("is what read_results reports when it crashes during the read", async () => {
    await connect();
    const { sessionId } = (await open()).structuredContent;
    const reading = call("read_results", { sessionId });
    process.kill(launched[0].pid, "SIGKILL");

    const read = await reading;
    expect(read.isError).toBe(true);
    expect(read.content[0].text).toMatch(/was closed because Chromium.*open_page/);
  }, 60000);

  it.skipIf(process.platform === "win32")("ends read_results at the limit of the call when it is frozen", async () => {
    await connect({ callLimitMs: 6000 });
    const { sessionId } = (await open()).structuredContent;
    process.kill(launched[0].pid, "SIGSTOP");

    const read = await call("read_results", { sessionId });
    expect(read.isError).toBe(true);
    expect(read.content[0].text).toMatch(/did not answer within 6 seconds.*open_page/);
    expect((await open()).isError).toBeFalsy();
    expect(launched).toHaveLength(2);
  }, 30000);
});
