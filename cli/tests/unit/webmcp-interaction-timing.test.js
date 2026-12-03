import { describe, it, expect } from "vitest";
import { createContext, runInContext } from "node:vm";
import { loadSnippet } from "../../src/load-snippet.js";

const source = loadSnippet("Interaction/WebMCP-Interaction-Timing");
const getter = "getWebMCPTimingSummary";
const loaf = "long-animation-frame";

function page(types = [loaf, "event"], rejected = []) {
  const observers = new Map();
  class Observer {
    static supportedEntryTypes = types;
    constructor(callback) {
      this.callback = callback;
    }
    observe({ type }) {
      expect(types).toContain(type);
      if (rejected.includes(type)) throw new Error("Observer could not start");
      if (!observers.has(type)) observers.set(type, new Set());
      observers.get(type).add(this);
    }
    disconnect() {
      for (const active of observers.values()) active.delete(this);
    }
  }
  const modelContext = Object.assign(new EventTarget(), { ontoolactivated: null, ontoolcancel: null });
  const window = Object.assign(new EventTarget(), { PerformanceObserver: Observer });
  const document = { modelContext };
  const context = createContext({
    window,
    document,
    navigator: {},
    PerformanceObserver: Observer,
    performance: { now: () => 1000 },
  });
  return {
    window,
    modelContext,
    document,
    context,
    observers,
    run: () => runInContext(source, context),
    summary: () => structuredClone(window[getter]()),
    emit(type, ...entries) {
      for (const observer of observers.get(type) ?? []) observer.callback({ getEntries: () => entries });
    },
  };
}

const script = (startTime, duration, invoker = "ToolExecuteCallback") => ({ invoker, startTime, duration });
const frame = (...scripts) => ({ startTime: 1000, duration: 500, blockingDuration: 300, scripts });
const click = (interactionId, startTime, processingStart, name = "click") => ({
  name,
  interactionId,
  startTime,
  processingStart,
  duration: processingStart - startTime + 16,
});
const dispatch = (target, type) => target.dispatchEvent(Object.assign(new Event(type), { toolName: "search" }));

describe("WebMCP-Interaction-Timing edge cases", () => {
  it("groups events across batches and counts each overlapping interaction once in either delivery order", () => {
    for (const framesFirst of [true, false]) {
      const p = page();
      const first = p.run();
      expect(first.status).toBe("tracking");
      expect(first.getDataFn).toBe(getter);

      const emitFrames = () => p.emit(loaf, frame(script(1100.125, 12), script(1101, 10)));
      if (framesFirst) emitFrames();
      p.emit("event", click(7, 1000.25, 1100.25, "pointerdown"));
      p.emit("event", click(7, 1200, 1350), click(8, 1002, 1102), click(9, 1003, 1102.99), click(0, 1000, 1500));
      if (!framesFirst) emitFrames();

      const { count, items, details, issues } = p.summary();
      expect(details.toolCallbackLoafCount).toBe(1);
      expect(details.delayedInteractionCount).toBe(2);
      expect(details.overlappingInteractionCount).toBe(2);
      expect(count).toBe(2);
      expect(items).toHaveLength(2);
      expect(issues).toHaveLength(1);
      expect(issues[0].code).toBe("webmcp-concurrent-inp-delay");
      const interaction = details.delayedInteractions.find((i) => i.interactionId === 7);
      expect(interaction.maxInputDelayMs).toBe(150);
      expect(interaction.overlap.event).toBe("pointerdown");
      expect(interaction.overlap.scriptStartMs).toBe(1100.125);
    }
  });

  it("keeps disjoint delays, touching endpoints, gaps and unrelated scripts out of overlap", () => {
    const p = page();
    p.run();
    dispatch(p.modelContext, "toolactivated");
    p.emit(
      loaf,
      frame(script(1100, 10), script(1300, 0), script(1250, 12, "TimerHandler:setTimeout")),
      frame(script(1250, 12, "Function"), { name: "ToolExecuteCallback", startTime: 1250, duration: 12 })
    );
    p.emit("event", click(1, 60000, 60101), click(2, 1000, 1100), click(2, 1110, 1210), click(3, 1201, 1351));
    const { count, items, details, issues } = p.summary();
    expect(details.toolActivationCount).toBe(1);
    expect(details.toolCallbackLoafCount).toBe(1);
    expect(details.delayedInteractionCount).toBe(3);
    expect(details.overlappingInteractionCount).toBe(0);
    expect(count).toBe(0);
    expect(items).toEqual([]);
    expect(issues).toEqual([]);
  });

  it("replaces observers and listeners cleanly while preserving page listeners", () => {
    const p = page();
    let pageActivations = 0;
    p.modelContext.addEventListener("toolactivated", () => {
      pageActivations++;
    });
    p.run();
    const old = p.window[getter];
    dispatch(p.modelContext, "toolactivated");
    expect(old().details.toolActivationCount).toBe(1);
    expect(p.run().status).toBe("tracking");
    dispatch(p.modelContext, "toolactivated");
    dispatch(p.modelContext, "toolcancel");
    expect(pageActivations).toBe(2);
    for (const type of [loaf, "event"]) expect(p.observers.get(type).size).toBe(1);
    const { details } = p.summary();
    expect(details.toolActivationCount).toBe(1);
    expect(details.toolCancelCount).toBe(1);
    expect(details.toolEvents.map(({ type, toolName }) => [type, toolName])).toEqual([
      ["toolactivated", "search"],
      ["toolcancel", "search"],
    ]);
  });

  it("supports pre-Chrome-156 window handlers and ignores non-spec window.toolManager", () => {
    const legacy = page();
    delete legacy.document.modelContext;
    Object.assign(legacy.window, { ontoolactivated: null, ontoolcancel: null });
    expect(legacy.run().status).toBe("tracking");
    dispatch(legacy.window, "toolactivated");
    dispatch(legacy.window, "toolcancel");
    expect(legacy.summary().details.runtimeSurface).toBe("window");
    expect(legacy.summary().details.toolActivationCount).toBe(1);
    expect(legacy.summary().details.toolCancelCount).toBe(1);

    const noSpec = page();
    delete noSpec.document.modelContext;
    noSpec.window.toolManager = {};
    const unsupported = noSpec.run();
    expect(unsupported.status).toBe("unsupported");
    expect(noSpec.window[getter]()).toEqual(unsupported);
  });

  it("restores on* property handlers without clobbering a handler installed later by the page", () => {
    const p = page();
    let pageActivations = 0;
    const context = (p.document.modelContext = {
      ontoolactivated() {
        expect(this).toBe(context);
        pageActivations++;
      },
      ontoolcancel: null,
    });
    p.run();
    const old = p.window[getter];
    p.run();
    context.ontoolactivated({ type: "toolactivated", toolName: "search", timeStamp: 42 });
    expect(pageActivations).toBe(1);
    expect(old().details.toolActivationCount).toBe(0);
    expect(p.summary().details.toolActivationCount).toBe(1);
    const newCancel = () => {};
    context.ontoolcancel = newCancel;
    p.context.PerformanceObserver.supportedEntryTypes = [];
    p.run();
    expect(context.ontoolcancel).toBe(newCancel);
  });

  it("compares intervals beyond the capped samples shown in the report", () => {
    const p = page();
    p.run();
    const shortScripts = Array.from({ length: 10 }, () => script(1000, 5));
    p.emit(loaf, frame(...shortScripts, script(1200, 10)));
    for (let i = 0; i < 20; i++) p.emit(loaf, frame(script(1000, 5)));
    p.emit("event", click(1, 1190, 1290));
    for (let i = 0; i < 50; i++) p.emit("event", click(i + 2, 60000, 60200));
    const { count, items, details, issues } = p.summary();
    expect(details.toolCallbackLoafCount).toBe(21);
    expect(details.toolCallbackFrames).toHaveLength(20);
    expect(details.delayedInteractionCount).toBe(51);
    expect(details.delayedInteractions).toHaveLength(50);
    expect(details.overlappingInteractionCount).toBe(1);
    expect(count).toBe(1);
    expect(items).toHaveLength(1);
    expect(issues[0].code).toBe("webmcp-concurrent-inp-delay");
  });

  it("distinguishes failed observer setup from an observed zero or missing entry types", () => {
    const p = page([loaf, "event"], [loaf]);
    p.run();
    expect(p.summary().details.loafSupported).toBe(false);
    expect(p.summary().details.toolCallbackLoafCount).toBeNull();
    expect(p.summary().details.delayedInteractionCount).toBe(0);
    expect(p.summary()).not.toHaveProperty("count");

    p.context.PerformanceObserver.supportedEntryTypes = [loaf];
    const failed = p.run();
    expect(failed.status).toBe("error");
    expect(p.window[getter]()).toEqual(failed);
    expect(p.observers.get("event").size).toBe(0);

    const noApi = page([]);
    delete noApi.context.PerformanceObserver;
    delete noApi.window.PerformanceObserver;
    const unsupported = noApi.run();
    expect(unsupported.status).toBe("unsupported");
    expect(noApi.window[getter]()).toEqual(unsupported);
  });
});
