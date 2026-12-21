// Resource Hints Analysis
// https://webperf-snippets.net

(async () => {
  // @shared isOwnRequest
  // True for the Resource Timing entry of a request a snippet made with ownRequestUrl: the page
  // did not make it, so no snippet counts it.
  function isOwnRequest(entry) {
    return entry.name.endsWith("#webperf-snippets");
  }
  // @end-shared isOwnRequest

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

  // @shared parseLinkHeader
  // The hints of a Link header: `<url>; rel=preconnect; crossorigin, </font.woff2>; rel="preload"; as=font`.
  // A comma or a semicolon inside <...> or quotes does not split, a rel with several tokens gives one
  // hint per token, and URLs resolve against the page. crossorigin is read as the crossOrigin property
  // of a <link> reads it: "" when missing, "use-credentials", or "anonymous" for any other value.
  function parseLinkHeader(value) {
    const parts = [];
    let current = "";
    let inUrl = false;
    let inQuote = false;
    for (const ch of value || "") {
      if (ch === "<" && !inQuote) inUrl = true;
      else if (ch === ">" && !inQuote) inUrl = false;
      else if (ch === '"' && !inUrl) inQuote = !inQuote;
      if (ch === "," && !inUrl && !inQuote) {
        parts.push(current);
        current = "";
      } else current += ch;
    }
    parts.push(current);

    const hints = [];
    for (const part of parts) {
      const match = part.match(/^\s*<([^>]*)>([\s\S]*)$/);
      if (!match) continue;
      const params = {};
      for (const param of match[2].split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
        const [rawKey, ...rest] = param.split("=");
        const key = rawKey.trim().toLowerCase();
        if (key && !(key in params)) params[key] = rest.join("=").trim().replace(/^"([\s\S]*)"$/, "$1");
      }
      let href;
      try {
        href = new URL(match[1].trim(), location.href).href;
      } catch {
        continue;
      }
      const crossorigin = !("crossorigin" in params)
        ? ""
        : params.crossorigin.toLowerCase() === "use-credentials" ? "use-credentials" : "anonymous";
      for (const rel of (params.rel || "").toLowerCase().split(/\s+/).filter(Boolean)) {
        hints.push({ rel, href, as: params.as || "", crossorigin, fetchpriority: params.fetchpriority || "", type: params.type || "", media: params.media || "" });
      }
    }
    return hints;
  }
  // @end-shared parseLinkHeader

  // @shared readHeaderHints
  // The hints of the Link header of the document. The page cannot read the headers of its own
  // navigation, so it asks for them again with a HEAD request; null when that request fails.
  async function readHeaderHints() {
    try {
      const response = await fetch(ownRequestUrl(location.href), { method: "HEAD", credentials: "include" });
      if (!response.ok) return null;
      return parseLinkHeader(response.headers.get("link"));
    } catch {
      return null;
    }
  }
  // @end-shared readHeaderHints

  // @shared formatBytes
  function formatBytes(bytes) {
    if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return "-";
    if (bytes === 0) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    const i = Math.max(0, Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1));
    return (bytes / Math.pow(1024, i)).toFixed(1) + " " + units[i];
  }
  // @end-shared formatBytes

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

  // How many preconnects a page should have: each one is a connection that competes for the network
  // at the start of the load, so a handful for the earliest third-party origins is the usual advice
  const PRECONNECT_BUDGET = 4;

  // Resource hint definitions
  const hintTypes = [
    {
      rel: "preload",
      icon: "⚡",
      description: "Critical resource for current page",
      requiresAs: true,
    },
    {
      rel: "modulepreload",
      icon: "📦",
      description: "ES module for current page",
      requiresAs: false,
    },
    {
      rel: "preconnect",
      icon: "🔌",
      description: "Early connection to origin",
      requiresAs: false,
    },
    {
      rel: "dns-prefetch",
      icon: "🔍",
      description: "DNS lookup for origin",
      requiresAs: false,
    },
    {
      rel: "prefetch",
      icon: "📥",
      description: "Resource for future navigation",
      requiresAs: false,
    },
    {
      rel: "prerender",
      icon: "🖼️",
      description: "Pre-render page",
      requiresAs: false,
    },
  ];

  // The hints of the Link header come first, as the browser gets them before the HTML
  const headerHints = await readHeaderHints();
  const declaredHints = (headerHints || [])
    .filter((h) => hintTypes.some((t) => t.rel === h.rel))
    .map((h) => ({ ...h, element: null, source: "header" }));
  hintTypes.forEach((type) => {
    document.querySelectorAll(`link[rel="${type.rel}"]`).forEach((link) => {
      declaredHints.push({
        rel: type.rel,
        href: link.href || link.getAttribute("href") || "",
        as: link.getAttribute("as") || "",
        crossorigin: link.crossOrigin || link.getAttribute("crossorigin") || "",
        fetchpriority: link.fetchPriority || link.getAttribute("fetchpriority") || "",
        type: link.type || "",
        media: link.media || "",
        imagesrcset: link.getAttribute("imagesrcset") || "",
        element: link,
        source: "dom",
      });
    });
  });

  // Two hints are the same when the browser would do the same work for both: the same connection
  // for a preconnect (origin and crossorigin), the same lookup for a dns-prefetch, the same fetch otherwise
  const hintKey = (h) => {
    let origin = h.href;
    try {
      origin = new URL(h.href).origin;
    } catch {}
    if (h.rel === "dns-prefetch") return `${h.rel} ${origin}`;
    if (h.rel === "preconnect") return `${h.rel} ${origin} ${h.crossorigin}`;
    return `${h.rel} ${h.href} ${h.as} ${h.crossorigin}`;
  };
  const sourceLabel = { dom: "the HTML", header: "the Link header" };

  const allHints = [];
  const issues = [];
  const firstByKey = new Map();
  // Hints with a URL that is not http or https, such as those a browser extension injects
  // (chrome-extension://), are not the page's
  let ignoredHints = 0;

  if (headerHints === null) {
    issues.push({
      hint: { rel: "Link header", href: "" },
      code: "header-hints-unavailable",
      issue: "Could not read the Link header of the document (the HEAD request failed)",
      severity: "info",
      fix: "Hints sent only in the Link header or as 103 Early Hints are not in this report",
    });
  }

  declaredHints.forEach((declared) => {
    const type = hintTypes.find((t) => t.rel === declared.rel);
    const href = declared.href;
    let protocol = "";
    try {
      protocol = new URL(href, location.href).protocol;
    } catch {}
    if (protocol !== "http:" && protocol !== "https:") {
      ignoredHints++;
      return;
    }
    let hostname = "";
    try {
      hostname = new URL(href, location.origin).hostname;
    } catch {}

    const hint = {
      ...declared,
      icon: type.icon,
      shortHref: href.length > 50 ? "..." + href.slice(-47) : href,
      hostname,
    };

    allHints.push(hint);

    const first = firstByKey.get(hintKey(hint));
    if (first) {
      issues.push({
        hint,
        code: "duplicate-hint",
        issue: first.source === hint.source
          ? `Declared twice in ${sourceLabel[hint.source]}`
          : "Declared both in the Link header and in the HTML",
        severity: "info",
        fix: "Keep one of them",
      });
    } else {
      firstByKey.set(hintKey(hint), hint);
    }

    // Check for issues
    if (type.requiresAs && !hint.as) {
      issues.push({
        hint,
        code: "preload-missing-as",
        issue: "Missing 'as' attribute (required for preload)",
        severity: "error",
        fix: `Add as="script|style|font|image|fetch"`,
      });
    }

    if (hint.as === "font" && !hint.crossorigin) {
      issues.push({
        hint,
        code: "font-preload-no-crossorigin",
        issue: "Font preload without crossorigin (causes double fetch)",
        severity: "error",
        fix: 'Add crossorigin="anonymous"',
      });
    }
  });

  // Check for unused preloads
  const preloads = allHints.filter((h) => h.rel === "preload");
  const loadedResources = performance.getEntriesByType("resource").filter((e) => !isOwnRequest(e));

  const imagePreloadUsed = imagePreloadUse();

  preloads.forEach((preload) => {
    // A preload for another viewport is conditional: the browser does not download it here
    if (mediaExcludesViewport(preload.media)) return;
    if (preload.as === "image") {
      // The preload downloads the image whether the page shows it or not: it is used when an element
      // shows its file. null, when the page is too large to check every style, is not reported.
      if (imagePreloadUsed(preload.href, preload.imagesrcset) === false) {
        issues.push({
          hint: preload,
          code: "unused-preload",
          issue: "Preloaded image that no element of the page shows, so it is downloaded and not used",
          severity: "warning",
          fix: "Preload the file the page shows (its currentSrc, or the source a <picture> picks), or remove the preload",
        });
      }
    } else if (!loadedResources.some((r) => r.name === preload.href)) {
      issues.push({
        hint: preload,
        code: "unused-preload",
        issue: "Preloaded resource not used within page load",
        severity: "warning",
        fix: "Remove unused preload or verify it's needed",
      });
    }
  });

  // An image preload of a format some browsers do not support, without type: a browser without
  // support downloads a file it cannot use, where with type it skips the preload. The format comes
  // from the response when the browser gives it, or from the URL.
  const FORMAT_TYPES = { avif: "image/avif", jxl: "image/jxl" };
  const FORMAT_NAMES = { avif: "an AVIF", jxl: "a JPEG XL" };
  preloads
    .filter((p) => p.as === "image" && !p.type && !mediaExcludesViewport(p.media))
    .forEach((preload) => {
      const absolute = (url) => {
        try {
          return new URL(url, document.baseURI).href;
        } catch {
          return "";
        }
      };
      const urls = [preload.href, ...parseSrcset(preload.imagesrcset).map((c) => absolute(c.url))].filter(Boolean);
      const formatOf = (url) => {
        const contentType = loadedResources.find((r) => r.name === url)?.contentType || "";
        const fromResponse = Object.keys(FORMAT_TYPES).find((f) => contentType === FORMAT_TYPES[f]);
        return fromResponse || detectFormat(url);
      };
      const format = urls.map(formatOf).find((f) => f in FORMAT_TYPES);
      if (!format) return;
      issues.push({
        hint: preload,
        code: "preload-image-no-type",
        issue: `Preload of ${FORMAT_NAMES[format]} image without type, which a browser without support for the format downloads and cannot use`,
        severity: "info",
        fix: `Add type="${FORMAT_TYPES[format]}", so that a browser without support skips the preload`,
      });
    });

  // Preconnects and dns-prefetches, for the origins that need no other hint
  const preconnects = allHints.filter(
    (h) => h.rel === "preconnect" || h.rel === "dns-prefetch"
  );

  const originOf = (url) => {
    try {
      return new URL(url, location.href).origin;
    } catch {
      return "";
    }
  };

  // The credentials mode of a request decides which connection it can use: a preconnect without
  // crossorigin opens one for requests that send credentials ("include"), such as images, stylesheets
  // and classic scripts; one with crossorigin opens one for requests that do not ("anonymous"), such
  // as fonts, module scripts and scripts with crossorigin. Resource Timing does not report the mode,
  // so it is read from the element that made the request. It is "unknown" when nothing says it: a
  // fetch() or an XMLHttpRequest can go either way, and a script no longer in the DOM can be either.
  const modeOfCrossorigin = (crossorigin) => (crossorigin && crossorigin !== "use-credentials" ? "anonymous" : "include");
  const elementsByUrl = (selector, urlOf) => {
    const map = new Map();
    document.querySelectorAll(selector).forEach((el) => {
      const url = urlOf(el);
      if (url && !map.has(withoutHash(url))) map.set(withoutHash(url), el);
    });
    return map;
  };
  const scriptsByUrl = elementsByUrl("script[src]", (el) => el.src);
  const linksByUrl = elementsByUrl("link[href]", (el) => el.href);
  const imagesByUrl = elementsByUrl("img", (el) => el.currentSrc || el.src);
  const headerHintsByUrl = new Map(allHints.filter((h) => h.source === "header").map((h) => [withoutHash(h.href), h]));
  const FONT_FILE = /\.(woff2?|ttf|otf|eot)(\?|#|$)/i;

  function credentialsMode(entry) {
    const url = withoutHash(entry.name);
    switch (entry.initiatorType) {
      case "script": {
        const script = scriptsByUrl.get(url);
        if (!script) return "unknown";
        // A module script is fetched with CORS and sends no credentials to another origin
        if (script.type === "module") return script.crossOrigin === "use-credentials" ? "include" : "anonymous";
        return modeOfCrossorigin(script.crossOrigin);
      }
      case "link":
      case "early-hints": {
        const link = linksByUrl.get(url) || headerHintsByUrl.get(url);
        if (!link) return "unknown";
        const crossorigin = link.crossOrigin ?? link.crossorigin;
        if (link.rel === "modulepreload") return crossorigin === "use-credentials" ? "include" : "anonymous";
        return modeOfCrossorigin(crossorigin);
      }
      case "img": {
        // An image sends credentials unless it has crossorigin; one that is not in the DOM, such as a
        // tracking pixel made with new Image(), almost never has it
        const img = imagesByUrl.get(url);
        return modeOfCrossorigin(img ? img.crossOrigin : "");
      }
      case "css":
        // A font of a stylesheet is always fetched with CORS; its images and imports send credentials
        return FONT_FILE.test(url) ? "anonymous" : "include";
      default:
        return "unknown";
    }
  }

  // Whether a request opened a connection of its own ("new"), found one open ("reused"), came from the
  // HTTP cache ("cache") or does not say ("unknown"): a cross-origin response without
  // Timing-Allow-Origin reports its connection phases as 0
  const connectionOf = (r) => {
    if (r.requestStart === 0) return "unknown";
    if (r.transferSize === 0 && r.decodedBodySize > 0) return "cache";
    return r.connectEnd > r.connectStart ? "new" : "reused";
  };

  // The requests to each origin, in the order they started, with their credentials mode
  const requestsByOrigin = new Map();
  const requestsByCredentials = { include: 0, anonymous: 0, unknown: 0 };
  loadedResources.forEach((r) => {
    const origin = originOf(r.name);
    if (!origin) return;
    const mode = credentialsMode(r);
    if (origin !== location.origin) requestsByCredentials[mode]++;
    if (!requestsByOrigin.has(origin)) requestsByOrigin.set(origin, []);
    requestsByOrigin.get(origin).push({ url: r.name, startTime: r.startTime, mode, connection: connectionOf(r) });
  });
  requestsByOrigin.forEach((requests) => requests.sort((a, b) => a.startTime - b.startTime));

  // Each preconnect is used by the first request of its mode to its origin. Without one, it is
  // "unknown" when a request of unknown mode went to the origin, and "unused" otherwise.
  const modeOfHint = (h) => modeOfCrossorigin(h.crossorigin);
  const preconnectsByOrigin = new Map();
  allHints.filter((h) => h.rel === "preconnect").forEach((h) => {
    const origin = originOf(h.href);
    const requests = requestsByOrigin.get(origin) || [];
    const first = requests.find((r) => r.mode === modeOfHint(h));
    h.use = first ? "used" : requests.some((r) => r.mode === "unknown") ? "unknown" : "unused";
    h.firstUse = first || null;
    if (!preconnectsByOrigin.has(origin)) preconnectsByOrigin.set(origin, []);
    preconnectsByOrigin.get(origin).push(h);
  });

  const MODE_WORDS = {
    anonymous: "without credentials (fonts, module scripts, scripts with crossorigin)",
    include: "with credentials (images, stylesheets, scripts without crossorigin)",
  };
  preconnectsByOrigin.forEach((hints, origin) => {
    const requests = requestsByOrigin.get(origin) || [];
    const explained = new Set();
    // Requests of one mode with no preconnect of that mode: one issue for the origin
    [
      { mode: "anonymous", code: "preconnect-no-crossorigin", add: `<link rel="preconnect" href="${origin}" crossorigin>`, change: "Add crossorigin to this preconnect" },
      { mode: "include", code: "preconnect-crossorigin-only", add: `<link rel="preconnect" href="${origin}">`, change: "Remove crossorigin from this preconnect" },
    ].forEach(({ mode, code, add, change }) => {
      if (!requests.some((r) => r.mode === mode) || hints.some((h) => modeOfHint(h) === mode)) return;
      const hint = hints.find((h) => h.use === "unused") || hints[0];
      hints.filter((h) => h.use === "unused").forEach((h) => explained.add(h));
      issues.push({
        hint,
        code,
        issue: `Requests ${MODE_WORDS[mode]} to ${origin} cannot use a preconnect ${mode === "anonymous" ? "without" : "with"} crossorigin`,
        severity: "warning",
        fix: hint.use === "unused" ? change : `Add a second preconnect: ${add}`,
      });
    });
    // The first request of its mode opened a connection of its own: the preconnected one was closed
    // before it (by the server, or by the browser after its idle time) or was not ready
    hints.forEach((h) => {
      if (h.firstUse?.connection !== "new" || firstByKey.get(hintKey(h)) !== h) return;
      issues.push({
        hint: h,
        code: "preconnect-not-reused",
        issue: `The first request ${MODE_WORDS[modeOfHint(h)].split(" (")[0]} to ${origin} started at ${Math.round(h.firstUse.startTime)} ms and opened a new connection, so the preconnected one was not used`,
        severity: "warning",
        fix: "A server or CDN can close a connection that carries no request, and Chrome closes an unused one after about 60 s: preconnect only to origins the page requests early, or remove the hint",
      });
    });
    hints.forEach((h) => {
      if (h.use !== "unused" || explained.has(h) || firstByKey.get(hintKey(h)) !== h) return;
      issues.push({
        hint: h,
        code: "unused-preconnect",
        issue: requests.length === 0
          ? `No resources loaded from ${origin}`
          : `No request ${modeOfHint(h) === "anonymous" ? "without" : "with"} credentials to ${origin}; its requests use another connection`,
        severity: "warning",
        fix: "Remove unused preconnect or verify it's needed for future resources",
      });
    });
  });

  // A dns-prefetch only resolves the host name, which any request to it uses
  allHints.filter((h) => h.rel === "dns-prefetch").forEach((pc) => {
    const hasResources = loadedResources.some((r) => {
      try {
        return new URL(r.name).hostname === pc.hostname;
      } catch {
        return false;
      }
    });
    if (!hasResources && pc.hostname && firstByKey.get(hintKey(pc)) === pc) {
      issues.push({
        hint: pc,
        code: "unused-preconnect",
        issue: `No resources loaded from ${pc.hostname}`,
        severity: "warning",
        fix: "Remove unused preconnect or verify it's needed for future resources",
      });
    }
  });

  // Check for too many preloads
  if (preloads.length > 6) {
    issues.push({
      hint: { rel: "preload", href: `${preloads.length} preloads` },
      code: "too-many-preloads",
      issue: `Too many preloads (${preloads.length}) - they compete for bandwidth`,
      severity: "warning",
      fix: "Limit to 5-6 most critical resources",
    });
  }

  // Get third-party origins that could benefit from preconnect
  const thirdPartyOrigins = new Map();
  // Third-party resources without Timing-Allow-Origin report every size as 0
  let sizeUnknownCount = 0;
  loadedResources.forEach((r) => {
    try {
      const url = new URL(r.name);
      if (url.hostname !== location.hostname) {
        if (!thirdPartyOrigins.has(url.origin)) {
          thirdPartyOrigins.set(url.origin, { count: 0, size: null, types: new Set(), firstStart: Infinity, modes: new Set() });
        }
        const data = thirdPartyOrigins.get(url.origin);
        data.count++;
        data.firstStart = Math.min(data.firstStart, r.startTime);
        const mode = credentialsMode(r);
        if (mode !== "unknown") data.modes.add(mode);
        // The size stays null while no resource of the origin has a known one
        if (r.transferSize === 0 && r.encodedBodySize === 0 && r.decodedBodySize === 0 && r.duration > 0) sizeUnknownCount++;
        else data.size = (data.size ?? 0) + (r.transferSize || 0);
        data.types.add(r.initiatorType);
      }
    } catch {}
  });

  // Find origins without preconnect
  const preconnectedOrigins = new Set(
    [...preconnects].map((p) => {
      try {
        return new URL(p.href).origin;
      } catch {
        return "";
      }
    })
  );

  // A preconnect helps an origin the page needs to render: one whose first request starts before
  // the LCP (the FCP when there is no LCP; every origin when there is neither). The earliest ones get
  // the preconnects left in the budget, and the rest of the early ones a dns-prefetch.
  const lcpEntry = PerformanceObserver.supportedEntryTypes?.includes("largest-contentful-paint")
    ? await new Promise((resolve) => {
        const entries = [];
        const observer = new PerformanceObserver((list) => entries.push(...list.getEntries()));
        observer.observe({ type: "largest-contentful-paint", buffered: true });
        setTimeout(() => {
          observer.disconnect();
          resolve(entries.at(-1) ?? null);
        }, 100);
      })
    : null;
  const fcpEntry = performance.getEntriesByType("paint").find((e) => e.name === "first-contentful-paint");
  const cutoff = lcpEntry
    ? { metric: "lcp", ms: Math.round(lcpEntry.startTime) }
    : fcpEntry
      ? { metric: "fcp", ms: Math.round(fcpEntry.startTime) }
      : { metric: null, ms: null };

  // The budget counts connections: one per origin and credentials mode, as the browser opens them
  const preconnectBudget = {
    max: PRECONNECT_BUDGET,
    used: new Set(allHints.filter((h) => h.rel === "preconnect").map((h) => `${originOf(h.href)} ${modeOfHint(h)}`)).size,
  };
  const earlyOrigins = [];
  thirdPartyOrigins.forEach((data, origin) => {
    if (preconnectedOrigins.has(origin)) return;
    if (cutoff.ms !== null && data.firstStart >= cutoff.ms) return;
    earlyOrigins.push({ origin, ...data });
  });
  earlyOrigins.sort((a, b) => a.firstStart - b.firstStart);
  // The crossorigin of each preconnect an origin needs, one per credentials mode of its requests. An
  // origin whose requests do not say it (fetch, XMLHttpRequest) gets crossorigin, as a fetch() sends
  // no credentials to another origin by default.
  earlyOrigins.forEach((o) => {
    o.crossorigin = o.modes.size ? [...o.modes].map((m) => (m === "anonymous" ? "anonymous" : "")).sort() : ["anonymous"];
  });
  // The earliest origins while their preconnects fit in the budget; the next ones get a dns-prefetch
  let left = Math.max(0, preconnectBudget.max - preconnectBudget.used);
  const fitting = earlyOrigins.findIndex((o) => (left -= o.crossorigin.length) < 0);
  const missingPreconnects = fitting === -1 ? earlyOrigins : earlyOrigins.slice(0, fitting);
  const dnsPrefetchCandidates = earlyOrigins.slice(missingPreconnects.length);
  const preconnectTags = (o) =>
    o.crossorigin.map((c) => `<link rel="preconnect" href="${o.origin}"${c ? " crossorigin" : ""}>`);

  // Display results
  console.group("%c🔗 Resource Hints Analysis", "font-weight: bold; font-size: 14px;");

  // Summary
  console.log("");
  console.log("%cSummary:", "font-weight: bold;");

  const summary = hintTypes.map((type) => {
    const count = allHints.filter((h) => h.rel === type.rel).length;
    return { type: type.rel, count, icon: type.icon };
  });

  summary.forEach((s) => {
    const status = s.count > 0 ? "🟢" : "⚪";
    console.log(`   ${status} ${s.icon} ${s.type}: ${s.count}`);
  });

  console.log(`   Total hints: ${allHints.length}`);

  // Details by type
  hintTypes.forEach((type) => {
    const hints = allHints.filter((h) => h.rel === type.rel);
    if (hints.length === 0) return;

    console.log("");
    console.group(
      `%c${type.icon} ${type.rel} (${hints.length})`,
      "color: #3b82f6; font-weight: bold;"
    );

    const tableData = hints.map((h) => {
      const row = {
        Resource: h.shortHref,
        Source: h.source === "header" ? "Link header" : "HTML",
      };

      if (type.rel === "preload" || type.rel === "modulepreload") {
        row.As = h.as || "⚠️ missing";
        row.Crossorigin = h.crossorigin || "-";
        if (h.fetchpriority) row.Priority = h.fetchpriority;

        // Check if used
        const used = loadedResources.some((r) => r.name === h.href);
        row.Used = used ? "✅" : "⚠️ No";
      }

      if (type.rel === "preconnect" || type.rel === "dns-prefetch") {
        row.Origin = h.hostname;
        row.Crossorigin = h.crossorigin || "-";

        // Check resources from this origin
        const originResources = loadedResources.filter((r) => {
          try {
            return new URL(r.name).hostname === h.hostname;
          } catch {
            return false;
          }
        });
        row["Resources Loaded"] = originResources.length;
        if (type.rel === "preconnect") {
          row.Used = { used: "✅", unused: "⚠️ No", unknown: "? fetch/XHR" }[h.use];
          row["First use"] = h.firstUse ? `${Math.round(h.firstUse.startTime)} ms` : "-";
          row.Connection = h.firstUse ? { reused: "✅ reused", new: "⚠️ new", cache: "cache", unknown: "? no TAO" }[h.firstUse.connection] : "-";
        }
      }

      return row;
    });

    console.table(tableData);

    // Elements for inspection
    console.log("%c🔎 Elements:", "font-weight: bold;");
    hints.forEach((h, i) => {
      console.log(`${i + 1}.`, h.element ?? `${h.href} (Link header)`);
    });

    console.groupEnd();
  });

  // Issues
  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");
  const infos = issues.filter((i) => i.severity === "info");

  if (issues.length > 0) {
    console.log("");
    console.group(
      `%c⚠️ Issues Found (${errors.length} errors, ${warnings.length} warnings, ${infos.length} info)`,
      "color: #ef4444; font-weight: bold;"
    );

    if (errors.length > 0) {
      console.log("");
      console.log("%c🔴 Errors:", "font-weight: bold; color: #ef4444;");
      errors.forEach((issue) => {
        console.log(`   ${issue.hint.rel}: ${issue.issue}`);
        console.log(`      Resource: ${issue.hint.href}`);
        console.log(`      Fix: ${issue.fix}`);
      });
    }

    if (warnings.length > 0) {
      console.log("");
      console.log("%c🟡 Warnings:", "font-weight: bold; color: #f59e0b;");
      warnings.forEach((issue) => {
        console.log(`   ${issue.hint.rel}: ${issue.issue}`);
        if (issue.hint.href) {
          console.log(`      Resource: ${issue.hint.href}`);
        }
        console.log(`      Fix: ${issue.fix}`);
      });
    }

    if (infos.length > 0) {
      console.log("");
      console.log("%cℹ️ Info:", "font-weight: bold; color: #3b82f6;");
      infos.forEach((issue) => {
        console.log(`   ${issue.hint.rel}: ${issue.issue}`);
        if (issue.hint.href) {
          console.log(`      Resource: ${issue.hint.href}`);
        }
        console.log(`      Fix: ${issue.fix}`);
      });
    }

    console.groupEnd();
  } else {
    console.log("");
    console.log(
      "%c✅ No issues found with resource hints.",
      "color: #22c55e; font-weight: bold;"
    );
  }

  // Recommendations
  if (missingPreconnects.length > 0) {
    console.log("");
    console.group("%c💡 Optimization Opportunities", "color: #3b82f6; font-weight: bold;");

    console.log("");
    console.log("%cThird-party origins without preconnect:", "font-weight: bold;");
    console.log(
      cutoff.metric
        ? `Their first request starts before the ${cutoff.metric.toUpperCase()} (${cutoff.ms} ms), earliest first, within a budget of ${preconnectBudget.max} preconnects (${preconnectBudget.used} used):`
        : `Earliest first, within a budget of ${preconnectBudget.max} preconnects (${preconnectBudget.used} used):`
    );
    console.log("");

    console.table(missingPreconnects.map((o) => ({
      Origin: o.origin,
      "First request": `${Math.round(o.firstStart)} ms`,
      Resources: o.count,
      Size: formatBytes(o.size),
      Types: Array.from(o.types).join(", "),
    })));

    console.log("");
    console.log("%cAdd preconnect for these origins:", "font-weight: bold;");
    missingPreconnects.flatMap(preconnectTags).forEach((tag) => {
      console.log(`%c${tag}`, "font-family: monospace; color: #22c55e;");
    });
    if (missingPreconnects.some((o) => o.modes.size === 0)) {
      console.log("Requests made with fetch() or XMLHttpRequest do not say whether they send credentials: crossorigin fits their default, which sends none. Drop it if they send credentials.");
    }

    if (dnsPrefetchCandidates.length > 0) {
      console.log("");
      console.log("%cOver the budget, a dns-prefetch is enough:", "font-weight: bold;");
      dnsPrefetchCandidates.slice(0, 5).forEach((o) => {
        console.log(`%c<link rel="dns-prefetch" href="${o.origin}">`, "font-family: monospace; color: #22c55e;");
      });
    }

    console.groupEnd();
  }

  // Best practices
  console.log("");
  console.group("%c📝 Best Practices", "color: #3b82f6; font-weight: bold;");
  console.log("");
  console.log("%cPreload (current page critical resources):", "font-weight: bold;");
  console.log(
    '%c<link rel="preload" href="/font.woff2" as="font" type="font/woff2" crossorigin>',
    "font-family: monospace; color: #22c55e;"
  );
  console.log(
    '%c<link rel="preload" href="/hero.webp" as="image" fetchpriority="high">',
    "font-family: monospace; color: #22c55e;"
  );
  console.log("");
  console.log("%cPreconnect (third-party origins):", "font-weight: bold;");
  console.log(
    '%c<link rel="preconnect" href="https://fonts.googleapis.com">',
    "font-family: monospace; color: #22c55e;"
  );
  console.log(
    '%c<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    "font-family: monospace; color: #22c55e;"
  );
  console.log("");
  console.log("%cPrefetch (next page resources):", "font-weight: bold;");
  console.log(
    '%c<link rel="prefetch" href="/next-page.js" as="script">',
    "font-family: monospace; color: #22c55e;"
  );
  console.groupEnd();

  console.groupEnd();

  const navigationEntry = performance.getEntriesByType("navigation")[0];

  // The list keeps 50 hints: those with an error or a warning first, then in document order; count and details cover all of them
  const MAX_ITEMS = 50;
  const hintRank = (h) => (issues.some((i) => i.hint === h && i.severity === "error") ? 0 : issues.some((i) => i.hint === h) ? 1 : 2);
  const rankedHints = allHints
    .map((h, index) => ({ h, index }))
    .sort((a, b) => hintRank(a.h) - hintRank(b.h) || a.index - b.index)
    .map(({ h }) => h);
  return {
    script: "Resource-Hints",
    status: "ok",
    count: allHints.length,
    corsLimitedAnalysis: sizeUnknownCount > 0,
    details: {
      sizeUnknownCount,
      ignoredHints,
      // The requests to other origins by credentials mode, inferred from the DOM; "unknown" ones
      // (fetch, XMLHttpRequest) leave the preconnects of their origin unjudged
      requestsByCredentials,
      // null when the Link header could not be read
      headerHints: headerHints === null ? null : allHints.filter((h) => h.source === "header").length,
      // Whether the server sent a 103 Early Hints response; null where the browser does not say
      earlyHints: typeof navigationEntry?.firstInterimResponseStart === "number" ? navigationEntry.firstInterimResponseStart > 0 : null,
      byType: Object.fromEntries(hintTypes.map(t => [t.rel, allHints.filter(h => h.rel === t.rel).length])),
      // The third-party origins without a hint whose first request starts before the cutoff
      missingPreconnectsCount: earlyOrigins.length,
      missingPreconnectsCutoff: cutoff,
      preconnectBudget,
      missingPreconnects: missingPreconnects.map((o) => ({
        origin: o.origin,
        firstRequestStartMs: Math.round(o.firstStart),
        requestCount: o.count,
        sizeBytes: o.size,
        resourceTypes: Array.from(o.types),
        credentialsModes: [...o.modes].sort(),
        recommendedHint: "preconnect",
        crossorigin: o.crossorigin,
      })),
      dnsPrefetchCandidates: dnsPrefetchCandidates.slice(0, 20).map((o) => ({
        origin: o.origin,
        firstRequestStartMs: Math.round(o.firstStart),
        requestCount: o.count,
      })),
    },
    items: rankedHints.slice(0, MAX_ITEMS).map(h => ({ rel: h.rel, href: h.href, source: h.source, as: h.as, crossorigin: h.crossorigin, fetchpriority: h.fetchpriority, use: h.use ?? null, firstUseUrl: h.firstUse?.url ?? null, firstUseMs: h.firstUse ? Math.round(h.firstUse.startTime) : null, firstUseConnection: h.firstUse?.connection ?? null })),
    issues: issues.map(i => ({ code: i.code, severity: i.severity, message: `${i.hint.rel}: ${i.issue}. Fix: ${i.fix}`, ...(i.hint.source ? { target: i.hint.href } : {}) })),
  };
})();
