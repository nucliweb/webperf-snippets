(() => {
  function isOwnRequest(entry) {
    return entry.name.endsWith("#webperf-snippets");
  }
  function isInViewport(el) {
    const rect = el.getBoundingClientRect();
    return rect.top < window.innerHeight && rect.bottom > 0 && rect.left < window.innerWidth && rect.right > 0 && rect.width > 0 && rect.height > 0;
  }
  function parseSrcset(srcset) {
    const candidates = [];
    const text = srcset || "";
    let i = 0;
    while (i < text.length) {
      while (i < text.length && /[\s,]/.test(text[i])) i++;
      if (i >= text.length) break;
      const start = i;
      while (i < text.length && !/\s/.test(text[i])) i++;
      let url = text.slice(start, i);
      let descriptor = "";
      if (url.endsWith(",")) url = url.replace(/,+$/, ""); else {
        const from = i;
        let depth = 0;
        while (i < text.length && (text[i] !== "," || depth > 0)) {
          if (text[i] === "(") depth++; else if (text[i] === ")") depth = Math.max(0, depth - 1);
          i++;
        }
        descriptor = text.slice(from, i).trim();
      }
      if (url) candidates.push({
        url: url,
        descriptor: descriptor
      });
    }
    return candidates;
  }
  function largestImageInViewport() {
    const imgs = Array.from(document.querySelectorAll("img")).filter(isInViewport);
    let candidate = null;
    let maxArea = 0;
    imgs.forEach(img => {
      const {width: width, height: height} = img.getBoundingClientRect();
      const area = width * height;
      if (area > maxArea) {
        maxArea = area;
        candidate = img;
      }
    });
    return candidate;
  }
  function fileNameOf(el) {
    const src = el.src || el.href || el.getAttribute("href") || "";
    return src.split("/").pop()?.split("?")[0] || src.slice(-50) || "(unknown)";
  }
  const entryMap = new Map;
  performance.getEntriesByType("resource").filter(e => !isOwnRequest(e)).forEach(e => {
    try {
      entryMap.set(new URL(e.name, location.origin).href, e);
    } catch {}
  });
  function getEntry(el) {
    const src = el.src || el.href || el.getAttribute("href") || "";
    if (!src) return null;
    try {
      return entryMap.get(new URL(src, location.origin).href) || null;
    } catch {
      return null;
    }
  }
  const allElements = Array.from(document.querySelectorAll("[fetchpriority]"));
  const nonImageElements = allElements.filter(el => el.tagName !== "IMG");
  allElements.filter(el => el.tagName === "IMG");
  const preloadsWithPriority = Array.from(document.querySelectorAll('link[rel="preload"][fetchpriority]'));
  const lcpCandidate = largestImageInViewport();
  const issues = [];
  const resolveUrl = url => {
    try {
      return new URL(url, document.baseURI).href;
    } catch {
      return "";
    }
  };
  const filesOf = link => [ link.getAttribute("href"), ...parseSrcset(link.getAttribute("imagesrcset")).map(c => c.url) ].filter(Boolean).map(resolveUrl);
  function criticalUseOf(files) {
    const uses = url => files.includes(resolveUrl(url));
    if (lcpCandidate && uses(lcpCandidate.currentSrc || lcpCandidate.src)) return "the LCP image";
    const stylesheet = Array.from(document.querySelectorAll('link[rel~="stylesheet"][href]')).some(l => uses(l.href) && !l.disabled && !/media/.test(l.getAttribute("onload") || "") && window.matchMedia(l.media || "all").matches);
    if (stylesheet) return "a render-blocking stylesheet";
    const script = Array.from(document.head.querySelectorAll("script[src]:not([async]):not([defer]):not([type=module])")).some(el => uses(el.src));
    return script ? "a script that blocks the parser" : null;
  }
  const conflictingPreloads = new Set;
  preloadsWithPriority.filter(link => link.getAttribute("fetchpriority") === "low").forEach(link => {
    const files = filesOf(link);
    const use = criticalUseOf(files);
    if (!use) return;
    conflictingPreloads.add(link);
    issues.push({
      code: "preload-low-priority",
      severity: "error",
      element: link,
      url: files[0],
      resource: fileNameOf(link),
      message: `preload + fetchpriority="low" on ${use}`,
      detail: 'The page waits for this file, and fetchpriority="low" makes it give way to the files that can wait.',
      fix: 'Remove fetchpriority="low" from the preload'
    });
  });
  allElements.filter(el => el.getAttribute("fetchpriority") === "high").forEach(el => {
    const entry = getEntry(el);
    if (entry && entry.startTime > 3000) issues.push({
      code: "high-priority-loaded-late",
      severity: "warning",
      element: el,
      url: el.src || el.href,
      resource: fileNameOf(el),
      message: `fetchpriority="high" but loaded at ${entry.startTime.toFixed(0)}ms`,
      detail: "High-priority resources should load early. A late start may indicate render-blocking dependencies or incorrect placement in the document.",
      fix: "Move the element earlier in the HTML or investigate render-blocking dependencies"
    });
  });
  if (lcpCandidate && lcpCandidate.getAttribute("fetchpriority") !== "high") {
    const fp = lcpCandidate.getAttribute("fetchpriority");
    issues.push({
      code: "lcp-no-fetchpriority",
      severity: "warning",
      element: lcpCandidate,
      url: lcpCandidate.currentSrc || lcpCandidate.src,
      resource: (lcpCandidate.currentSrc || lcpCandidate.src).split("/").pop()?.split("?")[0] || "LCP image",
      message: `LCP candidate image ${fp ? `has fetchpriority="${fp}"` : "has no fetchpriority set"}`,
      detail: 'The largest visible image is likely the LCP element and benefits most from fetchpriority="high".',
      fix: 'Add fetchpriority="high" to the LCP image to improve Largest Contentful Paint'
    });
  }
  const highCount = allElements.filter(el => el.getAttribute("fetchpriority") === "high").length;
  const lowCount = allElements.filter(el => el.getAttribute("fetchpriority") === "low").length;
  const autoCount = allElements.filter(el => el.getAttribute("fetchpriority") === "auto").length;
  if (allElements.length === 0 && !lcpCandidate) {
    return {
      script: "Priority-Hints-Audit",
      status: "ok",
      count: 0,
      items: [],
      issues: []
    };
  }
  if (lcpCandidate) {
    lcpCandidate.getAttribute("fetchpriority");
  }
  if (nonImageElements.length > 0) {
    nonImageElements.forEach((el, i) => {});
  }
  if (preloadsWithPriority.length > 0) {
  }
  const errors = issues.filter(i => i.severity === "error");
  const warnings = issues.filter(i => i.severity === "warning");
  if (issues.length > 0) {
    [ ...errors, ...warnings ].forEach(issue => {
      issue.severity;
      issue.severity;
    });
  } else {
  }
  return {
    script: "Priority-Hints-Audit",
    status: "ok",
    count: allElements.length,
    details: {
      highCount: highCount,
      lowCount: lowCount,
      autoCount: autoCount,
      preloadsWithPriorityCount: preloadsWithPriority.length,
      lcpCandidateHasFetchpriority: lcpCandidate ? lcpCandidate.getAttribute("fetchpriority") === "high" : null
    },
    items: allElements.map(el => ({
      tag: el.tagName.toLowerCase(),
      fetchpriority: el.getAttribute("fetchpriority"),
      resource: (el.src || el.href || el.getAttribute("href") || "").split("/").pop()?.split("?")[0] || ""
    })),
    issues: issues.map(i => ({
      code: i.code,
      severity: i.severity,
      message: i.fix ? `${i.message.replace(/\.$/, "")}. Fix: ${i.fix}` : i.message,
      ...i.url ? {
        target: i.url
      } : {}
    }))
  };
})();
