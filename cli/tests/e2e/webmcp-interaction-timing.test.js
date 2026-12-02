import assert from "node:assert/strict";
import { createContext, runInContext } from "node:vm";
import { loadSnippet } from "../../src/load-snippet.js";

// Use the same cases in the CLI's Vitest suite and with node --test.
const { describe, it } = process.env.VITEST ? await import("vitest") : await import("node:test");
const source = loadSnippet("Interaction/WebMCP-Interaction-Timing");
const getter = "getWebMCPTimingSummary";
const loaf = "long-animation-frame";

function page(types = [loaf, "event"], rejected = []) {
  const observers = new Map();
  class Observer {
    static supportedEntryTypes = types;
    constructor(callback) { this.callback = callback; }
    observe({ type }) {
      assert.ok(types.includes(type));
      if (rejected.includes(type)) throw new Error("Observer could not start");
      if (!observers.has(type)) observers.set(type, new Set());
      observers.get(type).add(this);
    }
    disconnect() {
      for (const active of observers.values()) active.delete(this);
    }
  }
  const modelContext = Object.assign(new EventTarget(), { ontoolactivated: null, ontoolcancel: null });
  const form = { getAttribute: () => "search", hasAttribute: () => false };
  const window = Object.assign(new EventTarget(), { PerformanceObserver: Observer });
  const document = { modelContext, querySelectorAll: () => [form] };
  const context = createContext({ window, document, navigator: {}, PerformanceObserver: Observer, performance: { now: () => 1000 } });
  return {
    window, modelContext, document, context, observers,
    run: () => runInContext(source, context),
    summary: () => structuredClone(window[getter]()),
    emit(type, ...entries) {
      for (const observer of observers.get(type) ?? []) observer.callback({ getEntries: () => entries });
    },
  };
}

const script = (startTime, duration, invoker = "ToolExecuteCallback") => ({ invoker, startTime, duration });
const frame = (...scripts) => ({ startTime: 1000, duration: 500, blockingDuration: 300, scripts });
const click = (interactionId, startTime, processingStart, name = "click") =>
  ({ name, interactionId, startTime, processingStart, duration: processingStart - startTime + 16 });
const dispatch = (target, type) =>
  target.dispatchEvent(Object.assign(new Event(type), { toolName: "search" }));

describe("WebMCP interaction timing", () => {
  it("groups events across batches and counts each overlapping interaction once, in either delivery order", () => {
    for (const framesFirst of [true, false]) {
      const p = page();
      const first = p.run();
      assert.equal(first.status, "tracking");
      assert.equal(first.getDataFn, getter);
      assert.equal(first.count, 0);
      assert.equal(p.summary().status, "ok");
      assert.equal(p.summary().details.declarativeFormCount, 1);

      const emitFrames = () => p.emit(loaf, frame(script(1100.125, 12), script(1101, 10)));
      if (framesFirst) emitFrames();
      p.emit("event", click(7, 1000.25, 1100.25, "pointerdown"));
      p.emit("event", click(7, 1200, 1350), click(8, 1002, 1102), click(9, 1003, 1102.99), click(0, 1000, 1500));
      if (!framesFirst) emitFrames();
      const { count, details, issues } = p.summary();
      assert.equal(details.toolCallbackLoafCount, 1);
      assert.equal(details.delayedInteractionCount, 2);
      assert.equal(details.overlappingInteractionCount, 2);
      assert.equal(count, 3);
      assert.equal(issues.length, 1);
      assert.equal(issues[0].code, "webmcp-concurrent-inp-delay");
      assert.match(issues[0].message, /overlap/i);
      const interaction = details.delayedInteractions.find((i) => i.interactionId === 7);
      assert.equal(interaction.maxInputDelayMs, 150);
      assert.equal(interaction.overlap.event, "pointerdown");
      assert.equal(interaction.overlap.scriptStartMs, 1100.125);
    }
  });

  it("keeps disjoint delays, touching endpoints, gaps and unrelated scripts out of overlap", () => {
    const p = page();
    p.run();
    dispatch(p.modelContext, "toolactivated");
    p.emit(loaf, frame(script(1100, 10), script(1300, 0), script(1250, 12, "TimerHandler:setTimeout")),
      frame(script(1250, 12, "Function"), { name: "ToolExecuteCallback", startTime: 1250, duration: 12 }));
    p.emit("event", click(1, 60000, 60101), click(2, 1000, 1100), click(2, 1110, 1210),
      click(3, 1201, 1351));
    const { details, issues } = p.summary();
    assert.equal(details.toolActivationCount, 1);
    assert.equal(details.toolCallbackLoafCount, 1);
    assert.equal(details.delayedInteractionCount, 3);
    assert.equal(details.overlappingInteractionCount, 0);
    assert.deepEqual(issues, []);
  });

  it("replaces both observers and listeners, preserving the page's own listeners", () => {
    const p = page();
    let pageActivations = 0;
    p.modelContext.addEventListener("toolactivated", () => { pageActivations++; });
    p.run();
    const old = p.window[getter];
    dispatch(p.modelContext, "toolactivated");
    assert.equal(old().details.toolActivationCount, 1);
    assert.equal(p.run().count, 0);
    dispatch(p.modelContext, "toolactivated");
    dispatch(p.modelContext, "toolcancel");
    assert.equal(old().count, 1);
    assert.equal(pageActivations, 2);
    for (const type of [loaf, "event"]) assert.equal(p.observers.get(type).size, 1);
    p.emit(loaf, frame(script(1000, 10)));
    const { count, details } = p.summary();
    assert.equal(count, 3);
    assert.equal(details.toolActivationCount, 1);
    assert.equal(details.toolCancelCount, 1);
    assert.deepEqual(details.toolEvents.map(({ type, toolName }) => [type, toolName]),
      [["toolactivated", "search"], ["toolcancel", "search"]]);
    assert.equal(old().details.toolCallbackLoafCount, 0);
  });

  it("receives events on window in browsers with the earlier event handlers", () => {
    const p = page();
    p.document.modelContext = {};
    Object.assign(p.window, { ontoolactivated: null, ontoolcancel: null });
    p.run();
    dispatch(p.window, "toolactivated");
    dispatch(p.window, "toolcancel");
    assert.equal(p.summary().count, 2);
  });

  it("restores handler properties without replacing a handler installed later by the page", () => {
    const p = page();
    let pageActivations = 0;
    const context = p.document.modelContext = {
      ontoolactivated() { assert.equal(this, context); pageActivations++; },
      ontoolcancel: null,
    };
    p.run();
    const old = p.window[getter];
    p.run();
    context.ontoolactivated({ type: "toolactivated", toolName: "search", timeStamp: 42 });
    assert.equal(pageActivations, 1);
    assert.equal(old().count, 0);
    assert.equal(p.summary().count, 1);
    const newCancel = () => {};
    context.ontoolcancel = newCancel;
    p.context.PerformanceObserver.supportedEntryTypes = [];
    p.run();
    assert.equal(context.ontoolcancel, newCancel);
  });

  it("compares intervals beyond the samples shown in the report", () => {
    const p = page();
    p.run();
    const shortScripts = Array.from({ length: 10 }, () => script(1000, 5));
    p.emit(loaf, frame(...shortScripts, script(1200, 10)));
    for (let i = 0; i < 20; i++) p.emit(loaf, frame(script(1000, 5)));
    p.emit("event", click(1, 1190, 1290));
    for (let i = 0; i < 50; i++) p.emit("event", click(i + 2, 60000, 60200));
    const { details, issues } = p.summary();
    assert.equal(details.toolCallbackLoafCount, 21);
    assert.equal(details.toolCallbackFrames.length, 20);
    assert.equal(details.delayedInteractionCount, 51);
    assert.equal(details.delayedInteractions.length, 50);
    assert.equal(details.overlappingInteractionCount, 1);
    assert.equal(issues[0].code, "webmcp-concurrent-inp-delay");
  });

  it("distinguishes failed setup from an observed zero, even when the page has a declarative form", () => {
    const p = page([loaf, "event"], [loaf]);
    p.run();
    assert.equal(p.summary().details.loafSupported, false);
    assert.equal(p.summary().details.toolCallbackLoafCount, null);
    assert.equal(p.summary().details.delayedInteractionCount, 0);
    p.context.PerformanceObserver.supportedEntryTypes = [loaf];
    const result = p.run();
    assert.equal(result.status, "error");
    assert.equal(p.window[getter](), result);
    assert.equal(p.observers.get("event").size, 0);
  });

  it("returns the same unsupported object from the getter, including when PerformanceObserver is absent", () => {
    for (const absent of [false, true]) {
      const p = page([]);
      if (absent) {
        delete p.context.PerformanceObserver;
        delete p.window.PerformanceObserver;
      }
      const first = p.run();
      assert.equal(first.status, "unsupported");
      assert.equal(p.window[getter](), first);
      assert.equal(p.observers.size, 0);
    }
  });

  it("keeps unavailable measurements null and reports measured zeros for the supported entry type", () => {
    for (const type of [loaf, "event"]) {
      const p = page([type]);
      assert.equal(p.run().status, "tracking");
      const { status, count, details, issues } = p.summary();
      assert.equal(status, "ok");
      assert.equal(count, 0);
      assert.equal(details.loafSupported, type === loaf);
      assert.equal(details.eventTimingSupported, type === "event");
      assert.equal(details.toolCallbackLoafCount, type === loaf ? 0 : null);
      assert.deepEqual(details.toolCallbackFrames, type === loaf ? [] : null);
      assert.equal(details.delayedInteractionCount, type === "event" ? 0 : null);
      assert.deepEqual(details.delayedInteractions, type === "event" ? [] : null);
      assert.equal(details.overlappingInteractionCount, null);
      assert.deepEqual(issues, []);
      if (type === loaf) p.emit(loaf, frame(script(1000, 20)));
      else p.emit("event", click(1, 1000, 1150));
      assert.equal(p.summary().count, 1);
      assert.equal(p.summary().details.overlappingInteractionCount, null);
    }
  });
});
