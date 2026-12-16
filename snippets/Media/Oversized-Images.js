// Oversized Images
// https://webperf-snippets.net

(async () => {
  // @shared ownRequestUrl
  // The URL a snippet requests when it reads a file of the page itself (fetch, a HEAD request,
  // new Image()). The fragment never reaches the server or the HTTP cache key, so the file still
  // comes from the cache, but it stays in the name of the Resource Timing entry of the request,
  // which is how isOwnRequest leaves these requests out of what the page loaded.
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
  // @end-shared ownRequestUrl

  // @shared isOwnRequest
  // True for the Resource Timing entry of a request a snippet made with ownRequestUrl: the page
  // did not make it, so no snippet counts it.
  function isOwnRequest(entry) {
    return entry.name.endsWith("#webperf-snippets");
  }
  // @end-shared isOwnRequest

  // @shared withoutHash
  // The absolute URL of url without its fragment, to compare a hint, an element and a Resource Timing
  // entry that point at the same file
  function withoutHash(url) {
    try {
      const parsed = new URL(url, location.href);
      parsed.hash = "";
      return parsed.href;
    } catch {
      return url;
    }
  }
  // @end-shared withoutHash

  // @shared parseSrcset
  // The candidates of a srcset or an imagesrcset, { url, descriptor }, split as the browser splits
  // them: a URL runs to the first whitespace and may hold commas (a CDN path such as f_auto,q_auto),
  // and a comma ends the descriptors of a candidate unless it is inside parentheses.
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
      if (url.endsWith(",")) {
        url = url.replace(/,+$/, "");
      } else {
        const from = i;
        let depth = 0;
        while (i < text.length && (text[i] !== "," || depth > 0)) {
          if (text[i] === "(") depth++;
          else if (text[i] === ")") depth = Math.max(0, depth - 1);
          i++;
        }
        descriptor = text.slice(from, i).trim();
      }
      if (url) candidates.push({ url, descriptor });
    }
    return candidates;
  }
  // @end-shared parseSrcset

  // @shared srcsetElement
  // The element whose srcset gave an image its file: the <source> of its <picture> whose srcset holds
  // the currentSrc of the image, or the <img> itself
  function srcsetElement(img) {
    if (img.parentElement?.tagName === "PICTURE") {
      const src = withoutHash(img.currentSrc || "");
      const source = Array.from(img.parentElement.querySelectorAll("source")).find((s) =>
        parseSrcset(s.getAttribute("srcset")).some((c) => withoutHash(c.url) === src)
      );
      if (source) return source;
    }
    return img;
  }
  // @end-shared srcsetElement

  const OVERSIZED_RATIO = 1.5; // file has at least 1.5x the pixels it needs on each axis
  const UNDERSIZED_RATIO = 0.9; // file has less than 90% of the pixels it needs
  const SEVERE_OVERSIZED = 2;
  const SEVERE_UNDERSIZED = 0.75;
  const MAX_ITEMS = 50;
  const LOAD_TIMEOUT_MS = 3000;

  const dpr = window.devicePixelRatio || 1;

  const round2 = (n) => Math.round(n * 100) / 100;
  const px = (v) => parseFloat(v) || 0;

  // A data: URL cut to its first characters; any other URL whole
  const clippedUrl = (url) => (url.startsWith("data:") ? url.slice(0, 60) : url);
  const fileName = (url) => url.split("?")[0].split("/").pop() || url;

  // @shared uniqueSelector
  // A CSS selector that matches only el in its document (or shadow root): its id when it is unique,
  // otherwise a path of tag, classes and :nth-of-type() that goes up to the nearest ancestor with a
  // unique id, or to the root, and stops as soon as it matches one element.
  function uniqueSelector(el) {
    const root = el.getRootNode();
    const matchesOne = (selector) => {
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
      let part = tag + Array.from(node.classList).slice(0, 2).map((c) => `.${window.CSS.escape(c)}`).join("");
      const siblings = node.parentNode ? Array.from(node.parentNode.children) : [node];
      if (siblings.filter((s) => s.matches(part)).length > 1) {
        part += `:nth-of-type(${siblings.filter((s) => s.localName === tag).indexOf(node) + 1})`;
      }
      parts.unshift(part);
      if (matchesOne(parts.join(" > "))) break;
      node = node.parentElement;
    }
    return parts.join(" > ");
  }
  // @end-shared uniqueSelector

  // An SVG scales to any size, so its pixels are not measured. The extension names most of them; the
  // content type of the response names an SVG of the page served without it, such as an image service
  // that takes the format in the query. The browser gives the content type only for a response it can
  // read: an SVG of another origin without the extension is measured as a raster image.
  const typeByUrl = new Map(performance.getEntriesByType("resource").map((e) => [e.name, e.contentType]));
  function isVector(url) {
    return /^data:image\/svg/i.test(url) || /\.svg([?#]|$)/i.test(url) || typeByUrl.get(url) === "image/svg+xml";
  }

  // The size of the file in pixels. HTMLImageElement.naturalWidth is corrected by the srcset
  // density (a 400px file picked as "2x" reports 200), so a fresh Image, which has no srcset,
  // gives the real pixels. The file comes from the browser cache.
  function loadPixels(url) {
    return new Promise((resolve) => {
      const probe = new Image();
      const timer = setTimeout(() => resolve(null), LOAD_TIMEOUT_MS);
      probe.onload = () => {
        clearTimeout(timer);
        resolve({ width: probe.naturalWidth, height: probe.naturalHeight });
      };
      probe.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      probe.src = ownRequestUrl(url);
    });
  }

  // Bytes of each image URL; null when the browser hides them (cross-origin without
  // Timing-Allow-Origin).
  const transferByUrl = new Map();
  performance.getEntriesByType("resource").filter((e) => !isOwnRequest(e)).forEach((e) => {
    if (e.initiatorType !== "img" && e.initiatorType !== "css" && e.initiatorType !== "other") return;
    const bytes = e.transferSize > 0 ? e.transferSize : e.encodedBodySize > 0 ? e.encodedBodySize : null;
    if (bytes !== null) transferByUrl.set(e.name, bytes);
  });

  // Scale from file pixels to CSS pixels on each axis, following object-fit.
  function scaleOf(img, boxW, boxH, fileW, fileH) {
    const fit = getComputedStyle(img).objectFit;
    const sx = boxW / fileW;
    const sy = boxH / fileH;
    const contain = Math.min(sx, sy);
    const none = img.naturalWidth / fileW; // CSS pixels per file pixel, density-corrected
    if (fit === "cover") return { sx: Math.max(sx, sy), sy: Math.max(sx, sy) };
    if (fit === "contain") return { sx: contain, sy: contain };
    if (fit === "none") return { sx: none, sy: none };
    if (fit === "scale-down") {
      const s = Math.min(contain, none);
      return { sx: s, sy: s };
    }
    return { sx, sy }; // fill
  }

  // What the srcset that gave an image its file says about that file: its w descriptor (null with x
  // descriptors or none), the w of every candidate, whether that srcset has sizes, and whether the
  // descriptor is more than 10% off the real width of the file, which makes the browser pick it for
  // the wrong slots. null when the image has no srcset.
  function srcsetFacts(img, url, fileWidth) {
    const el = srcsetElement(img);
    const srcset = el.getAttribute("srcset");
    if (!srcset) return null;
    const candidates = parseSrcset(srcset);
    const widthOf = (c) => {
      const match = c.descriptor.match(/^(\d+)w$/);
      return match ? Number(match[1]) : null;
    };
    const picked = candidates.find((c) => withoutHash(c.url) === withoutHash(url));
    const width = picked ? widthOf(picked) : null;
    return {
      width,
      widths: candidates.map(widthOf).filter((w) => w !== null),
      hasSizes: el.hasAttribute("sizes"),
      mismatch: width !== null && Math.abs(width - fileWidth) / fileWidth > 0.1,
    };
  }

  // Why an image is oversized. With w descriptors, naturalWidth is the width of the file divided by
  // its density, which is the width the browser resolved from sizes as long as the descriptor is the
  // width of the file: declaredWidth. null, with a cause of null, when it cannot be told.
  function causeOf(facts, img, renderedWidth, neededWidth) {
    if (!facts) return { cause: "no-srcset", declaredWidth: null, text: "One file for every size: add a srcset with smaller widths" };
    if (facts.width === null || facts.mismatch) return { cause: null, declaredWidth: null, text: null };
    const declaredWidth = Math.round(img.naturalWidth);
    if (!facts.hasSizes)
      return {
        cause: "srcset-without-sizes",
        declaredWidth,
        text: `The srcset has w descriptors and no sizes, so the browser assumes 100vw (${declaredWidth}px) for an image that renders at ${renderedWidth}px: add sizes`,
      };
    if (declaredWidth >= OVERSIZED_RATIO * renderedWidth)
      return { cause: "sizes-too-large", declaredWidth, text: `sizes declares ${declaredWidth}px, the image renders at ${renderedWidth}px: make sizes match the layout` };
    if (!facts.widths.some((w) => w < facts.width && w >= neededWidth))
      return {
        cause: "no-smaller-candidate",
        declaredWidth,
        text: `The srcset has no file between the ${neededWidth}px needed and the ${facts.width}w picked: add a smaller width`,
      };
    return { cause: null, declaredWidth, text: null };
  }

  const images = Array.from(document.querySelectorAll("img"));
  let skippedHidden = 0;
  let skippedNotLoaded = 0;
  let skippedVector = 0;

  const candidates = [];
  images.forEach((img) => {
    const rect = img.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return void skippedHidden++;
    const url = img.currentSrc || img.src || "";
    if (!img.complete || img.naturalWidth === 0 || !url) return void skippedNotLoaded++;
    if (isVector(url)) return void skippedVector++;
    candidates.push({ img, rect, url });
  });

  const pixelsByUrl = new Map();
  await Promise.all(
    [...new Set(candidates.map((c) => c.url))].map(async (url) => {
      pixelsByUrl.set(url, await loadPixels(url));
    }),
  );

  const flagged = [];
  // The cause of each oversized item, in words for its issue
  const causeTexts = new Map();
  const widthMismatches = [];
  let checked = 0;
  let wastedPixels = 0;
  const wastedBytesByUrl = new Map();

  candidates.forEach(({ img, rect, url }) => {
    const file = pixelsByUrl.get(url);
    if (!file || !file.width || !file.height) return void skippedNotLoaded++;
    checked++;

    const style = getComputedStyle(img);
    const boxW = rect.width - px(style.paddingLeft) - px(style.paddingRight) - px(style.borderLeftWidth) - px(style.borderRightWidth);
    const boxH = rect.height - px(style.paddingTop) - px(style.paddingBottom) - px(style.borderTopWidth) - px(style.borderBottomWidth);
    if (boxW <= 0 || boxH <= 0) return;

    const facts = srcsetFacts(img, url, file.width);
    if (facts?.mismatch && !widthMismatches.some((m) => m.url === url)) widthMismatches.push({ url, descriptor: facts.width, fileWidth: file.width });

    const { sx, sy } = scaleOf(img, boxW, boxH, file.width, file.height);
    const neededWidth = Math.round(file.width * sx * dpr);
    const neededHeight = Math.round(file.height * sy * dpr);
    // Pixels of the file per device pixel drawn, on the tighter axis
    const ratio = Math.min(1 / (sx * dpr), 1 / (sy * dpr));

    let verdict = null;
    if (ratio >= OVERSIZED_RATIO) verdict = "oversized";
    else if (ratio < UNDERSIZED_RATIO) verdict = "undersized";
    if (!verdict) return;

    const filePixels = file.width * file.height;
    const wasted = verdict === "oversized" ? Math.max(0, filePixels - neededWidth * neededHeight) : 0;
    const transferBytes = transferByUrl.get(url) ?? null;
    const wastedBytes = transferBytes === null ? null : Math.round(transferBytes * (wasted / filePixels));

    wastedPixels += wasted;
    if (wastedBytes !== null) wastedBytesByUrl.set(url, Math.max(wastedBytesByUrl.get(url) ?? 0, wastedBytes));

    const { cause, declaredWidth, text } =
      verdict === "oversized" ? causeOf(facts, img, Math.round(boxW), neededWidth) : { cause: null, declaredWidth: null, text: null };

    const item = {
      selector: uniqueSelector(img),
      url: clippedUrl(url),
      verdict,
      naturalWidth: file.width,
      naturalHeight: file.height,
      renderedWidth: Math.round(boxW),
      renderedHeight: Math.round(boxH),
      neededWidth,
      neededHeight,
      ratio: round2(ratio),
      wastedPixels: wasted,
      transferBytes,
      wastedBytes,
      hasSrcset: img.hasAttribute("srcset"),
      hasSizes: img.hasAttribute("sizes"),
      cause,
      declaredWidth,
    };
    if (text) causeTexts.set(item, text);
    flagged.push(item);
  });

  // Most waste first; undersized images (no waste) follow, the blurriest first
  flagged.sort((a, b) => b.wastedPixels - a.wastedPixels || a.ratio - b.ratio);

  const oversized = flagged.filter((f) => f.verdict === "oversized").length;
  const undersized = flagged.length - oversized;
  // An image used several times downloads once, so each URL counts once
  const wastedBytes = [...wastedBytesByUrl.values()].reduce((a, b) => a + b, 0);

  const issues = flagged.map((f) => {
    const size = `${f.naturalWidth}x${f.naturalHeight}`;
    const shown = `${f.neededWidth}x${f.neededHeight}`;
    if (f.verdict === "oversized") {
      const kb = f.wastedBytes === null ? "" : `, about ${Math.round(f.wastedBytes / 1024)} KB wasted`;
      return {
        code: "oversized",
        severity: f.ratio >= SEVERE_OVERSIZED ? "warning" : "info",
        message: `${fileName(f.url)}: ${size} file for a ${shown} slot at ${dpr}x (${f.ratio}x too large${kb})${causeTexts.has(f) ? `. ${causeTexts.get(f)}` : ""}`,
        target: f.url,
      };
    }
    return {
      code: "undersized",
      severity: f.ratio < SEVERE_UNDERSIZED ? "warning" : "info",
      message: `${fileName(f.url)}: ${size} file for a ${shown} slot at ${dpr}x (blurry, needs ${round2(1 / f.ratio)}x more pixels)`,
      target: f.url,
    };
  });

  // A w descriptor that is not the width of its file: the browser picks the file for slots of the
  // declared width, so a larger file reaches small slots, and the cause of an oversized image cannot be told
  widthMismatches.forEach((m) => {
    issues.push({
      code: "srcset-width-mismatch",
      severity: "warning",
      message: `${fileName(clippedUrl(m.url))}: the srcset declares it as ${m.descriptor}w and the file is ${m.fileWidth}px wide, so the browser picks it for slots of the wrong width`,
      target: clippedUrl(m.url),
    });
  });

  const items = flagged.slice(0, MAX_ITEMS);

  console.group("%cOversized Images", "font-weight: bold; font-size: 14px;");
  console.log(`   Images checked : ${checked} (devicePixelRatio ${dpr})`);
  console.log(`   Oversized      : ${oversized}`);
  console.log(`   Undersized     : ${undersized}`);
  console.log(`   Wasted pixels  : ${wastedPixels.toLocaleString()}`);
  console.log(`   Wasted bytes   : ${Math.round(wastedBytes / 1024)} KB (estimated)`);
  if (items.length > 0) {
    console.table(
      items.map((f) => ({
        image: fileName(f.url).slice(0, 40),
        verdict: f.verdict,
        file: `${f.naturalWidth}x${f.naturalHeight}`,
        needed: `${f.neededWidth}x${f.neededHeight}`,
        ratio: f.ratio,
        "wasted KB": f.wastedBytes === null ? "n/a" : Math.round(f.wastedBytes / 1024),
      })),
    );
  } else {
    console.log("%cNo oversized or undersized images found.", "color: #22c55e; font-weight: bold;");
  }
  console.groupEnd();

  return {
    script: "Oversized-Images",
    status: "ok",
    count: flagged.length,
    details: {
      devicePixelRatio: dpr,
      totalImages: images.length,
      imagesChecked: checked,
      oversized,
      undersized,
      wastedPixels,
      wastedBytes,
      skippedHidden,
      skippedNotLoaded,
      skippedVector,
    },
    items,
    issues,
  };
})();
