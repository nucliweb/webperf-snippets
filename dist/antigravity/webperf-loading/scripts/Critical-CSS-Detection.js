(() => {
  function isOwnRequest(entry) {
    return entry.name.endsWith("#webperf-snippets");
  }
  function formatBytes(bytes) {
    if (bytes === null || bytes === void 0 || Number.isNaN(bytes)) return "-";
    if (bytes === 0) return "0 B";
    const units = [ "B", "KB", "MB", "GB" ];
    const i = Math.max(0, Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1));
    return (bytes / Math.pow(1024, i)).toFixed(1) + " " + units[i];
  }
  const criticalBudget = 14 * 1024;
  const linkStylesheets = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).filter(link => link.href && !link.disabled);
  const perfEntries = performance.getEntriesByType("resource").filter(e => !isOwnRequest(e));
  const externalCSSData = linkStylesheets.map(link => {
    const href = link.href;
    const media = link.getAttribute("media") || "all";
    const perfEntry = perfEntries.find(e => e.name === href);
    let isRenderBlocking;
    if (perfEntry && perfEntry.renderBlockingStatus !== void 0) isRenderBlocking = perfEntry.renderBlockingStatus === "blocking"; else isRenderBlocking = media === "all" || media === "" || media === "screen" || media.toLowerCase().includes("screen") && !media.toLowerCase().includes("print");
    const transferSize = perfEntry ? perfEntry.transferSize : 0;
    const decodedSize = perfEntry ? perfEntry.decodedBodySize : 0;
    const encodedSize = perfEntry ? perfEntry.encodedBodySize : 0;
    const sizeUnknown = new URL(href).origin !== location.origin && encodedSize === 0 && decodedSize === 0;
    const preloadLink = document.querySelector(`link[rel="preload"][as="style"][href="${href}"]`);
    let ruleCount = 0;
    let corsBlocked = false;
    try {
      const sheet = Array.from(document.styleSheets).find(s => s.href === href);
      if (sheet && sheet.cssRules) ruleCount = sheet.cssRules.length;
    } catch {
      corsBlocked = true;
    }
    return {
      filename: href.split("/").pop().split("?")[0] || href,
      href: href,
      media: media,
      isRenderBlocking: isRenderBlocking,
      transferSize: transferSize,
      decodedSize: decodedSize,
      encodedSize: encodedSize,
      sizeUnknown: sizeUnknown,
      ruleCount: ruleCount,
      corsBlocked: corsBlocked,
      preloaded: preloadLink !== null
    };
  });
  const inlineStyles = Array.from(document.querySelectorAll("style")).map((style, i) => {
    const content = style.innerHTML;
    const size = new Blob([ content ]).size;
    const ruleCount = (content.match(/\{[^}]*\}/g) || []).length;
    return {
      index: i + 1,
      size: size,
      ruleCount: ruleCount,
      inHead: style.closest("head") !== null
    };
  });
  const renderBlockingCSS = externalCSSData.filter(s => s.isRenderBlocking);
  const nonBlockingCSS = externalCSSData.filter(s => !s.isRenderBlocking);
  const totalInlineBytes = inlineStyles.reduce((sum, s) => sum + s.size, 0);
  const totalRenderBlockingDecoded = renderBlockingCSS.reduce((sum, s) => sum + s.decodedSize, 0);
  const totalRenderBlockingEncoded = renderBlockingCSS.reduce((sum, s) => sum + s.encodedSize, 0);
  const sizeUnknownCount = externalCSSData.filter(s => s.sizeUnknown).length;
  const totalExternalTransfer = externalCSSData.reduce((sum, s) => sum + s.transferSize, 0);
  if (renderBlockingCSS.length > 0) {
    const budgetPct = Math.min(totalRenderBlockingEncoded / criticalBudget * 100, 200);
    const barWidth = Math.min(Math.round(budgetPct / 10), 20);
    "█".repeat(barWidth), "░".repeat(20 - barWidth);
  } else {
  }
  if (nonBlockingCSS.length > 0) {
  }
  if (inlineStyles.length > 0) {
    (totalInlineBytes / criticalBudget * 100).toFixed(0);
  }
  const issues = [];
  if (renderBlockingCSS.length > 0 && inlineStyles.length === 0) issues.push({
    code: "no-inline-critical-css",
    severity: "high",
    message: "No critical CSS inlined: all CSS loads via render-blocking requests",
    suggestion: "Extract above-the-fold styles into a <style> tag in <head> and defer the rest"
  });
  if (totalRenderBlockingEncoded > criticalBudget) issues.push({
    code: "render-blocking-over-budget",
    severity: "high",
    message: `Render-blocking CSS (${formatBytes(totalRenderBlockingEncoded)} compressed) exceeds the 14 KB critical budget`,
    suggestion: "Inline critical CSS and defer non-critical stylesheets using the media/onload pattern"
  });
  const largeUnpreloaded = renderBlockingCSS.filter(s => !s.preloaded && s.encodedSize > 10 * 1024);
  if (largeUnpreloaded.length > 0) issues.push({
    code: "large-not-preloaded",
    severity: "medium",
    message: `${largeUnpreloaded.length} large render-blocking stylesheet(s) without preload`,
    details: largeUnpreloaded.map(s => `• ${s.filename} (${formatBytes(s.encodedSize)})`),
    suggestion: 'Add <link rel="preload" as="style" href="..."> to start download earlier'
  });
  if (totalInlineBytes > criticalBudget) issues.push({
    code: "inline-over-budget",
    severity: "high",
    message: `Inline CSS (${formatBytes(totalInlineBytes)}) exceeds the 14 KB critical budget`,
    suggestion: "Keep inline critical CSS under 14 KB. Move non-critical styles to an external deferred file."
  });
  const bodyInlineStyles = inlineStyles.filter(s => !s.inHead);
  if (bodyInlineStyles.length > 0) issues.push({
    code: "styles-in-body",
    severity: "medium",
    message: `${bodyInlineStyles.length} inline style block(s) found in <body>`,
    suggestion: "Move critical styles to <head> to avoid potential render-blocking reflows"
  });
  if (sizeUnknownCount > 0) issues.push({
    code: "unknown-size",
    severity: "info",
    message: `${sizeUnknownCount} stylesheet(s) have an unknown size (missing Timing-Allow-Origin); the sizes are a lower bound`,
    suggestion: "Send Timing-Allow-Origin with these stylesheets, or read their size in the Network panel"
  });
  if (issues.length > 0) {
    issues.forEach(issue => {
      issue.severity === "high" || issue.severity;
      if (issue.details) issue.details.forEach(d => {});
    });
  } else {
  }
  return {
    script: "Critical-CSS-Detection",
    status: "ok",
    count: externalCSSData.length,
    corsLimitedAnalysis: sizeUnknownCount > 0,
    details: {
      renderBlockingCount: renderBlockingCSS.length,
      nonBlockingCount: nonBlockingCSS.length,
      inlineCount: inlineStyles.length,
      totalExternalTransferBytes: totalExternalTransfer,
      renderBlockingEncodedBytes: totalRenderBlockingEncoded,
      renderBlockingDecodedBytes: totalRenderBlockingDecoded,
      inlineBytes: totalInlineBytes,
      criticalBudgetBytes: criticalBudget,
      sizeUnknownCount: sizeUnknownCount
    },
    items: externalCSSData.map(s => ({
      filename: s.filename,
      media: s.media,
      isRenderBlocking: s.isRenderBlocking,
      transferBytes: s.sizeUnknown ? null : s.transferSize,
      encodedBytes: s.sizeUnknown ? null : s.encodedSize,
      decodedBytes: s.sizeUnknown ? null : s.decodedSize,
      ruleCount: s.ruleCount,
      preloaded: s.preloaded,
      corsBlocked: s.corsBlocked
    })),
    issues: issues.map(i => ({
      code: i.code,
      severity: i.severity === "high" ? "error" : i.severity === "info" ? "info" : "warning",
      message: i.message
    }))
  };
})();
