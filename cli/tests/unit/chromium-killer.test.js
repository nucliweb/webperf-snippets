import { describe, it, expect } from "vitest";
import { chromiumKiller } from "../../src/browser.js";

const settled = () => new Promise((resolve) => setImmediate(resolve));

function fakeBrowser({ connected = true, send } = {}) {
  const processInfo = [{ type: "renderer", id: 11 }, { type: "browser", id: 10 }];
  return {
    isConnected: () => connected,
    newBrowserCDPSession: async () => ({ send: send ?? (async () => ({ processInfo })), detach: async () => {} }),
  };
}

describe("chromiumKiller", () => {
  it("kills the process of the browser", async () => {
    const killed = [];
    const kill = chromiumKiller(fakeBrowser(), { kill: (pid) => killed.push(pid) });
    await settled();
    kill();
    expect(killed).toEqual([10]);
  });

  it("kills nothing once Chromium is gone, when another process can have its id", async () => {
    const killed = [];
    const kill = chromiumKiller(fakeBrowser({ connected: false }), { kill: (pid) => killed.push(pid) });
    await settled();
    kill();
    expect(killed).toEqual([]);
  });

  it("does nothing when Chromium does not give its process id", async () => {
    const killed = [];
    const send = async () => {
      throw new Error("not supported");
    };
    const kill = chromiumKiller(fakeBrowser({ send }), { kill: (pid) => killed.push(pid) });
    await settled();
    kill();
    expect(killed).toEqual([]);
  });

  it("does not fail when the process ended in the meantime", async () => {
    const kill = chromiumKiller(fakeBrowser(), {
      kill: () => {
        throw new Error("ESRCH");
      },
    });
    await settled();
    expect(kill).not.toThrow();
  });
});
