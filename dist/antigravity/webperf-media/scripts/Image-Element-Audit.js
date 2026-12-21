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
  function isInViewport(el) {
    const rect = el.getBoundingClientRect();
    return rect.top < window.innerHeight && rect.bottom > 0 && rect.left < window.innerWidth && rect.right > 0 && rect.width > 0 && rect.height > 0;
  }
  function estimateLcpCandidate(imgs) {
    let candidate = null;
    let maxArea = 0;
    imgs.filter(isInViewport).forEach(img => {
      const {width: width, height: height} = img.getBoundingClientRect();
      const area = width * height;
      if (area > maxArea) {
        maxArea = area;
        candidate = img;
      }
    });
    return candidate;
  }
  function getLastLcpEntry() {
    return new Promise(resolve => {
      const entries = [];
      const observer = new PerformanceObserver(list => entries.push(...list.getEntries()));
      observer.observe({
        type: "largest-contentful-paint",
        buffered: true
      });
      setTimeout(() => {
        observer.disconnect();
        resolve(entries.at(-1) ?? null);
      }, 100);
    });
  }
  async function findLcpCandidate(imgs) {
    if (!PerformanceObserver.supportedEntryTypes?.includes("largest-contentful-paint")) return {
      candidate: estimateLcpCandidate(imgs),
      nonImageTag: null
    };
    const entry = await getLastLcpEntry();
    if (!entry) return {
      candidate: estimateLcpCandidate(imgs),
      nonImageTag: null
    };
    const el = entry.element;
    if (el?.tagName === "IMG") return imgs.includes(el) ? {
      candidate: el,
      nonImageTag: null
    } : {
      candidate: null,
      nonImageTag: "IMG"
    };
    if (!el && entry.url) {
      const byUrl = imgs.find(img => (img.currentSrc || img.src) === entry.url) ?? null;
      return {
        candidate: byUrl,
        nonImageTag: byUrl ? null : "unknown"
      };
    }
    return {
      candidate: null,
      nonImageTag: el ? el.tagName : "unknown"
    };
  }
  function detectFormat(url) {
    if (!url) return "unknown";
    const lower = url.toLowerCase();
    const path = lower.split("?")[0];
    const query = lower.includes("?") ? lower.split("?")[1] : "";
    const cloudinaryMatch = path.match(/\/f_(auto|avif|webp|jxl|png|jpg|jpeg|gif|svg)[,/]/);
    if (cloudinaryMatch) {
      const fmt = cloudinaryMatch[1];
      return fmt === "auto" ? "auto (cdn)" : fmt === "jpeg" ? "jpg" : fmt;
    }
    const qMatch = query.match(/(?:^|&)(?:fm|format)=(avif|webp|jxl|png|jpg|jpeg|gif|svg)(?:&|$)/);
    if (qMatch) return qMatch[1] === "jpeg" ? "jpg" : qMatch[1];
    const extMatch = path.match(/\.(avif|webp|jxl|png|gif|svg|jpg|jpeg)(?:[?#]|$)/);
    if (extMatch) return extMatch[1] === "jpeg" ? "jpg" : extMatch[1];
    const lastSegment = path.split("/").pop() || "";
    if (!lastSegment.includes(".")) return "auto (cdn?)";
    return "unknown";
  }
  function isModernFormat(format) {
    return [ "avif", "webp", "jxl", "auto (cdn)", "auto (cdn?)" ].includes(format);
  }
  let formatGuessedCount = 0;
  function formatOfContentType(contentType) {
    const type = (contentType || "").split(";")[0].trim().toLowerCase();
    return [ "avif", "webp", "jxl", "png", "gif", "svg" ].find(f => type.includes(f)) ?? (type.includes("jpeg") ? "jpg" : null);
  }
  const typeByUrl = new Map(performance.getEntriesByType("resource").filter(e => !isOwnRequest(e)).map(e => [ e.name, e.contentType ]));
  async function fetchFormat(url) {
    if (!url) return {
      format: detectFormat(url),
      read: false
    };
    const known = formatOfContentType(typeByUrl.get(url));
    if (known) return {
      format: known,
      read: true
    };
    try {
      const res = await fetch(ownRequestUrl(url), {
        cache: "force-cache"
      });
      const format = formatOfContentType(res.headers.get("content-type"));
      if (format) return {
        format: format,
        read: true
      };
    } catch {
      formatGuessedCount++;
    }
    return {
      format: detectFormat(url),
      read: false
    };
  }
  function shortSrc(url) {
    if (!url) return "";
    return url.split("/").pop()?.split("?")[0]?.slice(0, 40) || url.slice(-40);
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
  function mediaExcludesViewport(media) {
    if (!media) return false;
    try {
      return !window.matchMedia(media).matches;
    } catch {
      return true;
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
  function imagePreloadUse(maxElements = 5000) {
    const key = url => {
      try {
        const parsed = new URL(url, document.baseURI);
        return parsed.origin + parsed.pathname + parsed.search;
      } catch {
        return null;
      }
    };
    const collect = (urls, url) => {
      const k = url ? key(url) : null;
      if (k) urls.add(k);
    };
    let elementUrls = null;
    let styleUrls = null;
    let stylesComplete = true;
    const readElements = () => {
      const urls = new Set;
      document.querySelectorAll("img").forEach(img => {
        if (img.complete && img.currentSrc) return collect(urls, img.currentSrc);
        collect(urls, img.getAttribute("src"));
        parseSrcset(img.getAttribute("srcset")).forEach(c => collect(urls, c.url));
        if (img.parentElement?.tagName === "PICTURE") img.parentElement.querySelectorAll("source").forEach(source => parseSrcset(source.getAttribute("srcset")).forEach(c => collect(urls, c.url)));
      });
      document.querySelectorAll("video[poster]").forEach(video => collect(urls, video.getAttribute("poster")));
      document.querySelectorAll('input[type="image"][src]').forEach(input => collect(urls, input.getAttribute("src")));
      document.querySelectorAll("image").forEach(image => collect(urls, image.getAttribute("href") || image.getAttribute("xlink:href")));
      return urls;
    };
    const readStyles = () => {
      const urls = new Set;
      const elements = document.querySelectorAll("*");
      stylesComplete = elements.length <= maxElements;
      const properties = [ "background-image", "mask-image", "border-image-source", "list-style-image", "content" ];
      for (let i = 0; i < Math.min(elements.length, maxElements); i++) for (const pseudo of [ null, "::before", "::after" ]) {
        const style = getComputedStyle(elements[i], pseudo);
        for (const property of properties) {
          const value = style.getPropertyValue(property);
          if (!value.includes("url(")) continue;
          for (const match of value.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) collect(urls, match[2]);
        }
      }
      return urls;
    };
    return (href, imagesrcset) => {
      const wanted = [ href, ...parseSrcset(imagesrcset).map(c => c.url) ].filter(Boolean).map(key).filter(Boolean);
      if (wanted.length === 0) return null;
      elementUrls ||= readElements();
      if (wanted.some(url => elementUrls.has(url))) return true;
      styleUrls ||= readStyles();
      if (wanted.some(url => styleUrls.has(url))) return true;
      return stylesComplete ? false : null;
    };
  }
  const preloadUrls = link => [ link.getAttribute("href"), ...parseSrcset(link.getAttribute("imagesrcset")).map(c => c.url) ].filter(Boolean).map(withoutHash);
  function findPreloadForLcp(img, preloads) {
    const src = withoutHash(img.currentSrc || img.src || "");
    const match = preloads.find(link => preloadUrls(link).includes(src)) ?? null;
    if (match) return {
      match: match,
      mismatchUrl: null
    };
    const downloaded = new Set(performance.getEntriesByType("resource").filter(e => !isOwnRequest(e)).map(e => withoutHash(e.name)));
    const used = imagePreloadUse();
    for (const link of preloads) {
      if (mediaExcludesViewport(link.getAttribute("media"))) continue;
      const url = preloadUrls(link).find(u => downloaded.has(u));
      if (url && used(link.getAttribute("href"), link.getAttribute("imagesrcset")) === false) return {
        match: null,
        mismatchUrl: url
      };
    }
    return {
      match: null,
      mismatchUrl: null
    };
  }
  function sizesOfImage(img) {
    const src = withoutHash(img.currentSrc || "");
    if (img.parentElement?.tagName === "PICTURE") {
      const source = Array.from(img.parentElement.querySelectorAll("source")).find(s => parseSrcset(s.getAttribute("srcset")).some(c => withoutHash(c.url) === src));
      if (source) return source.getAttribute("sizes");
    }
    return img.getAttribute("sizes");
  }
  const sameSizes = (a, b) => (a || "").trim().replace(/\s+/g, " ").toLowerCase() === (b || "").trim().replace(/\s+/g, " ").toLowerCase();
  function requestedAfterParsing(img) {
    const navigation = performance.getEntriesByType("navigation")[0];
    const src = withoutHash(img.currentSrc || img.src || "");
    const entry = performance.getEntriesByType("resource").find(e => !isOwnRequest(e) && withoutHash(e.name) === src);
    if (!navigation || !entry) return null;
    return entry.startTime > navigation.domInteractive;
  }
  function parseSizes(sizes) {
    const entries = [];
    let depth = 0;
    let current = "";
    for (const ch of sizes || "") {
      if (ch === "(") depth++; else if (ch === ")") depth = Math.max(0, depth - 1);
      if (ch === "," && depth === 0) {
        entries.push(current);
        current = "";
      } else current += ch;
    }
    entries.push(current);
    return entries.map(e => e.trim()).filter(Boolean).map(entry => {
      if (entry.endsWith(")")) {
        let level = 0;
        let open = entry.length - 1;
        for (;open >= 0; open--) if (entry[open] === ")") level++; else if (entry[open] === "(" && --level === 0) break;
        let start = open;
        while (start > 0 && /[\w-]/.test(entry[start - 1])) start--;
        return start < open ? {
          condition: entry.slice(0, start).trim(),
          size: entry.slice(start)
        } : {
          condition: entry,
          size: ""
        };
      }
      const at = entry.search(/\S+$/);
      return {
        condition: entry.slice(0, at).trim(),
        size: entry.slice(at)
      };
    });
  }
  const validSize = size => size === "auto" || /^([\d.]|(calc|min|max|clamp)\()/i.test(size) && !size.includes("%") && window.CSS.supports("width", size);
  function simpleCondition(condition) {
    const match = condition.match(/^\(\s*(min|max)-width\s*:\s*(\d*\.?\d+)(px|em|rem)\s*\)$/i);
    return match ? {
      kind: match[1].toLowerCase(),
      value: Number(match[2]),
      unit: match[3].toLowerCase()
    } : null;
  }
  function unreachableSize(entries) {
    const valid = entries.filter(e => validSize(e.size));
    for (let i = 0; i < valid.length; i++) {
      const later = valid[i];
      const laterCondition = simpleCondition(later.condition);
      for (let j = 0; j < i; j++) {
        const earlier = valid[j];
        if (!earlier.condition && earlier.size !== "auto") return {
          entry: later,
          because: earlier
        };
        const earlierCondition = simpleCondition(earlier.condition);
        if (earlierCondition && laterCondition && earlierCondition.kind === laterCondition.kind && earlierCondition.unit === laterCondition.unit && (earlierCondition.kind === "min" ? earlierCondition.value <= laterCondition.value : earlierCondition.value >= laterCondition.value)) return {
          entry: later,
          because: earlier
        };
      }
    }
    return null;
  }
  function srcsetDescriptors(srcset) {
    const kinds = new Set;
    const invalid = [];
    parseSrcset(srcset).forEach(candidate => {
      const tokens = candidate.descriptor.split(/\s+/).filter(Boolean);
      const w = tokens.filter(t => /^\d+w$/.test(t)).length;
      const x = tokens.filter(t => /^(\d+\.?\d*|\.\d+)x$/.test(t)).length;
      const h = tokens.filter(t => /^\d+h$/.test(t)).length;
      if (tokens.length !== w + x + h || w > 1 || x > 1 || w && x || h && !w) invalid.push(candidate); else kinds.add(w ? "w" : "x");
    });
    return {
      kinds: kinds,
      invalid: invalid
    };
  }
  const elementLabel = el => el.localName === "source" ? `<source${el.getAttribute("type") ? ` type="${el.getAttribute("type")}"` : ""}${el.getAttribute("media") ? ` media="${el.getAttribute("media")}"` : ""}>` : "<img>";
  const quoteSize = e => `"${[ e.condition, e.size ].filter(Boolean).join(" ")}"`;
  function srcsetSizesIssues(el, renderedWidth) {
    const issues = [];
    const label = elementLabel(el);
    const srcset = el.getAttribute("srcset");
    const sizes = el.getAttribute("sizes");
    const {kinds: kinds, invalid: invalid} = srcsetDescriptors(srcset);
    if (invalid.length > 0) issues.push({
      code: "srcset-invalid-descriptor",
      s: "error",
      msg: `${label} srcset: ${invalid.map(c => `"${c.descriptor}"`).join(", ")} ${invalid.length === 1 ? "is not a w or x descriptor" : "are not w or x descriptors"}, so the browser drops ${invalid.length === 1 ? "that candidate" : "those candidates"}`
    });
    if (kinds.size > 1) issues.push({
      code: "srcset-mixed-descriptors",
      s: "error",
      msg: `${label} srcset mixes w and x descriptors (a candidate without one counts as 1x): use w descriptors with sizes, or x descriptors alone`
    });
    const onlyW = kinds.size === 1 && kinds.has("w");
    if (onlyW && sizes === null && renderedWidth > 0 && renderedWidth < window.innerWidth * 0.9) issues.push({
      code: "srcset-w-without-sizes",
      s: "warning",
      msg: `${label} has w descriptors and no sizes, so the browser picks a file for 100vw (${window.innerWidth}px) while the image renders at ${Math.round(renderedWidth)}px: add sizes`
    });
    if (sizes !== null) {
      const entries = parseSizes(sizes);
      const bad = entries.filter(e => !validSize(e.size));
      if (bad.length > 0) issues.push({
        code: "sizes-invalid-length",
        s: "error",
        msg: `${label} sizes: ${bad.map(quoteSize).join(", ")} ${bad.length === 1 ? "does not end in" : "do not end in"} a CSS length (px, vw, em, calc()), so the browser skips ${bad.length === 1 ? "that entry" : "those entries"}`
      });
      if (!kinds.has("w") && invalid.length === 0) issues.push({
        code: "sizes-without-w-descriptors",
        s: "info",
        msg: `${label} has sizes and no w descriptors in its srcset, so sizes has no effect`
      });
      const unreachable = unreachableSize(entries);
      if (unreachable) issues.push({
        code: "sizes-unreachable-condition",
        s: "warning",
        msg: `${label} sizes: ${quoteSize(unreachable.entry)} is never used, because the browser takes the first entry that matches and ${quoteSize(unreachable.because)} before it matches first`
      });
    }
    return issues;
  }
  function srcsetElement(img) {
    if (img.parentElement?.tagName === "PICTURE") {
      const src = withoutHash(img.currentSrc || "");
      const source = Array.from(img.parentElement.querySelectorAll("source")).find(s => parseSrcset(s.getAttribute("srcset")).some(c => withoutHash(c.url) === src));
      if (source) return source;
    }
    return img;
  }
  function spaceReserved(img) {
    const picked = srcsetElement(img);
    if (picked.localName === "source" && picked.hasAttribute("width") && picked.hasAttribute("height")) return true;
    if (!/\d/.test(getComputedStyle(img).aspectRatio)) return false;
    const computed = img.computedStyleMap?.();
    if (!computed) return true;
    return [ "width", "height" ].some(property => String(computed.get(property)) !== "auto");
  }
  function srcsetDescriptorOf(img) {
    const el = srcsetElement(img);
    if (!el.getAttribute("srcset")) return null;
    const {kinds: kinds} = srcsetDescriptors(el.getAttribute("srcset"));
    return kinds.size === 1 ? [ ...kinds ][0] : null;
  }
  const TYPE_FORMATS = {
    "image/avif": "avif",
    "image/webp": "webp",
    "image/jxl": "jxl",
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/svg+xml": "svg"
  };
  const FORMAT_NAMES = {
    avif: "AVIF",
    webp: "WebP",
    jxl: "JPEG XL",
    png: "PNG",
    jpg: "JPEG",
    gif: "GIF",
    svg: "SVG"
  };
  const FORMAT_RANK = {
    avif: 3,
    webp: 2,
    jpg: 1,
    png: 1
  };
  const typeOf = source => (source.getAttribute("type") || "").trim().toLowerCase();
  const mediaOf = source => (source.getAttribute("media") || "").trim().replace(/\s+/g, " ").toLowerCase();
  function sourceFormat(source) {
    if (typeOf(source)) return TYPE_FORMATS[typeOf(source)] ?? null;
    const first = parseSrcset(source.getAttribute("srcset"))[0];
    return first ? detectFormat(first.url) : null;
  }
  function pictureIssues(img, format, formatRead) {
    const issues = [];
    const sources = Array.from(img.parentElement.querySelectorAll("source"));
    const picked = srcsetElement(img);
    const declared = picked.localName === "source" ? TYPE_FORMATS[typeOf(picked)] : null;
    if (declared && formatRead && declared !== format && !detectFormat(img.currentSrc).startsWith("auto")) issues.push({
      code: "picture-type-mismatch",
      s: "error",
      msg: `${elementLabel(picked)} declares ${typeOf(picked)} and its file is ${format}: the browser picks the source by its type, so this <picture> does not serve the format it declares`
    });
    const blind = sources.findIndex((source, i) => i < sources.length - 1 && !typeOf(source) && !mediaOf(source));
    if (blind !== -1) {
      const after = sources.length - blind - 1;
      issues.push({
        code: "picture-source-without-type",
        s: "warning",
        msg: `${elementLabel(sources[blind])} has no type and no media, so the browser always picks it first and never uses the ${after} <source>${after === 1 ? "" : "s"} after it`
      });
    }
    const seen = new Set;
    const duplicate = sources.find(source => {
      if (!typeOf(source)) return false;
      const key = `${typeOf(source)}|${mediaOf(source)}`;
      if (seen.has(key)) return true;
      seen.add(key);
      return false;
    });
    if (duplicate) issues.push({
      code: "picture-duplicate-source",
      s: "info",
      msg: `${elementLabel(duplicate)} repeats the type${mediaOf(duplicate) ? " and media" : ""} of an earlier <source>, so the browser never uses it`
    });
    const ranked = sources.filter(source => FORMAT_RANK[TYPE_FORMATS[typeOf(source)]]);
    let order = null;
    ranked.forEach((later, j) => {
      const earlier = ranked.slice(0, j).find(e => mediaOf(e) === mediaOf(later) && FORMAT_RANK[TYPE_FORMATS[typeOf(e)]] < FORMAT_RANK[TYPE_FORMATS[typeOf(later)]]);
      if (earlier && !order) order = {
        earlier: earlier,
        later: later
      };
    });
    if (order) {
      const first = FORMAT_NAMES[TYPE_FORMATS[typeOf(order.earlier)]];
      const second = FORMAT_NAMES[TYPE_FORMATS[typeOf(order.later)]];
      issues.push({
        code: "picture-format-order",
        s: "info",
        msg: `${elementLabel(order.earlier)} (${first}) comes before ${elementLabel(order.later)} (${second}): a browser that supports both takes ${first}, so ${second} is only used where ${first} is not supported`
      });
    }
    return issues;
  }
  const pictureHasModernSource = img => Array.from(img.parentElement.querySelectorAll("source")).some(source => isModernFormat(sourceFormat(source)));
  const images = Array.from(document.querySelectorAll("img"));
  if (images.length === 0) {
    return {
      script: "Image-Element-Audit",
      status: "ok",
      count: 0,
      corsLimitedAnalysis: false,
      items: [],
      issues: []
    };
  }
  const hasSource = img => Boolean(img.currentSrc) || Boolean(img.getAttribute("src")?.trim()) || Boolean(img.getAttribute("srcset")?.trim()) || img.parentElement?.tagName === "PICTURE" && Array.from(img.parentElement.querySelectorAll("source")).some(source => source.getAttribute("srcset")?.trim());
  const withoutSrc = images.filter(img => !hasSource(img));
  const withSrc = images.filter(hasSource);
  const {candidate: lcpCandidate, nonImageTag: nonImageTag} = await findLcpCandidate(images);
  const imagePreloads = Array.from(document.querySelectorAll('link[rel="preload"][as="image"]'));
  const fetchedFormats = await Promise.all(withSrc.map(img => fetchFormat(img.currentSrc || img.src)));
  const formats = fetchedFormats.map(f => f.format);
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
  const audited = withSrc.map((img, i) => {
    const inViewport = isInViewport(img);
    const isLcp = img === lcpCandidate;
    const rect = img.getBoundingClientRect();
    const src = img.currentSrc || img.src || "";
    const format = formats[i];
    const inPicture = img.parentElement?.tagName === "PICTURE";
    const loading = img.getAttribute("loading");
    const decoding = img.getAttribute("decoding");
    const fetchpriority = img.getAttribute("fetchpriority");
    const hasDimensions = img.hasAttribute("width") && img.hasAttribute("height");
    const reserved = hasDimensions || spaceReserved(img);
    const issues = [];
    let lcpPreload = null;
    let lcpPreloadMismatch = null;
    if (isLcp) {
      if (fetchpriority !== "high") issues.push({
        code: "lcp-no-fetchpriority",
        s: "error",
        msg: 'Add fetchpriority="high" to the LCP image'
      });
      if (loading === "lazy") issues.push({
        code: "lcp-lazy",
        s: "error",
        msg: 'Remove loading="lazy" from the LCP image'
      });
      const preload = findPreloadForLcp(img, imagePreloads);
      lcpPreload = preload.match;
      lcpPreloadMismatch = preload.mismatchUrl;
      if (lcpPreloadMismatch) issues.push({
        code: "lcp-preload-mismatch",
        s: "warning",
        msg: `The preload downloads ${lcpPreloadMismatch}, which no element shows, and the LCP image loads another file: two downloads. Preload the file the image shows (the source a <picture> picks), or remove the preload`
      }); else if (!lcpPreload) issues.push(requestedAfterParsing(img) ? {
        code: "lcp-not-preloaded",
        s: "warning",
        msg: 'LCP image has no <link rel="preload" as="image">, and the browser requested it after parsing the HTML, as an image JavaScript inserts'
      } : {
        code: "lcp-not-preloaded",
        s: "info",
        msg: 'LCP image has no <link rel="preload" as="image">; it is requested while the HTML is parsed, so fetchpriority="high" matters more than a preload'
      }); else {
        if (lcpPreload.getAttribute("fetchpriority") !== "high") issues.push({
          code: "lcp-preload-no-fetchpriority",
          s: "info",
          msg: 'LCP image preload is missing fetchpriority="high"'
        });
        if (lcpPreload.hasAttribute("imagesrcset") && !sameSizes(lcpPreload.getAttribute("imagesizes"), sizesOfImage(img))) issues.push({
          code: "lcp-preload-sizes-mismatch",
          s: "info",
          msg: `The imagesizes of the preload ("${lcpPreload.getAttribute("imagesizes") || ""}") differs from the sizes of the image ("${sizesOfImage(img) || ""}"): on some viewports they pick different files, and the image downloads twice`
        });
      }
    } else if (inViewport) {
      if (loading === "lazy") issues.push({
        code: "lazy-in-viewport",
        s: "warning",
        msg: 'Remove loading="lazy" (image is above the fold)'
      });
    } else {
      if (loading !== "lazy") issues.push({
        code: "eager-off-viewport",
        s: "warning",
        msg: 'Add loading="lazy" (image is off-viewport)'
      });
      if (fetchpriority === "high") issues.push({
        code: "high-priority-off-viewport",
        s: "error",
        msg: 'Remove fetchpriority="high" (image is off-viewport)'
      });
    }
    if (loading === "lazy" && fetchpriority === "high") issues.push({
      code: "lazy-and-high-priority",
      s: "error",
      msg: 'Conflict: loading="lazy" + fetchpriority="high"'
    });
    if (!reserved) issues.push({
      code: "missing-dimensions",
      s: "warning",
      msg: "Missing width/height attributes (CLS risk)"
    });
    if (img.hasAttribute("srcset") || img.hasAttribute("sizes")) issues.push(...srcsetSizesIssues(img, rect.width));
    if (inPicture) {
      img.parentElement.querySelectorAll("source").forEach(source => {
        if (source.hasAttribute("srcset") || source.hasAttribute("sizes")) issues.push(...srcsetSizesIssues(source, rect.width));
      });
      issues.push(...pictureIssues(img, format, fetchedFormats[i].read));
    }
    if (!isModernFormat(format) && !(inPicture && pictureHasModernSource(img)) && format !== "svg") issues.push({
      code: "no-modern-format",
      s: "info",
      msg: "No modern format detected (WebP / AVIF / JXL)"
    });
    return {
      img: img,
      selector: uniqueSelector(img),
      inViewport: inViewport,
      isLcp: isLcp,
      src: src,
      format: format,
      loading: loading ?? "(not set)",
      decoding: decoding ?? "(not set)",
      fetchpriority: fetchpriority ?? "(not set)",
      hasDimensions: hasDimensions,
      reserved: reserved,
      hasSrcset: img.hasAttribute("srcset"),
      hasSizes: img.hasAttribute("sizes"),
      srcsetDescriptor: srcsetDescriptorOf(img),
      inPicture: inPicture,
      dimensions: `${Math.round(rect.width)}×${Math.round(rect.height)}`,
      lcpPreload: lcpPreload,
      lcpPreloadMismatch: lcpPreloadMismatch,
      issues: issues
    };
  });
  const WITHOUT_SRC_MESSAGE = `${withoutSrc.length} <img> without src or srcset load nothing until JavaScript fills them in, as in a carousel: put the real URL in src with loading="lazy" and width/height, so the browser loads them without waiting for the script and reserves their space`;
  const withIssues = audited.filter(r => r.issues.length > 0);
  const totalErrors = audited.flatMap(r => r.issues.filter(i => i.s === "error")).length;
  const totalWarnings = audited.flatMap(r => r.issues.filter(i => i.s === "warning")).length;
  const totalInfos = audited.flatMap(r => r.issues.filter(i => i.s === "info")).length;
  if (withoutSrc.length > 0) void 0;
  if (nonImageTag) {
  }
  if (lcpCandidate) {
    const lcp = audited.find(r => r.isLcp);
    lcp.fetchpriority;
    lcp.lcpPreload ? lcp.lcpPreload.getAttribute("fetchpriority") : lcp.lcpPreloadMismatch && lcp.lcpPreloadMismatch;
    if (lcp.lcpPreload) void 0;
  }
  if (withIssues.length > 0) {
    withIssues.forEach(r => {
      r.issues.some(i => i.s === "error");
      r.issues.forEach(issue => {
        issue.s === "error" || issue.s;
      });
    });
  } else {
  }
  if (withoutSrc.length > 0) {
  }
  const lcpData = lcpCandidate ? audited.find(r => r.isLcp) : null;
  const MAX_ITEMS = 50;
  const countBy = (r, severity) => r.issues.filter(i => i.s === severity).length;
  const rankedImages = [ ...audited ].sort((a, b) => Number(b.isLcp) - Number(a.isLcp) || countBy(b, "error") - countBy(a, "error") || countBy(b, "warning") - countBy(a, "warning") || b.issues.length - a.issues.length || Number(b.inViewport) - Number(a.inViewport));
  return {
    script: "Image-Element-Audit",
    status: "ok",
    count: images.length,
    corsLimitedAnalysis: formatGuessedCount > 0,
    details: {
      totalImages: images.length,
      withoutSrc: withoutSrc.length,
      formatGuessedCount: formatGuessedCount,
      inViewport: audited.filter(r => r.inViewport).length,
      offViewport: audited.filter(r => !r.inViewport).length,
      totalErrors: totalErrors,
      totalWarnings: totalWarnings,
      totalInfos: totalInfos,
      lcpCandidate: lcpData ? {
        selector: lcpData.selector,
        format: lcpData.format,
        fetchpriority: lcpData.fetchpriority,
        loading: lcpData.loading,
        preloaded: !!lcpData.lcpPreload,
        preloadMismatch: lcpData.lcpPreloadMismatch
      } : null
    },
    items: rankedImages.slice(0, MAX_ITEMS).map(r => ({
      selector: r.selector,
      url: r.src,
      format: r.format,
      inViewport: r.inViewport,
      isLCP: r.isLcp,
      loading: r.loading,
      decoding: r.decoding,
      fetchpriority: r.fetchpriority,
      hasDimensions: r.hasDimensions,
      hasSrcset: r.hasSrcset,
      hasSizes: r.hasSizes,
      srcsetDescriptor: r.srcsetDescriptor,
      inPicture: r.inPicture,
      issues: r.issues.map(i => ({
        code: i.code,
        severity: i.s,
        message: i.msg
      }))
    })),
    issues: [ ...nonImageTag ? [ {
      code: "lcp-not-img",
      severity: "info",
      message: `The LCP element is not an <img> (${nonImageTag === "unknown" ? "not in the page's images" : nonImageTag}), so no image is audited as the LCP`
    } ] : [], ...audited.flatMap(r => r.issues.map(i => ({
      code: i.code,
      severity: i.s,
      message: `${shortSrc(r.src) || "(no src)"}: ${i.msg}`,
      ...r.src ? {
        target: r.src.startsWith("data:") ? r.src.slice(0, 60) : r.src
      } : {}
    }))), ...withoutSrc.length > 0 ? [ {
      code: "images-without-src",
      severity: "info",
      message: WITHOUT_SRC_MESSAGE
    } ] : [] ]
  };
})();
