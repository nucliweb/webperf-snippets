import { randomUUID } from "node:crypto";

// A failure of a session tool the model can act on: an unknown or closed page, or too many open pages
export class SessionError extends Error {}

const duration = (ms) => (ms >= 60000 ? `${ms / 60000} minutes` : `${ms / 1000} seconds`);
const cancelled = () => new Error("The caller cancelled opening the page");

// The answer of a step of Chromium, or a failure as soon as the signal aborts: Chromium can stop
// answering, and the call that waits for it holds up the queue
function untilAborted(step, signal) {
  if (!signal) return step;
  return new Promise((resolve, reject) => {
    const stop = () => reject(cancelled());
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
    step.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

// The pages an MCP connection keeps open between calls. They share one Chromium, launched with the
// first page, and each page has its own browser context, so pages share no cookies or storage. A page
// left unused for `idleMs` closes on its own, and closeAll() closes every page and Chromium.
export function createSessions({ launchBrowser, maxPages = 3, idleMs = 10 * 60 * 1000 }) {
  let browser = null;
  const open = new Map();
  const closedWhileIdle = new Set();
  let opening = 0;

  const ids = () => [...open.keys()].join(", ") || "none";

  function touch(session) {
    clearTimeout(session.timer);
    session.timer = setTimeout(() => {
      closedWhileIdle.add(session.id);
      close(session.id);
    }, idleMs);
    // The timer alone must not keep the process alive
    session.timer.unref?.();
  }

  // Opens a context and a page. An aborted signal (the client cancelled the call, or its limit came)
  // ends the wait for Chromium and closes the context, which makes any navigation in progress fail.
  async function create({ viewport, signal }) {
    if (signal?.aborted) throw cancelled();
    if (open.size + opening >= maxPages) {
      throw new SessionError(`${maxPages} pages are open already (${ids()}). Close one with close_page first.`);
    }
    opening++;
    try {
      // A launch that fails (Chromium not installed yet) is not kept: the next page launches again
      if (!browser) {
        const pending = launchBrowser().catch((err) => {
          if (browser === pending) browser = null;
          throw err;
        });
        browser = pending;
      }
      const launched = browser;
      const resolvedBrowser = await untilAborted(launched, signal);
      if (signal?.aborted) throw cancelled();
      if (browser !== launched) throw new SessionError("The session was closed while the browser was starting.");
      const arriving = resolvedBrowser.newContext({ viewport });
      const context = await untilAborted(arriving, signal).catch((err) => {
        // After an abort the context can still arrive, and nobody else would close it
        arriving.then((late) => late.close()).catch(() => {});
        throw err;
      });
      try {
        if (signal?.aborted) throw cancelled();
        if (browser !== launched) throw new SessionError("The session was closed while the page was opening.");
        const page = await untilAborted(context.newPage(), signal);
        if (signal?.aborted) throw cancelled();
        if (browser !== launched) throw new SessionError("The session was closed while the page was opening.");
        const session = { id: randomUUID(), context, page, pageErrors: [], tracking: [], hadInput: false };
        page.on("pageerror", (err) => session.pageErrors.push(err.message));
        // Actions on a page that is still open answer within seconds, not the 30 s of Playwright
        page.setDefaultTimeout(5000);
        const cancel = () => close(session.id);
        signal?.addEventListener("abort", cancel, { once: true });
        session.stopListening = () => signal?.removeEventListener("abort", cancel);
        open.set(session.id, session);
        touch(session);
        return session;
      } catch (err) {
        const closing = context.close().catch(() => {});
        // A Chromium that stopped answering may not answer the close either
        if (!signal?.aborted) await closing;
        throw err;
      }
    } finally {
      opening--;
    }
  }

  function get(id) {
    const session = open.get(id);
    if (session) {
      touch(session);
      return session;
    }
    if (closedWhileIdle.has(id)) {
      throw new SessionError(`The page ${id} was closed after ${duration(idleMs)} without use. Open it again with open_page.`);
    }
    throw new SessionError(`No open page has the id ${id} (open: ${ids()}). Open one with open_page.`);
  }

  async function close(id) {
    const session = open.get(id);
    if (!session) return false;
    open.delete(id);
    clearTimeout(session.timer);
    session.stopListening();
    await session.context.close().catch(() => {});
    return true;
  }

  async function closeAll() {
    await Promise.all([...open.keys()].map(close));
    if (browser) {
      const launched = browser;
      browser = null;
      const resolved = await launched.catch(() => null);
      await resolved?.close().catch(() => {});
    }
  }

  return { create, get, close, closeAll };
}
