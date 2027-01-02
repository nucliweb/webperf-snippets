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

// A browser as Playwright gives it: crash() is a crash, and a step replaced with `never` a freeze
const never = () => new Promise(() => {});
function fakeBrowser(overrides = {}) {
  const listeners = [];
  const browser = {
    contexts: [],
    on: (event, listener) => event === "disconnected" && listeners.push(listener),
    newContext: async () => {
      const context = fakeContext();
      browser.contexts.push(context);
      return context;
    },
    close: async () => {},
    crash: () => listeners.forEach((listener) => listener()),
    ...overrides,
  };
  return browser;
}

// Sessions that launch these browsers in order, and the ones they killed
function sessionsOf(browsers, options = {}) {
  const launched = [];
  const killed = [];
  const sessions = createSessions({
    answerMs: 30,
    launchBrowser: async () => {
      const browser = browsers[launched.length];
      launched.push(browser);
      return browser;
    },
    killerOf: (browser) => () => killed.push(browser),
    ...options,
  });
  return { sessions, launched, killed };
}

describe("a Chromium that is lost", () => {
  it("is launched again for the next page after a crash, which frees the places of its pages", async () => {
    const [first, second] = [fakeBrowser(), fakeBrowser()];
    const { sessions, launched } = sessionsOf([first, second], { maxPages: 1 });
    const lost = await sessions.create({ viewport });
    first.crash();
    expect(() => sessions.get(lost.id)).toThrow(/Chromium.*open_page/);
    const session = await sessions.create({ viewport });
    expect(launched).toEqual([first, second]);
    expect(session.context).toBe(second.contexts[0]);
    await sessions.closeAll();
  });

  it.each([
    ["newContext", { newContext: never }],
    ["newPage", { newContext: async () => fakeContext({ newPage: never, close: never }) }],
  ])("is killed and launched again in the same call when %s does not answer", async (_, frozen) => {
    const [first, second] = [fakeBrowser(frozen), fakeBrowser()];
    const { sessions, killed } = sessionsOf([first, second]);
    const session = await sessions.create({ viewport });
    expect(session.context).toBe(second.contexts[0]);
    expect(killed).toEqual([first]);
    await sessions.closeAll();
  });

  it("is launched again only once per call", async () => {
    const browsers = [1, 2, 3].map(() => fakeBrowser({ newContext: never }));
    const { sessions, launched, killed } = sessionsOf(browsers);
    await expect(sessions.create({ viewport })).rejects.toThrow(/Chromium.*twice/);
    expect(launched).toHaveLength(2);
    expect(killed).toHaveLength(2);
  });

  it("is not launched again for a caller that cancelled", async () => {
    const controller = new AbortController();
    const { sessions, launched, killed } = sessionsOf([fakeBrowser({ newContext: never })], { answerMs: 200 });
    const creating = sessions.create({ viewport, signal: controller.signal });
    setTimeout(() => controller.abort("cancelled"), 10);
    await expect(creating).rejects.toThrow(/cancelled/i);
    expect(launched).toHaveLength(1);
    expect(killed).toHaveLength(0);
  });

  it("is killed when closing a page does not answer, and the close ends", async () => {
    const first = fakeBrowser({ newContext: async () => fakeContext({ close: never }) });
    const second = fakeBrowser();
    const { sessions, killed } = sessionsOf([first, second]);
    const closing = await sessions.create({ viewport });
    const other = await sessions.create({ viewport });
    expect(await sessions.close(closing.id)).toBe(true);
    expect(killed).toEqual([first]);
    expect(() => sessions.get(other.id)).toThrow(/Chromium/);
    expect((await sessions.create({ viewport })).context).toBe(second.contexts[0]);
    await sessions.closeAll();
  });

  it("is killed when it does not answer the close of closeAll", async () => {
    const browser = fakeBrowser({ close: never });
    const { sessions, killed } = sessionsOf([browser]);
    await sessions.create({ viewport });
    await sessions.closeAll();
    expect(killed).toEqual([browser]);
  });

  it("keeps a Chromium that fails to open a page but answers", async () => {
    let calls = 0;
    const browser = fakeBrowser();
    const { newContext } = browser;
    browser.newContext = async () => {
      if (++calls === 1) throw new Error("bad option");
      return newContext();
    };
    const { sessions, launched, killed } = sessionsOf([browser]);
    await expect(sessions.create({ viewport })).rejects.toThrow("bad option");
    await sessions.create({ viewport });
    expect(launched).toHaveLength(1);
    expect(killed).toHaveLength(0);
    await sessions.closeAll();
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
