(async () => {
  function ownRequestUrl(url) {
    try {
      const parsed = new URL(url, location.href);
      if (!/^https?:$/.test(parsed.protocol)) return url;
      parsed.hash = "webperf-snippets";
      return parsed.href;
    } catch {
      return url;
    }
  }
  function isOwnRequest(entry) {
    return entry.name.endsWith("#webperf-snippets");
  }
  function withoutHash(url) {
    try {
      const parsed = new URL(url, location.href);
      parsed.hash = "";
      return parsed.href;
    } catch {
      return url;
    }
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
  function srcsetElement(img) {
    if (img.parentElement?.tagName === "PICTURE") {
      const src = withoutHash(img.currentSrc || "");
      const source = Array.from(img.parentElement.querySelectorAll("source")).find(s => parseSrcset(s.getAttribute("srcset")).some(c => withoutHash(c.url) === src));
      if (source) return source;
    }
    return img;
  }
  const OVERSIZED_RATIO = 1.5;
  const UNDERSIZED_RATIO = 0.9;
  const SEVERE_OVERSIZED = 2;
  const SEVERE_UNDERSIZED = 0.75;
  const MAX_ITEMS = 50;
  const LOAD_TIMEOUT_MS = 3000;
  const dpr = window.devicePixelRatio || 1;
  const round2 = n => Math.round(n * 100) / 100;
  const px = v => parseFloat(v) || 0;
  const clippedUrl = url => url.startsWith("data:") ? url.slice(0, 60) : url;
  const fileName = url => url.split("?")[0].split("/").pop() || url;
  function uniqueSelector(el) {
    const root = el.getRootNode();
    const matchesOne = selector => {
      try {
        return root.querySelectorAll(selector).length === 1;
      } catch {
        return false;
      }
    };
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1) {
      if (node.id && matchesOne(`#${window.CSS.escape(node.id)}`)) {
        parts.unshift(`#${window.CSS.escape(node.id)}`);
        break;
      }
      const tag = node.localName;
      let part = tag + Array.from(node.classList).slice(0, 2).map(c => `.${window.CSS.escape(c)}`).join("");
      const siblings = node.parentNode ? Array.from(node.parentNode.children) : [ node ];
      if (siblings.filter(s => s.matches(part)).length > 1) part += `:nth-of-type(${siblings.filter(s => s.localName === tag).indexOf(node) + 1})`;
      parts.unshift(part);
      if (matchesOne(parts.join(" > "))) break;
      node = node.parentElement;
    }
    return parts.join(" > ");
  }
  const typeByUrl = new Map(performance.getEntriesByType("resource").map(e => [ e.name, e.contentType ]));
  function isVector(url) {
    return /^data:image\/svg/i.test(url) || /\.svg([?#]|$)/i.test(url) || typeByUrl.get(url) === "image/svg+xml";
  }
  function loadPixels(url) {
    return new Promise(resolve => {
      const probe = new Image;
      const timer = setTimeout(() => resolve(null), LOAD_TIMEOUT_MS);
      probe.onload = () => {
        clearTimeout(timer);
        resolve({
          width: probe.naturalWidth,
          height: probe.naturalHeight
        });
      };
      probe.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      probe.src = ownRequestUrl(url);
    });
  }
  const transferByUrl = new Map;
  performance.getEntriesByType("resource").filter(e => !isOwnRequest(e)).forEach(e => {
    if (e.initiatorType !== "img" && e.initiatorType !== "css" && e.initiatorType !== "other") return;
    const bytes = e.transferSize > 0 ? e.transferSize : e.encodedBodySize > 0 ? e.encodedBodySize : null;
    if (bytes !== null) transferByUrl.set(e.name, bytes);
  });
  function scaleOf(img, boxW, boxH, fileW, fileH) {
    const fit = getComputedStyle(img).objectFit;
    const sx = boxW / fileW;
    const sy = boxH / fileH;
    const contain = Math.min(sx, sy);
    const none = img.naturalWidth / fileW;
    if (fit === "cover") return {
      sx: Math.max(sx, sy),
      sy: Math.max(sx, sy)
    };
    if (fit === "contain") return {
      sx: contain,
      sy: contain
    };
    if (fit === "none") return {
      sx: none,
      sy: none
    };
    if (fit === "scale-down") {
      const s = Math.min(contain, none);
      return {
        sx: s,
        sy: s
      };
    }
    return {
      sx: sx,
      sy: sy
    };
  }
  function srcsetFacts(img, url, fileWidth) {
    const el = srcsetElement(img);
    const srcset = el.getAttribute("srcset");
    if (!srcset) return null;
    const candidates = parseSrcset(srcset);
    const widthOf = c => {
      const match = c.descriptor.match(/^(\d+)w$/);
      return match ? Number(match[1]) : null;
    };
    const picked = candidates.find(c => withoutHash(c.url) === withoutHash(url));
    const width = picked ? widthOf(picked) : null;
    return {
      width: width,
      widths: candidates.map(widthOf).filter(w => w !== null),
      hasSizes: el.hasAttribute("sizes"),
      mismatch: width !== null && Math.abs(width - fileWidth) / fileWidth > 0.1
    };
  }
  function causeOf(facts, img, renderedWidth, neededWidth) {
    if (!facts) return {
      cause: "no-srcset",
      declaredWidth: null,
      text: "One file for every size: add a srcset with smaller widths"
    };
    if (facts.width === null || facts.mismatch) return {
      cause: null,
      declaredWidth: null,
      text: null
    };
    const declaredWidth = Math.round(img.naturalWidth);
    if (!facts.hasSizes) return {
      cause: "srcset-without-sizes",
      declaredWidth: declaredWidth,
      text: `The srcset has w descriptors and no sizes, so the browser assumes 100vw (${declaredWidth}px) for an image that renders at ${renderedWidth}px: add sizes`
    };
    if (declaredWidth >= OVERSIZED_RATIO * renderedWidth) return {
      cause: "sizes-too-large",
      declaredWidth: declaredWidth,
      text: `sizes declares ${declaredWidth}px, the image renders at ${renderedWidth}px: make sizes match the layout`
    };
    if (!facts.widths.some(w => w < facts.width && w >= neededWidth)) return {
      cause: "no-smaller-candidate",
      declaredWidth: declaredWidth,
      text: `The srcset has no file between the ${neededWidth}px needed and the ${facts.width}w picked: add a smaller width`
    };
    return {
      cause: null,
      declaredWidth: declaredWidth,
      text: null
    };
  }
  const images = Array.from(document.querySelectorAll("img"));
  let skippedHidden = 0;
  let skippedNotLoaded = 0;
  let skippedVector = 0;
  const candidates = [];
  images.forEach(img => {
    const rect = img.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return void skippedHidden++;
    const url = img.currentSrc || img.src || "";
    if (!img.complete || img.naturalWidth === 0 || !url) return void skippedNotLoaded++;
    if (isVector(url)) return void skippedVector++;
    candidates.push({
      img: img,
      rect: rect,
      url: url
    });
  });
  const pixelsByUrl = new Map;
  await Promise.all([ ...new Set(candidates.map(c => c.url)) ].map(async url => {
    pixelsByUrl.set(url, await loadPixels(url));
  }));
  const flagged = [];
  const causeTexts = new Map;
  const widthMismatches = [];
  let checked = 0;
  let wastedPixels = 0;
  const wastedBytesByUrl = new Map;
  candidates.forEach(({img: img, rect: rect, url: url}) => {
    const file = pixelsByUrl.get(url);
    if (!file || !file.width || !file.height) return void skippedNotLoaded++;
    checked++;
    const style = getComputedStyle(img);
    const boxW = rect.width - px(style.paddingLeft) - px(style.paddingRight) - px(style.borderLeftWidth) - px(style.borderRightWidth);
    const boxH = rect.height - px(style.paddingTop) - px(style.paddingBottom) - px(style.borderTopWidth) - px(style.borderBottomWidth);
    if (boxW <= 0 || boxH <= 0) return;
    const facts = srcsetFacts(img, url, file.width);
    if (facts?.mismatch && !widthMismatches.some(m => m.url === url)) widthMismatches.push({
      url: url,
      descriptor: facts.width,
      fileWidth: file.width
    });
    const {sx: sx, sy: sy} = scaleOf(img, boxW, boxH, file.width, file.height);
    const neededWidth = Math.round(file.width * sx * dpr);
    const neededHeight = Math.round(file.height * sy * dpr);
    const ratio = Math.min(1 / (sx * dpr), 1 / (sy * dpr));
    let verdict = null;
    if (ratio >= OVERSIZED_RATIO) verdict = "oversized"; else if (ratio < UNDERSIZED_RATIO) verdict = "undersized";
    if (!verdict) return;
    const filePixels = file.width * file.height;
    const wasted = verdict === "oversized" ? Math.max(0, filePixels - neededWidth * neededHeight) : 0;
    const transferBytes = transferByUrl.get(url) ?? null;
    const wastedBytes = transferBytes === null ? null : Math.round(transferBytes * (wasted / filePixels));
    wastedPixels += wasted;
    if (wastedBytes !== null) wastedBytesByUrl.set(url, Math.max(wastedBytesByUrl.get(url) ?? 0, wastedBytes));
    const {cause: cause, declaredWidth: declaredWidth, text: text} = verdict === "oversized" ? causeOf(facts, img, Math.round(boxW), neededWidth) : {
      cause: null,
      declaredWidth: null,
      text: null
    };
    const item = {
      selector: uniqueSelector(img),
      url: clippedUrl(url),
      verdict: verdict,
      naturalWidth: file.width,
      naturalHeight: file.height,
      renderedWidth: Math.round(boxW),
      renderedHeight: Math.round(boxH),
      neededWidth: neededWidth,
      neededHeight: neededHeight,
      ratio: round2(ratio),
      wastedPixels: wasted,
      transferBytes: transferBytes,
      wastedBytes: wastedBytes,
      hasSrcset: img.hasAttribute("srcset"),
      hasSizes: img.hasAttribute("sizes"),
      cause: cause,
      declaredWidth: declaredWidth
    };
    if (text) causeTexts.set(item, text);
    flagged.push(item);
  });
  flagged.sort((a, b) => b.wastedPixels - a.wastedPixels || a.ratio - b.ratio);
  const oversized = flagged.filter(f => f.verdict === "oversized").length;
  const undersized = flagged.length - oversized;
  const wastedBytes = [ ...wastedBytesByUrl.values() ].reduce((a, b) => a + b, 0);
  const issues = flagged.map(f => {
    const size = `${f.naturalWidth}x${f.naturalHeight}`;
    const shown = `${f.neededWidth}x${f.neededHeight}`;
    if (f.verdict === "oversized") {
      const kb = f.wastedBytes === null ? "" : `, about ${Math.round(f.wastedBytes / 1024)} KB wasted`;
      return {
        code: "oversized",
        severity: f.ratio >= SEVERE_OVERSIZED ? "warning" : "info",
        message: `${fileName(f.url)}: ${size} file for a ${shown} slot at ${dpr}x (${f.ratio}x too large${kb})${causeTexts.has(f) ? `. ${causeTexts.get(f)}` : ""}`,
        target: f.url
      };
    }
    return {
      code: "undersized",
      severity: f.ratio < SEVERE_UNDERSIZED ? "warning" : "info",
      message: `${fileName(f.url)}: ${size} file for a ${shown} slot at ${dpr}x (blurry, needs ${round2(1 / f.ratio)}x more pixels)`,
      target: f.url
    };
  });
  widthMismatches.forEach(m => {
    issues.push({
      code: "srcset-width-mismatch",
      severity: "warning",
      message: `${fileName(clippedUrl(m.url))}: the srcset declares it as ${m.descriptor}w and the file is ${m.fileWidth}px wide, so the browser picks it for slots of the wrong width`,
      target: clippedUrl(m.url)
    });
  });
  const items = flagged.slice(0, MAX_ITEMS);
  if (items.length > 0) void 0; else void 0;
  return {
    script: "Oversized-Images",
    status: "ok",
    count: flagged.length,
    details: {
      devicePixelRatio: dpr,
      totalImages: images.length,
      imagesChecked: checked,
      oversized: oversized,
      undersized: undersized,
      wastedPixels: wastedPixels,
      wastedBytes: wastedBytes,
      skippedHidden: skippedHidden,
      skippedNotLoaded: skippedNotLoaded,
      skippedVector: skippedVector
    },
    items: items,
    issues: issues
  };
})();
