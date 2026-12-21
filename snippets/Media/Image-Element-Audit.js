// Image Element Audit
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

  // @shared isInViewport
  // Whether el has a size and some of it is inside the viewport
  function isInViewport(el) {
    const rect = el.getBoundingClientRect();
    return (
      rect.top < window.innerHeight &&
      rect.bottom > 0 &&
      rect.left < window.innerWidth &&
      rect.right > 0 &&
      rect.width > 0 &&
      rect.height > 0
    );
  }
  // @end-shared isInViewport

  // Fallback when the browser cannot report the LCP element: the largest image in the viewport
  function estimateLcpCandidate(imgs) {
    let candidate = null;
    let maxArea = 0;
    imgs.filter(isInViewport).forEach((img) => {
      const { width, height } = img.getBoundingClientRect();
      const area = width * height;
      if (area > maxArea) {
        maxArea = area;
        candidate = img;
      }
    });
    return candidate;
  }

  // Chrome only exposes largest-contentful-paint entries through a PerformanceObserver
  function getLastLcpEntry() {
    return new Promise((resolve) => {
      const entries = [];
      const observer = new PerformanceObserver((list) => entries.push(...list.getEntries()));
      observer.observe({ type: "largest-contentful-paint", buffered: true });
      setTimeout(() => {
        observer.disconnect();
        resolve(entries.at(-1) ?? null);
      }, 100);
    });
  }

  // The <img> the browser reports as the Largest Contentful Paint, or null when the LCP element is
  // not one of the page's images (text, a CSS background, a video). Estimates by area when the
  // browser reports no LCP.
  async function findLcpCandidate(imgs) {
    if (!PerformanceObserver.supportedEntryTypes?.includes("largest-contentful-paint")) {
      return { candidate: estimateLcpCandidate(imgs), nonImageTag: null };
    }
    const entry = await getLastLcpEntry();
    if (!entry) return { candidate: estimateLcpCandidate(imgs), nonImageTag: null };
    const el = entry.element;
    if (el?.tagName === "IMG") {
      return imgs.includes(el) ? { candidate: el, nonImageTag: null } : { candidate: null, nonImageTag: "IMG" };
    }
    // The element left the DOM after painting: find its image by URL
    if (!el && entry.url) {
      const byUrl = imgs.find((img) => (img.currentSrc || img.src) === entry.url) ?? null;
      return { candidate: byUrl, nonImageTag: byUrl ? null : "unknown" };
    }
    return { candidate: null, nonImageTag: el ? el.tagName : "unknown" };
  }

  // @shared detectFormat
  // The image format of a URL: from the transformations of a CDN, the query or the extension.
  // "auto (cdn)" when a CDN picks it, "auto (cdn?)" when the URL has no extension, as a CDN or a
  // DAM that serves the format the browser accepts.
  function detectFormat(url) {
    if (!url) return "unknown";
    const lower = url.toLowerCase();
    const path = lower.split("?")[0];
    const query = lower.includes("?") ? lower.split("?")[1] : "";

    // Cloudinary path transforms: /f_auto/, /f_avif,q_auto/, etc.
    const cloudinaryMatch = path.match(/\/f_(auto|avif|webp|jxl|png|jpg|jpeg|gif|svg)[,/]/);
    if (cloudinaryMatch) {
      const fmt = cloudinaryMatch[1];
      return fmt === "auto" ? "auto (cdn)" : fmt === "jpeg" ? "jpg" : fmt;
    }

    // Query string params: ?fm=webp (imgix), ?format=avif (generic)
    const qMatch = query.match(/(?:^|&)(?:fm|format)=(avif|webp|jxl|png|jpg|jpeg|gif|svg)(?:&|$)/);
    if (qMatch) return qMatch[1] === "jpeg" ? "jpg" : qMatch[1];

    // File extension in path
    const extMatch = path.match(/\.(avif|webp|jxl|png|gif|svg|jpg|jpeg)(?:[?#]|$)/);
    if (extMatch) return extMatch[1] === "jpeg" ? "jpg" : extMatch[1];

    // No extension at all: likely a DAM or CDN serving format via Accept header
    const lastSegment = path.split("/").pop() || "";
    if (!lastSegment.includes(".")) return "auto (cdn?)";

    return "unknown";
  }
  // @end-shared detectFormat

  function isModernFormat(format) {
    return ["avif", "webp", "jxl", "auto (cdn)", "auto (cdn?)"].includes(format);
  }

  // Images whose format could not be read from the response (fetch blocked by CORS) and was
  // guessed from the URL instead
  let formatGuessedCount = 0;

  // The image format a content type names, or null
  function formatOfContentType(contentType) {
    const type = (contentType || "").split(";")[0].trim().toLowerCase();
    return ["avif", "webp", "jxl", "png", "gif", "svg"].find((f) => type.includes(f)) ?? (type.includes("jpeg") ? "jpg" : null);
  }

  // The content type of each file the page loaded, which the browser keeps in Resource Timing. It is
  // empty for a file of another origin without CORS, and missing in the browsers without the field.
  const typeByUrl = new Map(
    performance
      .getEntriesByType("resource")
      .filter((e) => !isOwnRequest(e))
      .map((e) => [e.name, e.contentType])
  );

  // The format of an image and whether it was read from the response (read), or guessed from its URL.
  // The content type the browser already has comes first; the file is requested only without it.
  async function fetchFormat(url) {
    if (!url) return { format: detectFormat(url), read: false };
    const known = formatOfContentType(typeByUrl.get(url));
    if (known) return { format: known, read: true };
    try {
      const res = await fetch(ownRequestUrl(url), { cache: "force-cache" });
      const format = formatOfContentType(res.headers.get("content-type"));
      if (format) return { format, read: true };
    } catch {
      formatGuessedCount++;
    }
    return { format: detectFormat(url), read: false };
  }

  function shortSrc(url) {
    if (!url) return "";
    return url.split("/").pop()?.split("?")[0]?.slice(0, 40) || url.slice(-40);
  }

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

  // @shared mediaExcludesViewport
  // True when the media query of a hint does not match this viewport, or cannot be parsed: a
  // preload for another viewport is conditional, not unused
  function mediaExcludesViewport(media) {
    if (!media) return false;
    try {
      return !window.matchMedia(media).matches;
    } catch {
      return true;
    }
  }
  // @end-shared mediaExcludesViewport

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

  // @shared imagePreloadUse
  // Whether the page uses an image preload. The preload downloads its file whether anything uses it
  // or not, so its Resource Timing entry proves nothing: it is used when its URL, or a candidate of
  // its imagesrcset, is the file an <img> shows (currentSrc), a poster, an <input type="image">, an
  // SVG <image>, or a url() of the computed style of an element or of its ::before or ::after. An
  // <img> that has not picked its file yet, such as an off-screen lazy one, counts every candidate of
  // its src, its srcset and the <source>s of its <picture>. Returns a function of (href, imagesrcset)
  // that answers true, false, or null when it cannot tell: the page has more elements than the
  // maxElements whose styles it reads, or the preload has no URL.
  function imagePreloadUse(maxElements = 5000) {
    const key = (url) => {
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
      const urls = new Set();
      document.querySelectorAll("img").forEach((img) => {
        if (img.complete && img.currentSrc) return collect(urls, img.currentSrc);
        collect(urls, img.getAttribute("src"));
        parseSrcset(img.getAttribute("srcset")).forEach((c) => collect(urls, c.url));
        if (img.parentElement?.tagName === "PICTURE") {
          img.parentElement.querySelectorAll("source").forEach((source) => parseSrcset(source.getAttribute("srcset")).forEach((c) => collect(urls, c.url)));
        }
      });
      document.querySelectorAll("video[poster]").forEach((video) => collect(urls, video.getAttribute("poster")));
      document.querySelectorAll('input[type="image"][src]').forEach((input) => collect(urls, input.getAttribute("src")));
      document.querySelectorAll("image").forEach((image) => collect(urls, image.getAttribute("href") || image.getAttribute("xlink:href")));
      return urls;
    };

    const readStyles = () => {
      const urls = new Set();
      const elements = document.querySelectorAll("*");
      stylesComplete = elements.length <= maxElements;
      const properties = ["background-image", "mask-image", "border-image-source", "list-style-image", "content"];
      for (let i = 0; i < Math.min(elements.length, maxElements); i++) {
        for (const pseudo of [null, "::before", "::after"]) {
          const style = getComputedStyle(elements[i], pseudo);
          for (const property of properties) {
            const value = style.getPropertyValue(property);
            if (!value.includes("url(")) continue;
            for (const match of value.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) collect(urls, match[2]);
          }
        }
      }
      return urls;
    };

    return (href, imagesrcset) => {
      const wanted = [href, ...parseSrcset(imagesrcset).map((c) => c.url)].filter(Boolean).map(key).filter(Boolean);
      if (wanted.length === 0) return null;
      elementUrls ||= readElements();
      if (wanted.some((url) => elementUrls.has(url))) return true;
      styleUrls ||= readStyles();
      if (wanted.some((url) => styleUrls.has(url))) return true;
      return stylesComplete ? false : null;
    };
  }
  // @end-shared imagePreloadUse

  const preloadUrls = (link) =>
    [link.getAttribute("href"), ...parseSrcset(link.getAttribute("imagesrcset")).map((c) => c.url)].filter(Boolean).map(withoutHash);

  // What the image preloads of the page mean for the LCP image. match: a preload whose href, or a
  // candidate of its imagesrcset, is the file the image shows. mismatchUrl, when none matches: the
  // file a preload downloaded on this viewport that no element of the page shows, so the image was
  // a second download. A preload for another viewport, one the browser skipped (by its type), one
  // another element uses, or one that cannot be judged on a page too large to check is neither.
  function findPreloadForLcp(img, preloads) {
    const src = withoutHash(img.currentSrc || img.src || "");
    const match = preloads.find((link) => preloadUrls(link).includes(src)) ?? null;
    if (match) return { match, mismatchUrl: null };
    const downloaded = new Set(
      performance
        .getEntriesByType("resource")
        .filter((e) => !isOwnRequest(e))
        .map((e) => withoutHash(e.name))
    );
    const used = imagePreloadUse();
    for (const link of preloads) {
      if (mediaExcludesViewport(link.getAttribute("media"))) continue;
      const url = preloadUrls(link).find((u) => downloaded.has(u));
      if (url && used(link.getAttribute("href"), link.getAttribute("imagesrcset")) === false) return { match: null, mismatchUrl: url };
    }
    return { match: null, mismatchUrl: null };
  }

  // The sizes the browser used to pick the file of an image: that of the <source> of its <picture>
  // whose srcset holds the file, or its own
  function sizesOfImage(img) {
    const src = withoutHash(img.currentSrc || "");
    if (img.parentElement?.tagName === "PICTURE") {
      const source = Array.from(img.parentElement.querySelectorAll("source")).find((s) =>
        parseSrcset(s.getAttribute("srcset")).some((c) => withoutHash(c.url) === src)
      );
      if (source) return source.getAttribute("sizes");
    }
    return img.getAttribute("sizes");
  }
  const sameSizes = (a, b) => (a || "").trim().replace(/\s+/g, " ").toLowerCase() === (b || "").trim().replace(/\s+/g, " ").toLowerCase();

  // Whether the browser requested the image after it parsed the HTML. The preload scanner finds an
  // <img> of the HTML while the document is parsed, so a later request is an image that JavaScript
  // inserted or filled in, which only a preload makes the browser find early. null when the image
  // has no Resource Timing entry.
  function requestedAfterParsing(img) {
    const navigation = performance.getEntriesByType("navigation")[0];
    const src = withoutHash(img.currentSrc || img.src || "");
    const entry = performance.getEntriesByType("resource").find((e) => !isOwnRequest(e) && withoutHash(e.name) === src);
    if (!navigation || !entry) return null;
    return entry.startTime > navigation.domInteractive;
  }

  // The entries of a sizes attribute, { condition, size }, split at the commas outside parentheses.
  // The size is the last component of an entry: a function such as calc(), or a single token.
  function parseSizes(sizes) {
    const entries = [];
    let depth = 0;
    let current = "";
    for (const ch of sizes || "") {
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      if (ch === "," && depth === 0) {
        entries.push(current);
        current = "";
      } else current += ch;
    }
    entries.push(current);
    return entries
      .map((e) => e.trim())
      .filter(Boolean)
      .map((entry) => {
        if (entry.endsWith(")")) {
          let level = 0;
          let open = entry.length - 1;
          for (; open >= 0; open--) {
            if (entry[open] === ")") level++;
            else if (entry[open] === "(" && --level === 0) break;
          }
          let start = open;
          while (start > 0 && /[\w-]/.test(entry[start - 1])) start--;
          // A parenthesis with no function name before it is a media condition with no size
          return start < open ? { condition: entry.slice(0, start).trim(), size: entry.slice(start) } : { condition: entry, size: "" };
        }
        const at = entry.search(/\S+$/);
        return { condition: entry.slice(0, at).trim(), size: entry.slice(at) };
      });
  }

  // A size the browser accepts: auto, or a non-negative CSS length, which the browser itself parses.
  // A percentage is valid for width but not in sizes, and keywords such as fit-content are not lengths.
  const validSize = (size) =>
    size === "auto" || (/^([\d.]|(calc|min|max|clamp)\()/i.test(size) && !size.includes("%") && window.CSS.supports("width", size));

  // A media condition of one (min-width) or (max-width), the only kind whose order is judged
  function simpleCondition(condition) {
    const match = condition.match(/^\(\s*(min|max)-width\s*:\s*(\d*\.?\d+)(px|em|rem)\s*\)$/i);
    return match ? { kind: match[1].toLowerCase(), value: Number(match[2]), unit: match[3].toLowerCase() } : null;
  }

  // The first entry of a sizes that the browser never uses, with the earlier entry that always wins:
  // the browser takes the first entry whose condition matches, so an entry after one without a
  // condition, or a (min-width) after a smaller (min-width), never applies. auto gives way to the
  // next entry when the image is not lazy, so it hides nothing.
  function unreachableSize(entries) {
    const valid = entries.filter((e) => validSize(e.size));
    for (let i = 0; i < valid.length; i++) {
      const later = valid[i];
      const laterCondition = simpleCondition(later.condition);
      for (let j = 0; j < i; j++) {
        const earlier = valid[j];
        if (!earlier.condition && earlier.size !== "auto") return { entry: later, because: earlier };
        const earlierCondition = simpleCondition(earlier.condition);
        if (
          earlierCondition &&
          laterCondition &&
          earlierCondition.kind === laterCondition.kind &&
          earlierCondition.unit === laterCondition.unit &&
          (earlierCondition.kind === "min" ? earlierCondition.value <= laterCondition.value : earlierCondition.value >= laterCondition.value)
        )
          return { entry: later, because: earlier };
      }
    }
    return null;
  }

  // The kinds of descriptor of a srcset: "w" or "x" for each valid candidate (none counts as 1x), and
  // the candidates whose descriptor the browser rejects, such as 600px
  function srcsetDescriptors(srcset) {
    const kinds = new Set();
    const invalid = [];
    parseSrcset(srcset).forEach((candidate) => {
      const tokens = candidate.descriptor.split(/\s+/).filter(Boolean);
      const w = tokens.filter((t) => /^\d+w$/.test(t)).length;
      const x = tokens.filter((t) => /^(\d+\.?\d*|\.\d+)x$/.test(t)).length;
      const h = tokens.filter((t) => /^\d+h$/.test(t)).length;
      if (tokens.length !== w + x + h || w > 1 || x > 1 || (w && x) || (h && !w)) invalid.push(candidate);
      else kinds.add(w ? "w" : "x");
    });
    return { kinds, invalid };
  }

  const elementLabel = (el) =>
    el.localName === "source"
      ? `<source${el.getAttribute("type") ? ` type="${el.getAttribute("type")}"` : ""}${el.getAttribute("media") ? ` media="${el.getAttribute("media")}"` : ""}>`
      : "<img>";
  const quoteSize = (e) => `"${[e.condition, e.size].filter(Boolean).join(" ")}"`;

  // The srcset and sizes errors of an <img> or a <source>, which the browser drops without a word.
  // renderedWidth is the width of the image on the page, for a srcset of w descriptors without sizes.
  function srcsetSizesIssues(el, renderedWidth) {
    const issues = [];
    const label = elementLabel(el);
    const srcset = el.getAttribute("srcset");
    const sizes = el.getAttribute("sizes");
    const { kinds, invalid } = srcsetDescriptors(srcset);
    if (invalid.length > 0)
      issues.push({
        code: "srcset-invalid-descriptor",
        s: "error",
        msg: `${label} srcset: ${invalid.map((c) => `"${c.descriptor}"`).join(", ")} ${invalid.length === 1 ? "is not a w or x descriptor" : "are not w or x descriptors"}, so the browser drops ${invalid.length === 1 ? "that candidate" : "those candidates"}`,
      });
    if (kinds.size > 1)
      issues.push({ code: "srcset-mixed-descriptors", s: "error", msg: `${label} srcset mixes w and x descriptors (a candidate without one counts as 1x): use w descriptors with sizes, or x descriptors alone` });
    const onlyW = kinds.size === 1 && kinds.has("w");
    if (onlyW && sizes === null && renderedWidth > 0 && renderedWidth < window.innerWidth * 0.9)
      issues.push({
        code: "srcset-w-without-sizes",
        s: "warning",
        msg: `${label} has w descriptors and no sizes, so the browser picks a file for 100vw (${window.innerWidth}px) while the image renders at ${Math.round(renderedWidth)}px: add sizes`,
      });
    if (sizes !== null) {
      const entries = parseSizes(sizes);
      const bad = entries.filter((e) => !validSize(e.size));
      if (bad.length > 0)
        issues.push({
          code: "sizes-invalid-length",
          s: "error",
          msg: `${label} sizes: ${bad.map(quoteSize).join(", ")} ${bad.length === 1 ? "does not end in" : "do not end in"} a CSS length (px, vw, em, calc()), so the browser skips ${bad.length === 1 ? "that entry" : "those entries"}`,
        });
      // With invalid descriptors the cause is the descriptor, already reported, not the sizes
      if (!kinds.has("w") && invalid.length === 0)
        issues.push({ code: "sizes-without-w-descriptors", s: "info", msg: `${label} has sizes and no w descriptors in its srcset, so sizes has no effect` });
      const unreachable = unreachableSize(entries);
      if (unreachable)
        issues.push({
          code: "sizes-unreachable-condition",
          s: "warning",
          msg: `${label} sizes: ${quoteSize(unreachable.entry)} is never used, because the browser takes the first entry that matches and ${quoteSize(unreachable.because)} before it matches first`,
        });
    }
    return issues;
  }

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

  // Whether the space of an image is reserved before its file arrives, without width and height on the
  // <img>: the <source> that gave it its file has them, or its style has an aspect-ratio with a width
  // or a height. An aspect-ratio alone reserves nothing, since an image without a file is 0 wide.
  // Without computedStyleMap a width cannot be told from auto, and the image is taken as reserved.
  function spaceReserved(img) {
    const picked = srcsetElement(img);
    if (picked.localName === "source" && picked.hasAttribute("width") && picked.hasAttribute("height")) return true;
    if (!/\d/.test(getComputedStyle(img).aspectRatio)) return false;
    const computed = img.computedStyleMap?.();
    if (!computed) return true;
    return ["width", "height"].some((property) => String(computed.get(property)) !== "auto");
  }

  // "w" or "x" when the srcset that gave the image its file uses one kind of descriptor, null otherwise
  function srcsetDescriptorOf(img) {
    const el = srcsetElement(img);
    if (!el.getAttribute("srcset")) return null;
    const { kinds } = srcsetDescriptors(el.getAttribute("srcset"));
    return kinds.size === 1 ? [...kinds][0] : null;
  }

  const TYPE_FORMATS = { "image/avif": "avif", "image/webp": "webp", "image/jxl": "jxl", "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/svg+xml": "svg" };
  const FORMAT_NAMES = { avif: "AVIF", webp: "WebP", jxl: "JPEG XL", png: "PNG", jpg: "JPEG", gif: "GIF", svg: "SVG" };
  // How well a format compresses a photo, for the order of the <source>s. Only AVIF, WebP and JPEG
  // or PNG are ranked: JPEG XL against AVIF depends on the image.
  const FORMAT_RANK = { avif: 3, webp: 2, jpg: 1, png: 1 };
  const typeOf = (source) => (source.getAttribute("type") || "").trim().toLowerCase();
  const mediaOf = (source) => (source.getAttribute("media") || "").trim().replace(/\s+/g, " ").toLowerCase();

  // The format of a <source>, from its type, or from the URL of its first candidate without one
  function sourceFormat(source) {
    if (typeOf(source)) return TYPE_FORMATS[typeOf(source)] ?? null;
    const first = parseSrcset(source.getAttribute("srcset"))[0];
    return first ? detectFormat(first.url) : null;
  }

  // The <source>s of a <picture>: the browser takes the first one whose media matches and whose type
  // it supports, and trusts the type without looking at the file. format is that of the file the image
  // shows, read from the response when formatRead.
  function pictureIssues(img, format, formatRead) {
    const issues = [];
    const sources = Array.from(img.parentElement.querySelectorAll("source"));

    // A type the file does not have: the browser picks the source for a format it does not get. Not
    // judged when the format could not be read, or when a CDN picks it by the Accept header.
    const picked = srcsetElement(img);
    const declared = picked.localName === "source" ? TYPE_FORMATS[typeOf(picked)] : null;
    if (declared && formatRead && declared !== format && !detectFormat(img.currentSrc).startsWith("auto")) {
      issues.push({
        code: "picture-type-mismatch",
        s: "error",
        msg: `${elementLabel(picked)} declares ${typeOf(picked)} and its file is ${format}: the browser picks the source by its type, so this <picture> does not serve the format it declares`,
      });
    }

    // A <source> without type and media matches in every browser, so the ones after it never apply
    const blind = sources.findIndex((source, i) => i < sources.length - 1 && !typeOf(source) && !mediaOf(source));
    if (blind !== -1) {
      const after = sources.length - blind - 1;
      issues.push({
        code: "picture-source-without-type",
        s: "warning",
        msg: `${elementLabel(sources[blind])} has no type and no media, so the browser always picks it first and never uses the ${after} <source>${after === 1 ? "" : "s"} after it`,
      });
    }

    // Two <source>s with the same type and media: the second never applies
    const seen = new Set();
    const duplicate = sources.find((source) => {
      if (!typeOf(source)) return false;
      const key = `${typeOf(source)}|${mediaOf(source)}`;
      if (seen.has(key)) return true;
      seen.add(key);
      return false;
    });
    if (duplicate) {
      issues.push({
        code: "picture-duplicate-source",
        s: "info",
        msg: `${elementLabel(duplicate)} repeats the type${mediaOf(duplicate) ? " and media" : ""} of an earlier <source>, so the browser never uses it`,
      });
    }

    // A format that compresses less before one that compresses more, for the same media: a browser
    // that supports both takes the first
    const ranked = sources.filter((source) => FORMAT_RANK[TYPE_FORMATS[typeOf(source)]]);
    let order = null;
    ranked.forEach((later, j) => {
      const earlier = ranked.slice(0, j).find((e) => mediaOf(e) === mediaOf(later) && FORMAT_RANK[TYPE_FORMATS[typeOf(e)]] < FORMAT_RANK[TYPE_FORMATS[typeOf(later)]]);
      if (earlier && !order) order = { earlier, later };
    });
    if (order) {
      const first = FORMAT_NAMES[TYPE_FORMATS[typeOf(order.earlier)]];
      const second = FORMAT_NAMES[TYPE_FORMATS[typeOf(order.later)]];
      issues.push({
        code: "picture-format-order",
        s: "info",
        msg: `${elementLabel(order.earlier)} (${first}) comes before ${elementLabel(order.later)} (${second}): a browser that supports both takes ${first}, so ${second} is only used where ${first} is not supported`,
      });
    }
    return issues;
  }

  // Whether a <picture> offers a modern format in one of its <source>s
  const pictureHasModernSource = (img) => Array.from(img.parentElement.querySelectorAll("source")).some((source) => isModernFormat(sourceFormat(source)));

  const images = Array.from(document.querySelectorAll("img"));

  if (images.length === 0) {
    console.log("No <img> elements found on this page.");
    return { script: "Image-Element-Audit", status: "ok", count: 0, corsLimitedAnalysis: false, items: [], issues: [] };
  }

  // An <img> with no src or srcset, and no <source> of its <picture> with one, loads nothing yet: a
  // carousel or a lazy loader fills it in later with JavaScript. The checks of one image (its format,
  // its loading, its dimensions) say nothing about it, so it is counted, and the practice named once.
  const hasSource = (img) =>
    Boolean(img.currentSrc) ||
    Boolean(img.getAttribute("src")?.trim()) ||
    Boolean(img.getAttribute("srcset")?.trim()) ||
    (img.parentElement?.tagName === "PICTURE" &&
      Array.from(img.parentElement.querySelectorAll("source")).some((source) => source.getAttribute("srcset")?.trim()));
  const withoutSrc = images.filter((img) => !hasSource(img));
  const withSrc = images.filter(hasSource);

  const { candidate: lcpCandidate, nonImageTag } = await findLcpCandidate(images);
  const imagePreloads = Array.from(document.querySelectorAll('link[rel="preload"][as="image"]'));

  // The format of each image, from the content type the browser has in Resource Timing. Without it,
  // a fetch reads the Content-Type header from the HTTP cache (force-cache), and the URL is the last
  // resort when the server does not expose CORS headers.
  const fetchedFormats = await Promise.all(withSrc.map((img) => fetchFormat(img.currentSrc || img.src)));
  const formats = fetchedFormats.map((f) => f.format);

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
      if (fetchpriority !== "high")
        issues.push({ code: "lcp-no-fetchpriority", s: "error", msg: 'Add fetchpriority="high" to the LCP image' });
      if (loading === "lazy")
        issues.push({ code: "lcp-lazy", s: "error", msg: 'Remove loading="lazy" from the LCP image' });
      const preload = findPreloadForLcp(img, imagePreloads);
      lcpPreload = preload.match;
      lcpPreloadMismatch = preload.mismatchUrl;
      if (lcpPreloadMismatch) {
        issues.push({
          code: "lcp-preload-mismatch",
          s: "warning",
          msg: `The preload downloads ${lcpPreloadMismatch}, which no element shows, and the LCP image loads another file: two downloads. Preload the file the image shows (the source a <picture> picks), or remove the preload`,
        });
      } else if (!lcpPreload) {
        // A preload helps an image the browser finds late; one in the HTML is found while it is parsed
        issues.push(
          requestedAfterParsing(img)
            ? { code: "lcp-not-preloaded", s: "warning", msg: 'LCP image has no <link rel="preload" as="image">, and the browser requested it after parsing the HTML, as an image JavaScript inserts' }
            : { code: "lcp-not-preloaded", s: "info", msg: 'LCP image has no <link rel="preload" as="image">; it is requested while the HTML is parsed, so fetchpriority="high" matters more than a preload' }
        );
      } else {
        if (lcpPreload.getAttribute("fetchpriority") !== "high")
          issues.push({ code: "lcp-preload-no-fetchpriority", s: "info", msg: 'LCP image preload is missing fetchpriority="high"' });
        if (lcpPreload.hasAttribute("imagesrcset") && !sameSizes(lcpPreload.getAttribute("imagesizes"), sizesOfImage(img)))
          issues.push({
            code: "lcp-preload-sizes-mismatch",
            s: "info",
            msg: `The imagesizes of the preload ("${lcpPreload.getAttribute("imagesizes") || ""}") differs from the sizes of the image ("${sizesOfImage(img) || ""}"): on some viewports they pick different files, and the image downloads twice`,
          });
      }
    } else if (inViewport) {
      if (loading === "lazy")
        issues.push({ code: "lazy-in-viewport", s: "warning", msg: 'Remove loading="lazy" (image is above the fold)' });
    } else {
      if (loading !== "lazy")
        issues.push({ code: "eager-off-viewport", s: "warning", msg: 'Add loading="lazy" (image is off-viewport)' });
      if (fetchpriority === "high")
        issues.push({ code: "high-priority-off-viewport", s: "error", msg: 'Remove fetchpriority="high" (image is off-viewport)' });
    }

    if (loading === "lazy" && fetchpriority === "high")
      issues.push({ code: "lazy-and-high-priority", s: "error", msg: 'Conflict: loading="lazy" + fetchpriority="high"' });

    if (!reserved)
      issues.push({ code: "missing-dimensions", s: "warning", msg: "Missing width/height attributes (CLS risk)" });

    if (img.hasAttribute("srcset") || img.hasAttribute("sizes")) issues.push(...srcsetSizesIssues(img, rect.width));
    if (inPicture) {
      img.parentElement
        .querySelectorAll("source")
        .forEach((source) => {
          if (source.hasAttribute("srcset") || source.hasAttribute("sizes")) issues.push(...srcsetSizesIssues(source, rect.width));
        });
      issues.push(...pictureIssues(img, format, fetchedFormats[i].read));
    }

    // A <picture> with a modern format in a <source> already offers it to the browsers that support it
    if (!isModernFormat(format) && !(inPicture && pictureHasModernSource(img)) && format !== "svg")
      issues.push({ code: "no-modern-format", s: "info", msg: "No modern format detected (WebP / AVIF / JXL)" });

    return {
      img,
      selector: uniqueSelector(img),
      inViewport,
      isLcp,
      src,
      format,
      loading: loading ?? "(not set)",
      decoding: decoding ?? "(not set)",
      fetchpriority: fetchpriority ?? "(not set)",
      hasDimensions,
      reserved,
      hasSrcset: img.hasAttribute("srcset"),
      hasSizes: img.hasAttribute("sizes"),
      srcsetDescriptor: srcsetDescriptorOf(img),
      inPicture,
      dimensions: `${Math.round(rect.width)}×${Math.round(rect.height)}`,
      lcpPreload,
      lcpPreloadMismatch,
      issues,
    };
  });

  const WITHOUT_SRC_MESSAGE = `${withoutSrc.length} <img> without src or srcset load nothing until JavaScript fills them in, as in a carousel: put the real URL in src with loading="lazy" and width/height, so the browser loads them without waiting for the script and reserves their space`;

  const withIssues = audited.filter((r) => r.issues.length > 0);
  const totalErrors = audited.flatMap((r) => r.issues.filter((i) => i.s === "error")).length;
  const totalWarnings = audited.flatMap((r) => r.issues.filter((i) => i.s === "warning")).length;
  const totalInfos = audited.flatMap((r) => r.issues.filter((i) => i.s === "info")).length;

  console.group("%c🖼️ Image Element Audit", "font-weight: bold; font-size: 14px;");

  // Summary
  console.log("");
  console.log("%cSummary", "font-weight: bold;");
  console.log(`   Total images  : ${images.length}`);
  if (withoutSrc.length > 0) console.log(`   Without src   : ${withoutSrc.length} (filled in later by JavaScript, not audited one by one)`);
  console.log(`   In viewport   : ${audited.filter((r) => r.inViewport).length}`);
  console.log(`   Off viewport  : ${audited.filter((r) => !r.inViewport).length}`);
  console.log(
    `   Issues        : ${totalErrors} errors · ${totalWarnings} warnings · ${totalInfos} info`,
  );

  // LCP candidate
  if (nonImageTag) {
    console.log("");
    console.log(`%cℹ️ The LCP element is not an <img> (${nonImageTag === "unknown" ? "not in the page's images" : nonImageTag}), so no image is audited as the LCP.`, "color: #3b82f6;");
  }
  if (lcpCandidate) {
    const lcp = audited.find((r) => r.isLcp);
    const fpOk = lcp.fetchpriority === "high";
    const preloadStatus = lcp.lcpPreload
      ? lcp.lcpPreload.getAttribute("fetchpriority") === "high"
        ? "✅ found (fetchpriority=high)"
        : "⚠️ found (no fetchpriority=high)"
      : lcp.lcpPreloadMismatch
        ? `⚠️ another file is preloaded (${lcp.lcpPreloadMismatch})`
        : "⚠️ not found";
    console.log("");
    console.log("%cLCP Candidate", "font-weight: bold;");
    console.log(`   fetchpriority : ${fpOk ? "✅" : "⚠️"} ${lcp.fetchpriority}`);
    console.log(`   decoding      : ${lcp.decoding}`);
    console.log(`   loading       : ${lcp.loading}`);
    console.log(`   format        : ${lcp.format}`);
    console.log(`   preload       : ${preloadStatus}`);
    console.log(`   dimensions    : ${lcp.dimensions}`);
    console.log("   Element:", lcpCandidate);
    if (lcp.lcpPreload) console.log("   Preload:", lcp.lcpPreload);
  }

  // Full table
  console.log("");
  console.group(`%c📋 Images with a source (${audited.length})`, "font-weight: bold;");
  console.table(
    audited.map((r) => ({
      src: shortSrc(r.src),
      format: r.format,
      viewport: r.inViewport ? "✓" : "",
      LCP: r.isLcp ? "⭐" : "",
      loading: r.loading,
      decoding: r.decoding,
      fetchpriority: r.fetchpriority,
      srcset: r.hasSrcset ? "✓" : "",
      sizes: r.hasSizes ? "✓" : "",
      "in <picture>": r.inPicture ? "✓" : "",
      "w/h": r.reserved ? "✓" : "⚠️",
      issues:
        r.issues.length === 0
          ? "✅"
          : r.issues
              .map((i) => (i.s === "error" ? "🔴" : i.s === "warning" ? "⚠️" : "ℹ️"))
              .join(" "),
    })),
  );
  console.groupEnd();

  // Issues detail
  if (withIssues.length > 0) {
    console.log("");
    console.group(
      `%c⚠️ Issues Detail (${totalErrors} errors · ${totalWarnings} warnings · ${totalInfos} info)`,
      "color: #ef4444; font-weight: bold;",
    );

    withIssues.forEach((r) => {
      const hasError = r.issues.some((i) => i.s === "error");
      const icon = hasError ? "🔴" : "⚠️";
      console.log("");
      console.log(`%c${icon} ${shortSrc(r.src) || "(no src)"}`, "font-weight: bold;");
      r.issues.forEach((issue) => {
        const prefix = issue.s === "error" ? "   🔴" : issue.s === "warning" ? "   ⚠️" : "   ℹ️";
        console.log(`${prefix} ${issue.msg}`);
      });
      console.log("   Element:", r.img);
    });

    console.groupEnd();
  } else {
    console.log("");
    console.log("%c✅ No issues found.", "color: #22c55e; font-weight: bold;");
  }

  if (withoutSrc.length > 0) {
    console.log("");
    console.log(`%cℹ️ ${WITHOUT_SRC_MESSAGE}`, "color: #3b82f6;");
    console.log("   First of them:", withoutSrc[0]);
  }

  // Quick reference
  console.log("");
  console.group("%c📝 Quick Reference", "color: #3b82f6; font-weight: bold;");
  console.log("");
  console.log("%c  ⭐ LCP image + preload:", "color: #22c55e;");
  console.log(
    '%c  <link rel="preload" as="image" href="hero.avif" fetchpriority="high">\n  <img src="hero.avif" fetchpriority="high" width="1200" height="630" alt="...">',
    "font-family: monospace;",
  );
  console.log("");
  console.log("%c  ✅ Below-fold image:", "color: #22c55e;");
  console.log(
    '%c  <img src="content.avif" loading="lazy" decoding="async" width="800" height="600" alt="...">',
    "font-family: monospace;",
  );
  console.log("");
  console.log("%c  ✅ Picture with modern format fallback chain:", "color: #22c55e;");
  console.log(
    '%c  <picture>\n    <source type="image/jxl" srcset="img.jxl">\n    <source type="image/avif" srcset="img.avif">\n    <source type="image/webp" srcset="img.webp">\n    <img src="img.jpg" loading="lazy" width="800" height="600" alt="...">\n  </picture>',
    "font-family: monospace;",
  );
  console.groupEnd();

  console.groupEnd();

  const lcpData = lcpCandidate ? audited.find((r) => r.isLcp) : null;
  // The list keeps the 50 images to look at first: the LCP image, then the most errors, warnings and notes, then those in the viewport; count and details cover all of them
  const MAX_ITEMS = 50;
  const countBy = (r, severity) => r.issues.filter((i) => i.s === severity).length;
  const rankedImages = [...audited].sort(
    (a, b) =>
      Number(b.isLcp) - Number(a.isLcp) ||
      countBy(b, "error") - countBy(a, "error") ||
      countBy(b, "warning") - countBy(a, "warning") ||
      b.issues.length - a.issues.length ||
      Number(b.inViewport) - Number(a.inViewport)
  );
  return {
    script: "Image-Element-Audit",
    status: "ok",
    count: images.length,
    corsLimitedAnalysis: formatGuessedCount > 0,
    details: {
      totalImages: images.length,
      withoutSrc: withoutSrc.length,
      formatGuessedCount,
      inViewport: audited.filter((r) => r.inViewport).length,
      offViewport: audited.filter((r) => !r.inViewport).length,
      totalErrors,
      totalWarnings,
      totalInfos,
      lcpCandidate: lcpData
        ? {
            selector: lcpData.selector,
            format: lcpData.format,
            fetchpriority: lcpData.fetchpriority,
            loading: lcpData.loading,
            preloaded: !!lcpData.lcpPreload,
            // The file a preload downloaded that no element shows, when the LCP image has no preload of its own
            preloadMismatch: lcpData.lcpPreloadMismatch,
          }
        : null,
    },
    items: rankedImages.slice(0, MAX_ITEMS).map((r) => ({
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
      issues: r.issues.map((i) => ({ code: i.code, severity: i.s, message: i.msg })),
    })),
    issues: [
      ...(nonImageTag
        ? [{ code: "lcp-not-img", severity: "info", message: `The LCP element is not an <img> (${nonImageTag === "unknown" ? "not in the page's images" : nonImageTag}), so no image is audited as the LCP` }]
        : []),
      ...audited.flatMap((r) =>
        r.issues.map((i) => ({
          code: i.code,
          severity: i.s,
          message: `${shortSrc(r.src) || "(no src)"}: ${i.msg}`,
          // The URL names the image; a data: URL is cut, as it can weigh more than the result
          ...(r.src ? { target: r.src.startsWith("data:") ? r.src.slice(0, 60) : r.src } : {}),
        }))
      ),
      ...(withoutSrc.length > 0 ? [{ code: "images-without-src", severity: "info", message: WITHOUT_SRC_MESSAGE }] : []),
    ],
  };
})();
