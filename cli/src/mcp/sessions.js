import { randomUUID } from "node:crypto";
import { chromiumKiller } from "../browser.js";

// A failure of a session tool the model can act on: an unknown or closed page, or too many open pages
export class SessionError extends Error {}

// Chromium crashed or stopped answering while it opened a page
class ChromiumLostError extends SessionError {}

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
//
// A Chromium that crashes, or takes longer than `answerMs` to open or close a page, is lost: it is killed,
// its pages are gone, and the next page launches another. Both take milliseconds, whatever the page does,
// so the limit is far beyond a slow machine: a wrong guess would close the other pages.
export function createSessions({ launchBrowser, killerOf = chromiumKiller, maxPages = 3, idleMs = 10 * 60 * 1000, answerMs = 15000 }) {
  // The launch in use, a promise of { instance, kill }
  let browser = null;
  const lost = new WeakSet();
  const open = new Map();
  // Why a page closed without close_page, by its id
  const closedBecause = new Map();
  let opening = 0;

  const ids = () => [...open.keys()].join(", ") || "none";

  function touch(session) {
    clearTimeout(session.timer);
    session.timer = setTimeout(() => {
      closedBecause.set(session.id, `was closed after ${duration(idleMs)} without use`);
      close(session.id);
    }, idleMs);
    // The timer alone must not keep the process alive
    session.timer.unref?.();
  }

  function launch() {
    const pending = launchBrowser().then(
      (instance) => {
        instance.on?.("disconnected", () => lose(pending));
        return { instance, kill: killerOf(instance) };
      },
      (err) => {
        // A launch that fails (Chromium not installed yet) is not kept: the next page launches again
        if (browser === pending) browser = null;
        throw err;
      }
    );
    return pending;
  }

  // Gives up a Chromium: every open page is one of its pages
  function lose(launched) {
    if (browser !== launched) return;
    browser = null;
    lost.add(launched);
    for (const session of open.values()) {
      forget(session);
      closedBecause.set(session.id, "was closed because Chromium crashed or stopped answering");
    }
    launched.then(({ kill }) => kill());
  }

  // Waits for a step that closes something, and calls `giveUp` if it takes longer than `answerMs`
  async function closed(step, giveUp) {
    let timer;
    const late = new Promise((resolve) => {
      timer = setTimeout(() => {
        giveUp();
        resolve();
      }, answerMs);
    });
    await Promise.race([step.catch(() => {}), late]);
    clearTimeout(timer);
  }

  async function create({ viewport, signal }) {
    if (signal?.aborted) throw cancelled();
    if (open.size + opening >= maxPages) {
      throw new SessionError(`${maxPages} pages are open already (${ids()}). Close one with close_page first.`);
    }
    opening++;
    try {
      // The Chromium in use can turn out to be lost only now, and a new one opens the page in the same call
      return await openPage({ viewport, signal }).catch((err) => {
        if (err instanceof ChromiumLostError) return openPage({ viewport, signal });
        throw err;
      });
    } finally {
      opening--;
    }
  }

  // Opens a context and a page. An aborted signal (the client cancelled the call, or its limit came)
  // ends the wait for Chromium and closes the context, which makes any navigation in progress fail.
  async function openPage({ viewport, signal }) {
    browser ??= launch();
    const launched = browser;
    const { instance } = await untilAborted(launched, signal);
    if (signal?.aborted) throw cancelled();

    const frozen = new AbortController();
    const timer = setTimeout(() => {
      lose(launched);
      frozen.abort();
    }, answerMs);
    const stop = signal ? AbortSignal.any([signal, frozen.signal]) : frozen.signal;
    const checkOpening = () => {
      if (stop.aborted) throw cancelled();
      if (browser !== launched) throw new SessionError("The session was closed while the page was opening.");
    };
    try {
      checkOpening();
      const arriving = instance.newContext({ viewport });
      const context = await untilAborted(arriving, stop).catch((err) => {
        // After an abort the context can still arrive, and nobody else would close it
        arriving.then((late) => late.close()).catch(() => {});
        throw err;
      });
      try {
        checkOpening();
        const page = await untilAborted(context.newPage(), stop);
        checkOpening();
        const session = { id: randomUUID(), launched, context, page, pageErrors: [], tracking: [], hadInput: false };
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
        const closing = closed(context.close(), () => lose(launched));
        // A Chromium that stopped answering may not answer the close either
        if (!stop.aborted) await closing;
        throw err;
      }
    } catch (err) {
      if (!signal?.aborted && lost.has(launched)) {
        throw new ChromiumLostError("Chromium crashed or stopped answering twice while it opened the page. Try again with open_page.");
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  function get(id) {
    const session = open.get(id);
    if (session) {
      touch(session);
      return session;
    }
    if (closedBecause.has(id)) {
      throw new SessionError(`The page ${id} ${closedBecause.get(id)}. Open it again with open_page.`);
    }
    throw new SessionError(`No open page has the id ${id} (open: ${ids()}). Open one with open_page.`);
  }

  function forget(session) {
    open.delete(session.id);
    clearTimeout(session.timer);
    session.stopListening();
  }

  async function close(id) {
    const session = open.get(id);
    if (!session) return false;
    forget(session);
    await closed(session.context.close(), () => lose(session.launched));
    return true;
  }

  async function closeAll() {
    await Promise.all([...open.keys()].map(close));
    if (browser) {
      const launched = browser;
      browser = null;
      const resolved = await launched.catch(() => null);
      if (resolved) await closed(resolved.instance.close(), resolved.kill);
    }
  }

  return { create, get, close, closeAll };
}
