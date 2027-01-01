import { describe, it, expect, vi } from "vitest";
import { createSessions } from "../../src/mcp/sessions.js";

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function fakePage() {
  return {
    on: vi.fn(),
    setDefaultTimeout: vi.fn(),
  };
}

describe("MCP sessions lifecycle and abort cleanup (#543)", () => {
  it("closes a late-resolved context and frees the slot when aborted during newContext()", async () => {
    const ctxDeferred = deferred();
    const ctxStarted = deferred();
    const lateContext = {
      newPage: vi.fn(async () => fakePage()),
      close: vi.fn(async () => {}),
    };
    const browser = {
      newContext: vi.fn(() => {
        ctxStarted.resolve();
        return ctxDeferred.promise;
      }),
      close: vi.fn(async () => {}),
    };
    const sessions = createSessions({ launchBrowser: async () => browser, maxPages: 1 });
    const ac = new AbortController();

    const pending = sessions.create({ viewport: { width: 1280, height: 720 }, signal: ac.signal });
    await ctxStarted.promise;
    ac.abort();

    await expect(pending).rejects.toThrow();

    // When the slow newContext() finally resolves, it must be closed and must not hold a slot.
    ctxDeferred.resolve(lateContext);
    await Promise.resolve();
    await Promise.resolve();
    expect(lateContext.close).toHaveBeenCalledTimes(1);

    // The single slot is free again.
    browser.newContext.mockResolvedValueOnce({
      newPage: async () => fakePage(),
      close: async () => {},
    });
    const next = await sessions.create({ viewport: { width: 1280, height: 720 } });
    expect(next.id).toBeTruthy();
    await sessions.closeAll();
  });

  it("closes the browser context when newPage() throws", async () => {
    const context = {
      newPage: vi.fn(async () => {
        throw new Error("target crashed");
      }),
      close: vi.fn(async () => {}),
    };
    const browser = {
      newContext: vi.fn(async () => context),
      close: vi.fn(async () => {}),
    };
    const sessions = createSessions({ launchBrowser: async () => browser, maxPages: 1 });

    await expect(sessions.create({ viewport: { width: 1280, height: 720 } })).rejects.toThrow("target crashed");
    expect(context.close).toHaveBeenCalledTimes(1);

    // Slot was freed and a subsequent create succeeds.
    browser.newContext.mockResolvedValueOnce({
      newPage: async () => fakePage(),
      close: async () => {},
    });
    const ok = await sessions.create({ viewport: { width: 1280, height: 720 } });
    expect(ok.id).toBeTruthy();
    await sessions.closeAll();
  });

  it("rejects promptly when newContext() hangs forever and the signal aborts", async () => {
    const browser = {
      newContext: vi.fn(() => new Promise(() => {})),
      close: vi.fn(async () => {}),
    };
    const sessions = createSessions({ launchBrowser: async () => browser, maxPages: 1 });
    const ac = new AbortController();

    const pending = sessions.create({ viewport: { width: 1280, height: 720 }, signal: ac.signal });
    await Promise.resolve();
    ac.abort(new Error("timed out"));

    await expect(pending).rejects.toThrow("timed out");
    await sessions.closeAll();
  });

  it("does not reject closeAll() when called while launchBrowser() fails", async () => {
    const launch = deferred();
    const sessions = createSessions({ launchBrowser: () => launch.promise, maxPages: 1 });

    const createPromise = sessions.create({ viewport: { width: 1280, height: 720 } }).catch((err) => err);
    const closePromise = sessions.closeAll();

    launch.reject(new Error("chromium missing"));

    const createErr = await createPromise;
    expect(createErr).toBeInstanceOf(Error);
    expect(createErr.message).toBe("chromium missing");
    await expect(closePromise).resolves.toBeUndefined();
  });
});
