import { randomUUID } from "node:crypto";

// A failure of a session tool the model can act on: an unknown or closed page, or too many open pages
export class SessionError extends Error {}

const duration = (ms) => (ms >= 60000 ? `${ms / 60000} minutes` : `${ms / 1000} seconds`);

const abortError = (signal) => signal?.reason ?? new DOMException("Aborted", "AbortError");

// Resolves with `promise`, or rejects immediately if `signal` aborts first. If `promise` settles
// after an abort, `onLateResolve` cleans up the late resource and late rejections are swallowed.
function raceAbort(promise, signal, onLateResolve) {
  if (!signal) return promise;
  if (signal.aborted) {
    promise.then((value) => onLateResolve?.(value), () => {});
    return Promise.reject(abortError(signal));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      reject(abortError(signal));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        if (settled) {
          onLateResolve?.(value);
          return;
        }
        settled = true;
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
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

  // Opens a context and a page. An aborted signal (the client cancelled the call) aborts pending
  // launch/context/page creation immediately and closes any opened context so no slot is leaked.
  async function create({ viewport, signal } = {}) {
    if (signal?.aborted) throw abortError(signal);
    if (open.size + opening >= maxPages) {
      throw new SessionError(`${maxPages} pages are open already (${ids()}). Close one with close_page first.`);
    }
    opening++;
    let context = null;
    try {
      // A launch that fails (Chromium not installed yet) is not kept: the next page launches again
      browser ??= launchBrowser().catch((err) => {
        browser = null;
        throw err;
      });
      const instance = await raceAbort(browser, signal);
      context = await raceAbort(
        instance.newContext({ viewport }),
        signal,
        (lateContext) => lateContext?.close?.().catch(() => {})
      );
      const page = await raceAbort(context.newPage(), signal);
      if (signal?.aborted) throw abortError(signal);
      const session = { id: randomUUID(), context, page, pageErrors: [], tracking: [], hadInput: false };
      page.on("pageerror", (err) => session.pageErrors.push(err.message));
      // Actions on a page that is still open answer within seconds, not the 30 s of Playwright
      page.setDefaultTimeout(5000);
      const cancel = () => close(session.id);
      signal?.addEventListener("abort", cancel, { once: true });
      session.stopListening = () => signal?.removeEventListener("abort", cancel);
      open.set(session.id, session);
      context = null;
      touch(session);
      return session;
    } catch (err) {
      if (context) await context.close().catch(() => {});
      throw err;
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
      const instance = await launched.catch(() => null);
      if (instance) await instance.close().catch(() => {});
    }
  }

  return { create, get, close, closeAll };
}
