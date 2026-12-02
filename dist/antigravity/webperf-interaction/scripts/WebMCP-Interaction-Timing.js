(() => {
  const supported = globalThis.PerformanceObserver?.supportedEntryTypes ?? [];
  window.__webperfWebMCPTimingCleanup?.();
  const cleanup = [];
  const observe = (type, options, collect) => {
    if (!supported.includes(type)) return false;
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) collect(entry);
    });
    try {
      observer.observe({
        type: type,
        buffered: true,
        ...options
      });
      cleanup.push(() => observer.disconnect());
      return true;
    } catch {
      observer.disconnect();
      return false;
    }
  };
  const frames = [];
  const loafSupported = observe("long-animation-frame", {}, frame => {
    const scripts = (frame.scripts ?? []).filter(s => s.invoker === "ToolExecuteCallback");
    if (scripts.length) frames.push({
      startTimeMs: frame.startTime,
      durationMs: frame.duration,
      scripts: scripts.map(s => ({
        startTimeMs: s.startTime ?? null,
        durationMs: s.duration ?? null
      }))
    });
  });
  const delayedById = new Map;
  const eventTimingSupported = observe("event", {
    durationThreshold: 16
  }, entry => {
    if (!(entry.interactionId > 0 && entry.processingStart - entry.startTime >= 100)) return;
    const windows = delayedById.get(entry.interactionId) ?? [];
    windows.push({
      event: entry.name,
      startMs: entry.startTime,
      processingStartMs: entry.processingStart
    });
    delayedById.set(entry.interactionId, windows);
  });
  if (!loafSupported && !eventTimingSupported) {
    const result = {
      script: "WebMCP-Interaction-Timing",
      status: supported.some(t => t === "long-animation-frame" || t === "event") ? "error" : "unsupported",
      error: "Cannot observe long-animation-frame or event timing entries in this browser."
    };
    window.getWebMCPTimingSummary = () => result;
    return result;
  }
  const [runtimeSurface, context] = [ [ "document.modelContext", document.modelContext ], [ "navigator.modelContext", navigator.modelContext ], [ "window.toolManager", window.toolManager ] ].find(([, target]) => target) ?? [ "none", null ];
  const toolEvents = [];
  const totals = {
    toolactivated: 0,
    toolcancel: 0
  };
  const record = event => {
    totals[event.type]++;
    toolEvents.push({
      type: event.type,
      toolName: event.toolName ?? null,
      timeMs: event.timeStamp
    });
    if (toolEvents.length > 50) toolEvents.shift();
  };
  function listen(type) {
    const handler = `on${type}`;
    const target = context && handler in context ? context : handler in window ? window : context;
    if (target?.addEventListener && target.removeEventListener) {
      target.addEventListener(type, record);
      cleanup.push(() => target.removeEventListener(type, record));
      return true;
    }
    if (!target || !(handler in target)) return false;
    const previous = target[handler];
    const listener = function(event) {
      record(event);
      return previous?.call(this, event);
    };
    target[handler] = listener;
    cleanup.push(() => {
      if (target[handler] === listener) target[handler] = previous;
    });
    return true;
  }
  const activationSupported = listen("toolactivated");
  const cancelSupported = listen("toolcancel");
  window.__webperfWebMCPTimingCleanup = () => {
    for (const stop of cleanup) stop();
    delete window.__webperfWebMCPTimingCleanup;
  };
  const forms = document.querySelectorAll("form[toolname]");
  const declarativeFormCount = forms.length;
  const declarativeForms = Array.from(forms).slice(0, 50).map(form => ({
    toolName: form.getAttribute("toolname").trim(),
    autosubmit: form.hasAttribute("toolautosubmit"),
    hasDescription: form.hasAttribute("tooldescription")
  }));
  function summary() {
    const callbacks = frames.flatMap(frame => frame.scripts).filter(s => Number.isFinite(s.startTimeMs) && s.durationMs > 0 && Number.isFinite(s.durationMs));
    const delayedInteractions = [];
    let overlaps = 0;
    for (const [interactionId, windows] of delayedById) {
      let overlap = null;
      let maxInputDelayMs = 0;
      for (const input of windows) {
        maxInputDelayMs = Math.max(maxInputDelayMs, input.processingStartMs - input.startMs);
        if (overlap) continue;
        const script = callbacks.find(s => s.startTimeMs < input.processingStartMs && s.startTimeMs + s.durationMs > input.startMs);
        if (script) overlap = {
          ...input,
          scriptStartMs: script.startTimeMs,
          scriptDurationMs: script.durationMs
        };
      }
      if (overlap) overlaps++;
      delayedInteractions.push({
        interactionId: interactionId,
        maxInputDelayMs: maxInputDelayMs,
        overlap: overlap
      });
    }
    delayedInteractions.sort((a, b) => b.maxInputDelayMs - a.maxInputDelayMs);
    return {
      script: "WebMCP-Interaction-Timing",
      status: "ok",
      count: totals.toolactivated + totals.toolcancel + frames.length + delayedById.size,
      details: {
        runtimeSurface: runtimeSurface,
        loafSupported: loafSupported,
        eventTimingSupported: eventTimingSupported,
        activationSupported: activationSupported,
        cancelSupported: cancelSupported,
        declarativeFormCount: declarativeFormCount,
        declarativeForms: declarativeForms,
        toolActivationCount: activationSupported ? totals.toolactivated : null,
        toolCancelCount: cancelSupported ? totals.toolcancel : null,
        toolEvents: activationSupported || cancelSupported ? toolEvents.slice() : null,
        toolCallbackLoafCount: loafSupported ? frames.length : null,
        toolCallbackFrames: loafSupported ? frames.slice(-20).map(frame => ({
          ...frame,
          scripts: frame.scripts.slice(0, 10)
        })) : null,
        delayedInteractionCount: eventTimingSupported ? delayedById.size : null,
        delayedInteractions: eventTimingSupported ? delayedInteractions.slice(0, 50) : null,
        overlappingInteractionCount: loafSupported && eventTimingSupported ? overlaps : null
      },
      issues: overlaps ? [ {
        code: "webmcp-concurrent-inp-delay",
        severity: "warning",
        message: `Input delay of at least 100 ms overlapped a ToolExecuteCallback in ${overlaps} interaction(s).`
      } ] : []
    };
  }
  window.getWebMCPTimingSummary = summary;
  const message = "Invoke a WebMCP tool and interact with the page, then call getWebMCPTimingSummary().";
  return {
    ...summary(),
    status: "tracking",
    message: message,
    getDataFn: "getWebMCPTimingSummary"
  };
})();
