import { describe, it, expect } from "vitest";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createServer } from "../../src/mcp/server.js";
import { createSessions } from "../../src/mcp/sessions.js";

const viewport = { width: 390, height: 844 };

function fakePage(overrides = {}) {
  return { on() {}, setDefaultTimeout() {}, ...overrides };
}

function fakeContext(overrides = {}) {
  const state = { closed: false };
  const context = {
    state,
    newPage: async () => fakePage(),
    close: async () => {
      state.closed = true;
    },
    ...overrides,
  };
  return context;
}

describe("createSessions", () => {
  it("fails without launching Chromium when the signal is already aborted", async () => {
    let launches = 0;
    const sessions = createSessions({
      launchBrowser: async () => {
        launches++;
        return { newContext: async () => fakeContext(), close: async () => {} };
      },
    });
    const controller = new AbortController();
    controller.abort("cancelled");
    await expect(sessions.create({ viewport, signal: controller.signal })).rejects.toThrow(/cancelled/i);
    expect(launches).toBe(0);
    await sessions.closeAll();
  });

  it("skips creating a context when the signal aborts during browser launch", async () => {
    const controller = new AbortController();
    let contexts = 0;
    const sessions = createSessions({
      launchBrowser: async () => {
        controller.abort("cancelled");
        return {
          newContext: async () => {
            contexts++;
            return fakeContext();
          },
          close: async () => {},
        };
      },
    });
    await expect(sessions.create({ viewport, signal: controller.signal })).rejects.toThrow(/cancelled/i);
    expect(contexts).toBe(0);
    await sessions.closeAll();
  });

  it("closes the context and frees the page slot when the signal aborts during newContext", async () => {
    const controller = new AbortController();
    const firstContext = fakeContext();
    const secondContext = fakeContext();
    let next = 0;
    const contexts = [firstContext, secondContext];
    const sessions = createSessions({
      maxPages: 1,
      idleMs: 60000,
      launchBrowser: async () => ({
        newContext: async () => {
          const ctx = contexts[next++];
          if (next === 1) controller.abort("cancelled");
          return ctx;
        },
        close: async () => {},
      }),
    });
    await expect(sessions.create({ viewport, signal: controller.signal })).rejects.toThrow(/cancelled/i);
    expect(firstContext.state.closed).toBe(true);

    const session = await sessions.create({ viewport });
    expect(session.context).toBe(secondContext);
    await sessions.closeAll();
  });

  it("closes the context when the signal aborts during newPage", async () => {
    const controller = new AbortController();
    const context = fakeContext({
      newPage: async () => {
        controller.abort("cancelled");
        return fakePage();
      },
    });
    const sessions = createSessions({
      launchBrowser: async () => ({ newContext: async () => context, close: async () => {} }),
    });
    await expect(sessions.create({ viewport, signal: controller.signal })).rejects.toThrow(/cancelled/i);
    expect(context.state.closed).toBe(true);
    await sessions.closeAll();
  });

  it("closes the context when newPage throws", async () => {
    const context = fakeContext({
      newPage: async () => {
        throw new Error("newPage boom");
      },
    });
    const sessions = createSessions({
      launchBrowser: async () => ({ newContext: async () => context, close: async () => {} }),
    });
    await expect(sessions.create({ viewport })).rejects.toThrow("newPage boom");
    expect(context.state.closed).toBe(true);
    await sessions.closeAll();
  });

  it("closes the context when setDefaultTimeout throws", async () => {
    const context = fakeContext({
      newPage: async () =>
        fakePage({
          setDefaultTimeout() {
            throw new Error("timeout boom");
          },
        }),
    });
    const sessions = createSessions({
      launchBrowser: async () => ({ newContext: async () => context, close: async () => {} }),
    });
    await expect(sessions.create({ viewport })).rejects.toThrow("timeout boom");
    expect(context.state.closed).toBe(true);
    await sessions.closeAll();
  });

  it("does not reject from closeAll when a pending launch fails", async () => {
    let rejectLaunch;
    const sessions = createSessions({
      launchBrowser: () =>
        new Promise((_, reject) => {
          rejectLaunch = reject;
        }),
    });
    const creating = sessions.create({ viewport }).catch(() => {});
    const closing = sessions.closeAll();
    rejectLaunch(new Error("Chromium launch failed"));
    await creating;
    await expect(closing).resolves.toBeUndefined();
  });

  it("closes the context and does not register a session if closeAll runs during newContext", async () => {
    let resolveContext;
    const context = fakeContext();
    const sessions = createSessions({
      launchBrowser: async () => ({
        newContext: () =>
          new Promise((resolve) => {
            resolveContext = () => resolve(context);
          }),
        close: async () => {},
      }),
    });
    const creating = sessions.create({ viewport });
    await new Promise((resolve) => setImmediate(resolve));
    const closing = sessions.closeAll();
    resolveContext();
    await expect(creating).rejects.toThrow(/closed/i);
    await closing;
    expect(context.state.closed).toBe(true);
  });

  // Chromium can stop answering at any step: the cancel must not wait for the step to end
  it("stops waiting for a launch that never answers when the signal aborts", async () => {
    const controller = new AbortController();
    const sessions = createSessions({ launchBrowser: () => new Promise(() => {}) });
    const creating = sessions.create({ viewport, signal: controller.signal });
    setTimeout(() => controller.abort("cancelled"), 10);
    await expect(creating).rejects.toThrow(/cancelled/i);
  });

  it("stops waiting for newContext when the signal aborts, frees the slot and closes the context that arrives late", async () => {
    const controller = new AbortController();
    const late = fakeContext();
    const next = fakeContext();
    let arrive;
    const answers = [new Promise((resolve) => (arrive = () => resolve(late))), Promise.resolve(next)];
    const sessions = createSessions({
      maxPages: 1,
      launchBrowser: async () => ({ newContext: () => answers.shift(), close: async () => {} }),
    });
    const creating = sessions.create({ viewport, signal: controller.signal });
    setTimeout(() => controller.abort("cancelled"), 10);
    await expect(creating).rejects.toThrow(/cancelled/i);

    const session = await sessions.create({ viewport });
    expect(session.context).toBe(next);
    arrive();
    await expect.poll(() => late.state.closed).toBe(true);
    expect(next.state.closed).toBe(false);
    await sessions.closeAll();
  });

  it("stops waiting for newPage when the signal aborts, even if closing the context never answers", async () => {
    const controller = new AbortController();
    let closes = 0;
    const context = fakeContext({
      newPage: () => new Promise(() => {}),
      close: () => {
        closes++;
        return new Promise(() => {});
      },
    });
    const sessions = createSessions({
      launchBrowser: async () => ({ newContext: async () => context, close: async () => {} }),
    });
    const creating = sessions.create({ viewport, signal: controller.signal });
    setTimeout(() => controller.abort("cancelled"), 10);
    await expect(creating).rejects.toThrow(/cancelled/i);
    expect(closes).toBe(1);
  });
});

describe("open_page with a Chromium that stops answering", () => {
  it("fails at the limit of the call and gives its turn to the next one", async () => {
    let contexts = 0;
    const launchBrowser = async () => ({
      newContext: () => {
        contexts++;
        return new Promise(() => {});
      },
      close: async () => {},
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createServer({ launchBrowser, callLimitMs: 100, maxPages: 1 }).connect(serverTransport);
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(clientTransport);
    try {
      const open = () => client.callTool({ name: "open_page", arguments: { url: "http://127.0.0.1/", track: ["INP"] } });
      for (const result of await Promise.all([open(), open()])) {
        expect(result.isError).toBe(true);
        expect(result.content[0].text).toBe("Opening the page failed: The page did not answer within 0.1 seconds");
      }
      expect(contexts).toBe(2);
    } finally {
      await client.close();
    }
  });
});
