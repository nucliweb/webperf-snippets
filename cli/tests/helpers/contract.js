import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { chromium } from "playwright";
import { loadSnippet } from "../../src/load-snippet.js";
import { ISSUE_CODE } from "./issue-codes.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = resolve(HERE, "../fixtures");
const SNIPPETS = resolve(HERE, "../../../snippets");

export const CATEGORIES = ["CoreWebVitals", "Loading", "Interaction", "Media", "Resources"];
export const STATUSES = ["ok", "tracking", "error", "unsupported"];
export const MAX_ITEMS = 50;
export const MAX_BYTES = 50_000;

export function listSnippets() {
  return CATEGORIES.flatMap((category) =>
    readdirSync(join(SNIPPETS, category))
      .filter((f) => f.endsWith(".js"))
      .map((f) => `${category}/${f.replace(/\.js$/, "")}`)
  );
}

const SEEDED_PAGE = (other) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Contract fixture</title>
  <link rel="preconnect" href="${other}">
  <link rel="preload" href="/app.js" as="script">
  <link rel="stylesheet" href="/style.css">
  <style>body{margin:0}.box{width:200px;height:20px;will-change:transform}</style>
  <script src="${other}/third.js"></script>
  <script src="/async.js" async></script>
  <script src="/app.js" defer></script>
</head>
<body>
  <div id="banner" style="height:20px;background:#eee">banner</div>
  <h1>Contract fixture</h1>
  <button id="go" onclick="(function(){const b=document.getElementById('banner');b.style.height='40px';void b.offsetHeight;const t=performance.now();while(performance.now()-t<60){}})()">go</button>
  <div class="box">box</div>
  <img id="hero" src="/hero.png" width="600" height="400" alt="hero" fetchpriority="high">
  <img src="/hero.png?b" width="300" height="200" alt="lazy" loading="lazy" fetchpriority="high">
  <div style="height:1500px"></div>
  <img src="/hero.png?c" width="300" height="200" alt="below">
  <video width="300" height="150" poster="/hero.png?v"></video>
  <img src="${other}/bitmap.svg" width="20" height="20" alt="svg">
  <iframe src="/frame" width="200" height="100"></iframe>
  <script>window.addEventListener("scroll", function () {});</script>
  <script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"items":[1,2,3],"user":{"name":"a"}}},"page":"/","buildId":"x"}</script>
  <script>
    setTimeout(() => { document.getElementById("banner").style.height = "120px"; }, 300);
    setTimeout(() => { const t = performance.now(); while (performance.now() - t < 120) {} }, 500);
  </script>
</body>
</html>`;

// A page with named work and elements to interact with, for tests of what interaction
// snippets return. `?tasks=N` adds N extra long tasks.
const BEHAVIORS_PAGE = (query) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Behaviors fixture</title>
  <style>#willy{will-change:transform;width:50px;height:50px}#ov{overscroll-behavior:contain;overflow:auto;height:50px}</style>
</head>
<body style="margin:0">
  <div id="banner" style="height:20px;background:#eee">banner</div>
  <div id="late" style="height:20px;background:#ddd">late</div>
  <button id="slow">slow</button>
  <button id="mid">mid</button>
  <button id="fsl">fsl</button>
  <div id="willy">w</div>
  <div id="ov"><div style="height:200px">o</div></div>
  <div id="box" style="width:10px;height:10px"></div>
  <div style="height:1500px"></div>
  <script>
    function heavyWork(ms) { const t = performance.now(); while (performance.now() - t < ms) {} }
    document.getElementById("slow").addEventListener("click", function slowClick() { heavyWork(260); });
    document.getElementById("mid").addEventListener("click", function midClick() { heavyWork(25); });
    document.getElementById("fsl").addEventListener("click", function forceLayouts() {
      const b = document.getElementById("box");
      for (let i = 0; i < 30; i++) { b.style.setProperty("width", (10 + i) + "px"); void b.offsetWidth; void b.getBoundingClientRect(); }
    });
    setTimeout(function startupWork() { heavyWork(150); }, 500);
    setTimeout(() => { document.getElementById("banner").style.height = "120px"; }, 300);
    setTimeout(() => { document.getElementById("late").style.height = "80px"; }, 700);
    const extra = Number(new URLSearchParams(${JSON.stringify(query)}).get("tasks") || 0);
    for (let i = 0; i < extra; i++) setTimeout(() => heavyWork(60), 1000 + i * 80);
  </script>
</body>
</html>`;

// A page controlled by a service worker that serves one script from Cache Storage, lets one
// through to the network, and fetches a cross-origin script without Timing-Allow-Origin.
const SW_SCRIPT = `
self.addEventListener("install", (e) => e.waitUntil(
  caches.open("precache").then((c) => c.put("/cached.js", new Response("window.__c=1;".repeat(50), { headers: { "Content-Type": "application/javascript" } }))).then(() => self.skipWaiting())
));
self.addEventListener("activate", (e) => e.waitUntil(clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.pathname === "/cached.js") e.respondWith(caches.match("/cached.js"));
  else if (url.origin !== location.origin) e.respondWith(fetch(e.request));
});`;
const SW_REGISTER_PAGE = `<!DOCTYPE html><html><head><title>sw</title></head><body><h1>sw</h1>
<script>navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).then(() => { window.__swReady = true; });</script></body></html>`;
const SW_APP_PAGE = (other) => `<!DOCTYPE html><html><head><title>app</title></head><body><h1>app</h1>
<script src="/cached.js"></script><script src="/net.js"></script><script src="${other}/x.js"></script></body></html>`;

// Pages whose hints come in the Link header of the response, for Resource-Hints. `head: 405`
// answers a HEAD request with 405, as some servers do.
const HEADER_HINT_PAGES = (other) => ({
  // Every hint in the header and none in the HTML
  "/hints-header": {
    link: `<${other}>; rel=preconnect, <${other}>; rel=preconnect; crossorigin, </app.js>; rel="preload"; as=script`,
    html: page("", `<script src="/app.js"></script><script src="${other}/h0.js"></script>`),
  },
  // The same preconnect in the header and in the HTML
  "/hints-header-dup": {
    link: `<${other}>; rel=preconnect`,
    html: page(`<link rel="preconnect" href="${other}">`, `<script src="${other}/h0.js"></script>`),
  },
  // A preconnect in the header to an origin the page requests nothing from
  "/hints-header-unused": {
    link: `<${other}>; rel=preconnect`,
    html: page("", "<h1>unused</h1>"),
  },
  // A hint in the header, which the snippet cannot read when HEAD fails, and one in the HTML
  "/hints-header-405": {
    link: `<${other}>; rel=preconnect`,
    head: 405,
    html: page('<link rel="preload" href="/app.js" as="script">', '<script src="/app.js"></script>'),
  },
});

// Small pages, one per behaviour that the Loading tests check.
const page = (head, body) =>
  `<!DOCTYPE html><html><head><meta charset="utf-8"><title>t</title>${head}</head><body>${body}</body></html>`;
const SMALL_PAGES = (other) => ({
  // Six requests to another origin, with no connection hint
  "/hints": page("", Array.from({ length: 6 }, (_, i) => `<script src="${other}/h${i}.js"></script>`).join("")),
  // preconnect and dns-prefetch for the same origin
  // Three requests to a host name that is not the page's (localhost), for snippets that
  // tell third-party origins apart by host name
  "/hints-host": page(
    "",
    Array.from({ length: 3 }, (_, i) => `<script src="${other.replace("127.0.0.1", "localhost")}/h${i}.js"></script>`).join("")
  ),
  // A click handler that runs for 250 ms, and a fast one of 30 ms (Event Timing reports only
  // the events that take 16 ms or more)
  "/slow-click": page(
    "",
    '<button id="slow" style="width:200px;height:60px">slow</button><button id="fast" style="width:200px;height:60px">fast</button>' +
      "<script>" +
      'document.getElementById("slow").addEventListener("click", function slowClick() { const t = performance.now(); while (performance.now() - t < 250) {} document.body.style.background = "#eee"; });' +
      'document.getElementById("fast").addEventListener("click", function fastClick() { const t = performance.now(); while (performance.now() - t < 30) {} document.body.style.color = "#111"; });' +
      "</script>"
  ),
  // An iframe, which records its own interactions, next to a button of the page that paints
  "/with-frame": page(
    "",
    '<iframe src="/slow-click" width="300" height="200"></iframe>' +
      '<button id="outside" style="width:200px;height:60px" onclick="document.body.style.background = \'#eee\'">outside</button>'
  ),
  // The LCP element is a heading (text) while a small image is also in the viewport
  "/lcp-text": page("", '<h1 style="font-size:90px;margin:0">A large heading is the largest paint</h1><img src="/hero.png" width="40" height="30" alt="small">'),
  // The LCP element is the image
  "/lcp-image": page("", '<h1 style="margin:0">Title</h1><img src="/hero.png" width="600" height="400" alt="hero">'),
  // The LCP image and an image preload: of another URL, which downloads a second file; of the same
  // URL; through imagesrcset; used by another element; and of a type the browser skips
  "/lcp-preload-mismatch": page('<link rel="preload" as="image" href="/hero.png?preloaded">', '<img src="/hero.png" width="600" height="400" alt="hero">'),
  "/lcp-preload-match": page('<link rel="preload" as="image" href="/hero.png">', '<img src="/hero.png" width="600" height="400" alt="hero">'),
  "/lcp-preload-srcset": page(
    '<link rel="preload" as="image" imagesrcset="/hero.png?w=600 600w, /hero.png?w=1200 1200w" imagesizes="600px">',
    '<img src="/hero.png?w=600" srcset="/hero.png?w=600 600w, /hero.png?w=1200 1200w" sizes="600px" width="600" height="400" alt="hero">'
  ),
  "/lcp-preload-other-image": page(
    '<link rel="preload" as="image" href="/hero.png?bg">',
    '<div style="width:100px;height:50px;background:url(/hero.png?bg) center/cover"></div><img src="/hero.png" width="600" height="400" alt="hero">'
  ),
  "/lcp-preload-unsupported-type": page(
    '<link rel="preload" as="image" href="/hero.png?unsupported" type="image/x-unsupported">',
    '<img src="/hero.png" width="600" height="400" alt="hero">'
  ),
  // The preload and the image pick the same file here with a different sizes, and maybe not on another viewport
  "/lcp-preload-sizes": page(
    '<link rel="preload" as="image" imagesrcset="/hero.png?s=600 600w, /hero.png?s=1200 1200w" imagesizes="50vw">',
    '<img src="/hero.png?s=600" srcset="/hero.png?s=600 600w, /hero.png?s=1200 1200w" sizes="600px" width="600" height="400" alt="hero">'
  ),
  // The LCP image is inserted by JavaScript once the HTML is parsed, so the browser finds it late
  "/lcp-late": page(
    "",
    '<h1 style="margin:0;font-size:16px">late</h1><script>document.addEventListener("DOMContentLoaded", () => { const img = new Image(600, 400); img.alt = "hero"; img.src = "/hero.png?late"; document.body.append(img); });</script>'
  ),
  // Markup errors of srcset and sizes, one image each, and an image with correct markup in each form
  "/srcset-px": page("", '<img srcset="/hero.png?a 600px, /hero.png?b 1200px" src="/hero.png" width="200" height="133" alt="">'),
  "/srcset-mixed": page("", '<img srcset="/hero.png?a 600w, /hero.png?b 2x" sizes="200px" src="/hero.png" width="200" height="133" alt="">'),
  "/srcset-w-no-sizes": page("", '<img srcset="/hero.png?a 600w, /hero.png?b 1200w" src="/hero.png" style="width:200px" width="200" height="133" alt="">'),
  "/srcset-w-no-sizes-full": page("<style>body{margin:0}</style>", '<img srcset="/hero.png?a 600w, /hero.png?b 1200w" src="/hero.png" style="width:100vw;height:auto" width="1200" height="800" alt="">'),
  "/sizes-w-units": page("", '<img srcset="/hero.png?a 600w, /hero.png?b 1200w" sizes="(min-width: 600px) 600w, 300px" src="/hero.png" width="200" height="133" alt="">'),
  "/sizes-percent": page("", '<img srcset="/hero.png?a 600w, /hero.png?b 1200w" sizes="50%" src="/hero.png" width="200" height="133" alt="">'),
  "/sizes-x": page("", '<img srcset="/hero.png?a 1x, /hero.png?b 2x" sizes="200px" src="/hero.png" width="200" height="133" alt="">'),
  "/sizes-unreachable": page(
    "",
    '<img srcset="/hero.png?a 600w, /hero.png?b 1200w" sizes="(min-width: 600px) 100vw, (min-width: 1200px) 50vw, 100vw" src="/hero.png" width="200" height="133" alt="">'
  ),
  "/sizes-after-default": page(
    "",
    '<img srcset="/hero.png?a 600w, /hero.png?b 1200w" sizes="(min-width: 600px) 100vw, 600px, (max-width: 400px) 50vw" src="/hero.png" width="200" height="133" alt="">'
  ),
  "/sizes-picture": page(
    "",
    '<picture><source type="image/avif" srcset="/hero.png?a 600w, /hero.png?b 1200w" sizes="(min-width: 600px) 100vw, (min-width: 1200px) 50vw, 100vw">' +
      '<img srcset="/hero.png?c 600w, /hero.png?d 1200w" sizes="200px" src="/hero.png" width="200" height="133" alt=""></picture>'
  ),
  "/srcset-valid": page(
    "",
    '<img srcset="/hero.png?a 600w, /hero.png?b 1200w" sizes="(min-width: 1200px) 50vw, (min-width: 600px) 80vw, 100vw" src="/hero.png" width="200" height="133" alt="">' +
      '<img srcset="/hero.png?c 1x, /hero.png?d 2x" src="/hero.png?c" width="200" height="133" alt="">' +
      '<img srcset="/hero.png?e 600w, /hero.png?f 1200w" sizes="calc(100vw - 2rem)" src="/hero.png?e" width="200" height="133" alt="">' +
      '<img srcset="/hero.png?g 600w, /hero.png?h 1200w" sizes="(max-width: 400px) 50vw, (max-width: 600px) 100vw, 300px" src="/hero.png?g" width="200" height="133" alt="">' +
      '<img srcset="/f_auto,q_80/hero.png?i 600w, /f_auto,q_80/hero.png?j 1200w" sizes="200px" src="/hero.png?i" width="200" height="133" alt="">' +
      '<div style="height:2000px"></div><img srcset="/hero.png?k 600w, /hero.png?l 1200w" sizes="auto, 200px" loading="lazy" src="/hero.png?k" width="200" height="133" alt="">'
  ),
  // The <source>s of a <picture>. /typed/ serves hero.png with the Content-Type of ?type=, so a file
  // can be declared as one format and served as another
  "/picture-type-mismatch": page(
    "",
    '<picture><source type="image/avif" srcset="/typed/hero.avif?type=image/jpeg"><img src="/hero.png" width="200" height="133" alt=""></picture>'
  ),
  "/picture-type-ok": page("", '<picture><source type="image/avif" srcset="/typed/hero.avif?type=image/avif"><img src="/hero.png" width="200" height="133" alt=""></picture>'),
  // A CDN picks the format from the Accept header: the type of the <source> cannot be wrong for it
  "/picture-type-cdn": page(
    "",
    '<picture><source type="image/webp" srcset="/typed/upload/f_auto/hero?type=image/avif"><img src="/hero.png" width="200" height="133" alt=""></picture>'
  ),
  // A file of another origin without CORS: its format cannot be read, so it is not judged
  "/picture-type-cors": page("", `<picture><source type="image/avif" srcset="${other}/nocors.png"><img src="/hero.png" width="200" height="133" alt=""></picture>`),
  "/picture-source-without-type": page(
    "",
    '<picture><source srcset="/hero.png?first"><source type="image/avif" srcset="/typed/hero.avif?type=image/avif"><img src="/hero.png" width="200" height="133" alt=""></picture>'
  ),
  "/picture-duplicate": page(
    "",
    '<picture><source type="image/webp" srcset="/typed/hero.webp?type=image/webp"><source type="image/webp" srcset="/typed/other.webp?type=image/webp"><img src="/hero.png" width="200" height="133" alt=""></picture>'
  ),
  "/picture-format-order": page(
    "",
    '<picture><source type="image/webp" srcset="/typed/hero.webp?type=image/webp"><source type="image/avif" srcset="/typed/hero.avif?type=image/avif"><img src="/hero.png" width="200" height="133" alt=""></picture>'
  ),
  // Correct pictures: AVIF before WebP; JPEG XL before AVIF, whose order is not judged; art direction by media
  "/picture-ok": page(
    "",
    '<picture><source type="image/avif" srcset="/typed/a.avif?type=image/avif"><source type="image/webp" srcset="/typed/a.webp?type=image/webp"><img src="/hero.png?a" width="200" height="133" alt=""></picture>' +
      '<picture><source type="image/jxl" srcset="/typed/b.jxl?type=image/jxl"><source type="image/avif" srcset="/typed/b.avif?type=image/avif"><img src="/hero.png?b" width="200" height="133" alt=""></picture>' +
      '<picture><source media="(min-width: 800px)" type="image/avif" srcset="/typed/c.avif?type=image/avif"><source type="image/avif" srcset="/typed/d.avif?type=image/avif"><img src="/hero.png?c" width="200" height="133" alt=""></picture>'
  ),
  // A <picture> used only for art direction, with no modern format, and one with an AVIF source
  "/picture-no-modern": page("", '<picture><source media="(min-width: 5000px)" srcset="/hero.png?wide"><img src="/hero.png?narrow" width="200" height="133" alt=""></picture>'),
  "/picture-modern": page("", '<picture><source media="(min-width: 5000px)" type="image/avif" srcset="/typed/w.avif?type=image/avif"><img src="/hero.png?narrow" width="200" height="133" alt=""></picture>'),
  // The space of an image, reserved without width and height on the <img>: an aspect-ratio with a width,
  // or the width and height of the <source> that gave it its file. An aspect-ratio alone reserves
  // nothing, since the width of an image without a file is 0
  "/dimensions-none": page("", '<img src="/hero.png?none" alt="">'),
  "/dimensions-aspect-ratio": page("", '<img src="/hero.png?ratio" style="aspect-ratio:3/2;width:200px" alt="">'),
  "/dimensions-aspect-ratio-height": page("", '<img src="/hero.png?ratio-height" style="aspect-ratio:3/2;height:120px" alt="">'),
  "/dimensions-aspect-ratio-auto": page("", '<img src="/hero.png?ratio-auto" style="aspect-ratio:3/2;max-width:100%;height:auto" alt="">'),
  "/dimensions-source": page("", '<picture><source srcset="/hero.png?source" width="600" height="400"><img src="/hero.png?img" alt=""></picture>'),
  // The LCP element is a CSS background, while a smaller <img> is in the viewport
  "/lcp-background": page("", '<div style="width:900px;height:500px;background:url(/hero.png) center/cover"></div><img src="/hero.png?small" width="40" height="30" alt="small">'),
  // An unused preload (its entry is hidden by the test), an unused preconnect and an unused dns-prefetch
  "/hints-unused": page(
    `<link rel="preload" href="/hidden.css" as="style"><link rel="preconnect" href="${other}"><link rel="dns-prefetch" href="${other.replace("127.0.0.1", "localhost")}">`,
    "<h1>unused</h1>"
  ),
  // A preload with a URL longer than the console column, and a hint a browser extension injects
  // (not http or https), which is not the page's
  "/hints-hygiene": page(
    '<link rel="preload" href="/build/fonts/a-file-name-long-enough-to-be-cut-in-the-console.woff2" as="font" type="font/woff2" crossorigin>' +
      '<link rel="modulepreload" href="chrome-extension://abcdefghijklmnop/content.js">',
    "<h1>hygiene</h1>"
  ),
  // A preload for a viewport this page does not have is conditional, not unused
  "/hints-conditional": page('<link rel="preload" href="/wide.css" as="style" media="(min-width: 5000px)">', "<h1>conditional</h1>"),
  // Image preloads, each with what uses it, or nothing. The preload downloads its URL whether
  // anything uses it or not, so a Resource Timing entry does not mean it was used.
  "/preload-image-unused": page('<link rel="preload" as="image" href="/hero.png?other">', '<img src="/hero.png" width="600" height="400" alt="hero">'),
  "/preload-image-used": page('<link rel="preload" as="image" href="/hero.png">', '<img src="/hero.png" width="600" height="400" alt="hero">'),
  // A preload with imagesrcset and no href, which the <img> with the same srcset uses
  "/preload-image-srcset": page(
    '<link rel="preload" as="image" imagesrcset="/hero.png?w=600 600w, /hero.png?w=1200 1200w" imagesizes="600px">',
    '<img src="/hero.png?w=600" srcset="/hero.png?w=600 600w, /hero.png?w=1200 1200w" sizes="600px" width="600" height="400" alt="hero">'
  ),
  "/preload-image-background": page('<link rel="preload" as="image" href="/hero.png?bg">', '<div style="width:600px;height:400px;background:url(/hero.png?bg) center/cover"></div>'),
  "/preload-image-pseudo": page(
    '<link rel="preload" as="image" href="/hero.png?before"><style>.hero::before{content:"";display:block;width:600px;height:400px;background-image:url(/hero.png?before)}</style>',
    '<div class="hero"></div>'
  ),
  "/preload-image-poster": page('<link rel="preload" as="image" href="/hero.png?poster">', '<video width="300" height="150" poster="/hero.png?poster"></video>'),
  // An off-screen lazy image has not picked its file yet: any of its candidates may be the one
  "/preload-image-lazy": page(
    '<link rel="preload" as="image" href="/hero.png?lazy">',
    '<div style="height:3000px"></div><img src="/hero.png?lazy" loading="lazy" width="600" height="400" alt="lazy">'
  ),
  // The case of a <picture> that loads another format: the preload downloads a file the page never shows
  "/preload-image-picture": page(
    '<link rel="preload" as="image" href="/hero.png?avif" type="image/avif">',
    '<picture><source type="image/webp" srcset="/hero.png?webp"><img src="/hero.png?jpg" width="600" height="400" alt="hero"></picture>'
  ),
  // A preload for a viewport this page does not have, which Resource-Hints judges like Resource-Hints-Validation
  "/preload-image-conditional": page('<link rel="preload" as="image" href="/hero.png?wide" media="(min-width: 5000px)">', "<h1>conditional</h1>"),
  // Preloads of a format some browsers do not support, without and with type
  "/preload-image-no-type": page('<link rel="preload" as="image" href="/hero.jxl">', '<img src="/hero.jxl" width="600" height="400" alt="hero">'),
  "/preload-image-typed": page('<link rel="preload" as="image" href="/hero.jxl" type="image/jxl">', '<img src="/hero.jxl" width="600" height="400" alt="hero">'),
  // The format is in the response, not in the URL
  "/preload-image-no-type-header": page('<link rel="preload" as="image" href="/image-avif">', '<img src="/image-avif" width="600" height="400" alt="hero">'),
  // A large block of content that moves down by 500 px 300 ms after the load: a layout shift above 0.25
  "/cls-big": page(
    "",
    '<div id="push" style="height:10px"></div><div style="height:600px;background:#ccc">content</div><script>setTimeout(() => { document.getElementById("push").style.height = "500px"; }, 300);</script>'
  ),
  "/hints-redundant": page(
    `<link rel="preconnect" href="${other}"><link rel="dns-prefetch" href="${other}">`,
    `<script src="${other}/h0.js"></script><script src="${other}/h1.js"></script>`
  ),
  // The largest image above the fold asks for low priority
  "/priority": page("", '<h1>p</h1><img src="/hero.png" width="600" height="400" alt="hero" fetchpriority="low">'),
  "/fonts": page(
    `<link rel="preload" href="/a.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="${other.replace("127.0.0.1", "localhost")}/b.woff2" as="font" type="font/woff2" crossorigin>`,
    "<h1>Fonts</h1>"
  ),
  "/svgs": page(
    "",
    Array.from({ length: 6 }, (_, i) => `<svg id="s${i}" width="10" height="10"><rect width="10" height="10"/></svg>`).join("") +
      '<svg id="sprite-user" width="10" height="10"><use href="#s0"/></svg>'
  ),
  "/mq": page(
    '<link rel="stylesheet" href="/mq.css">',
    '<div class="desk">desktop</div><div class="wide">wide</div>'
  ),
  "/cv": page(
    "<style>.late{content-visibility:auto;contain-intrinsic-size:auto 500px}</style>",
    '<section class="late">a</section><section class="late">b</section>'
  ),
  // Elements that share their tag and classes, with content-visibility, and offscreen blocks of many
  // children, so a selector without :nth-of-type() or escaped classes names several
  "/cv-repeated": page(
    "<style>.late{content-visibility:auto;contain-intrinsic-size:auto 500px}.bare{content-visibility:auto}.block{height:300px}</style>",
    '<section class="late">a</section><section class="late">b</section>' +
      '<div class="bare w-[50%]">c</div><div class="bare w-[50%]">d</div>' +
      '<div style="height:2000px"></div>' +
      Array.from({ length: 2 }, () => `<div class="block">${"<p>row</p>".repeat(6)}</div>`).join("")
  ),
  // Next.js data with a large array and a key that looks sensitive
  "/ssr": page(
    `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: { pageProps: { rows: Array.from({ length: 60 }, (_, i) => ({ id: i, label: `row ${i}` })), session: { token: "abc" }, small: 1 } },
      page: "/",
      buildId: "x",
    })}</script>`,
    "<h1>ssr</h1>"
  ),
  // The word "token" appears only in a value, never in a key
  "/ssr-clean": page(
    `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: { pageProps: { description: "a token of appreciation", small: 1 } },
      page: "/",
      buildId: "x",
    })}</script>`,
    "<h1>ssr</h1>"
  ),
  // The one item that matters comes last, after more than 50 that do not, to show that a
  // capped list keeps the relevant ones first
  "/cap-scripts": page(
    Array.from({ length: 60 }, (_, i) => `<script src="/c${i}.js" async></script>`).join("") +
      '<script src="/blocking.js"></script>',
    "<h1>scripts</h1>"
  ),
  "/cap-hints": page(
    Array.from({ length: 60 }, (_, i) => `<link rel="dns-prefetch" href="https://h${i}.example.test/">`).join("") +
      '<link rel="preload" href="/late.js">',
    "<h1>hints</h1>"
  ),
  "/cap-images": page(
    "",
    '<div style="height:2000px"></div>' +
      Array.from({ length: 60 }, (_, i) => `<img src="/hero.png?ok${i}" width="10" height="10" alt="" loading="lazy">`).join("") +
      '<img src="/hero.png?bad" width="10" height="10" alt="" loading="lazy" fetchpriority="high">'
  ),
  // Images from another origin: one that fetch() can read (svg, with CORS) and one it cannot
  "/cors-images": page(
    "",
    `<h1>images</h1><img src="${other}/nocors.png" width="10" height="10" alt="">`
  ),
  // Scripts fetched in different ways. The third party is the other server under a host name
  // (localhost), so that it does not share the page's IP: a parser-blocking script, a script
  // preloaded and then loaded async (one fetch, initiatorType "link"), and a preload no script uses
  // yet. First party: a module behind a modulepreload, and a script preloaded with crossorigin and
  // loaded without it, which the browser fetches twice. The stylesheet preload is not a script.
  "/script-sources": page(
    `<script src="${other.replace("127.0.0.1", "localhost")}/blocking.js"></script>` +
      `<link rel="preload" href="${other.replace("127.0.0.1", "localhost")}/analytics.js" as="script">` +
      `<link rel="preload" href="${other.replace("127.0.0.1", "localhost")}/later.js" as="script">` +
      '<link rel="modulepreload" href="/module.js">' +
      '<link rel="preload" href="/twice.js" as="script" crossorigin>' +
      '<link rel="preload" href="/style.css" as="style">',
    `<h1>scripts</h1><script src="${other.replace("127.0.0.1", "localhost")}/analytics.js" async></script>` +
      '<script type="module" src="/module.js"></script><script src="/twice.js"></script>'
  ),
  "/astro": page(
    "",
    '<astro-island component-url="/Counter.js" client="load" props="{&quot;n&quot;:[0,1]}"></astro-island><astro-island component-url="/Menu.js" client="idle" props="{}"></astro-island>'
  ),
});

// Many elements and requests, to expose snippets that return unbounded lists.
const HEAVY_PAGE = (other) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Heavy fixture</title>
  ${Array.from({ length: 70 }, (_, i) => `<script src="/s${i}.js" async></script>`).join("\n  ")}
  ${Array.from({ length: 12 }, (_, i) => `<script src="${other}/t${i}.js" async></script>`).join("\n  ")}
  ${Array.from({ length: 60 }, (_, i) => `<link rel="preconnect" href="http://127.0.0.${(i % 200) + 2}:9${i}">`).join("\n  ")}
  <style>${Array.from({ length: 80 }, (_, i) => `.c${i}{will-change:transform;overscroll-behavior:contain}`).join("")}</style>
</head>
<body>
  <button id="go" onclick="for(let i=0;i<120;i++){const b=document.getElementById('box');b.style.width=(10+i)+'px';void b.offsetWidth}">go</button>
  <div id="box" style="width:10px;height:10px"></div>
  ${Array.from({ length: 90 }, (_, i) => `<div class="c${i % 80}"><img src="/hero.png?i${i}" width="100" height="60" alt="i${i}" ${i % 2 ? 'loading="lazy"' : ""}></div>`).join("\n  ")}
  ${Array.from({ length: 30 }, (_, i) => `<span style="will-change:opacity">${i}</span>`).join("")}
  <script>
    for (let i = 0; i < 60; i++) window.addEventListener("wheel", function () {});
    for (let i = 0; i < 60; i++) { const s = document.createElement("script"); s.textContent = "window.__i" + i + "=" + i; document.body.appendChild(s); }
  </script>
</body>
</html>`;

// Runs in the page: reports values that cannot travel as JSON and selectors that do not match one
// element, and returns the JSON text. The keys of a selector are the ones the view of the results
// (snippets/_view/fields.js) makes inspectable, so Inspect in the extension must select that element
// and no other; a selector inside a shadow root (">>>", "(shadow root)") cannot be read from the
// document and is left out.
function inspectInPage(value) {
  const violations = new Set();
  const ancestors = new Set();
  const SELECTOR_KEYS = new Set(["selector", "element", "finalElement"]);
  const matchesOne = (selector) => {
    try {
      return document.querySelectorAll(selector).length === 1;
    } catch {
      return false;
    }
  };
  const walk = (v, depth, key) => {
    if (SELECTOR_KEYS.has(key) && typeof v === "string" && !/>>>|\(shadow root\)/.test(v) && !matchesOne(v)) {
      violations.add("non-unique-selector");
    }
    if (v === null || v === undefined) return;
    if (typeof v === "function") return violations.add("not-serializable");
    if (typeof v !== "object") return;
    if (ancestors.has(v)) return violations.add("not-serializable");
    if (
      v instanceof Node ||
      v instanceof Map ||
      v instanceof Set ||
      (typeof PerformanceEntry !== "undefined" && v instanceof PerformanceEntry)
    ) {
      return violations.add("not-serializable");
    }
    if (depth > 8) return;
    ancestors.add(v);
    for (const key of Object.keys(v)) walk(v[key], depth + 1, Array.isArray(v) ? undefined : key);
    ancestors.delete(v);
  };
  walk(value, 0);
  let json = null;
  try {
    json = value === undefined ? null : JSON.stringify(value);
  } catch {
    violations.add("not-serializable");
  }
  return { json, inPage: [...violations], wasUndefined: value === undefined };
}

// Checks one returned value. `prefix` tells snippet results apart from getter results.
export function checkResult(name, inspected, prefix = "") {
  const found = new Set(inspected.inPage.map((v) => prefix + v));
  const add = (v) => found.add(prefix + v);
  if (inspected.wasUndefined || inspected.json === null) {
    add("undefined-return");
    return found;
  }
  const result = JSON.parse(inspected.json);
  if (typeof result !== "object" || Array.isArray(result)) {
    add("undefined-return");
    return found;
  }
  if (typeof result.script !== "string" || result.script === "") add("missing-script");
  else if (!prefix && result.script !== name.split("/").pop()) add("script-name-mismatch");
  if (!STATUSES.includes(result.status)) add("invalid-status");
  if (inspected.json.length > MAX_BYTES) add("too-large");
  // House style: returned text (issues, notes, errors) never uses a spaced em-dash
  if (inspected.json.includes(" \u2014 ")) add("spaced-em-dash");

  const numericKey = /(Ms|Bytes|Count)$/;
  const looksNumeric = (s) => typeof s === "string" && /^-?\d[\d.,]*\s*[a-zA-Z%]*$/.test(s.trim());
  const scan = (obj, depth) => {
    if (!obj || typeof obj !== "object" || depth > 6) return;
    for (const [k, v] of Object.entries(obj)) {
      if ((k === "value" || numericKey.test(k)) && looksNumeric(v)) add("numeric-string");
      scan(v, depth + 1);
    }
  };
  scan(result, 0);

  if ("corsLimitedAnalysis" in result && typeof result.corsLimitedAnalysis !== "boolean") add("cors-limited-not-boolean");

  // Every issue says what it is with a stable code, and names its resource in a string target
  if (Array.isArray(result.issues)) {
    for (const issue of result.issues) {
      if (typeof issue?.code !== "string" || !ISSUE_CODE.test(issue.code)) add("issue-without-code");
      if (issue && "target" in issue && typeof issue.target !== "string") add("issue-target-not-string");
    }
  }

  // Recommendations are plain text for any reader: no emoji standing for a priority, which the order gives
  if ("recommendations" in result) {
    if (!Array.isArray(result.recommendations) || result.recommendations.some((r) => typeof r !== "string")) add("recommendations-not-text");
    else if (result.recommendations.some((r) => /\p{Extended_Pictographic}/u.test(r))) add("recommendation-with-emoji");
  }

  if (Array.isArray(result.items)) {
    if (result.items.length > MAX_ITEMS) add("items-uncapped");
    const shapes = new Set(
      result.items
        .filter((i) => i && typeof i === "object")
        .map((i) => Object.keys(i).sort().join(","))
    );
    if (shapes.size > 1) add("items-not-homogeneous");
  }
  return found;
}

export async function startContractServers() {
  const listen = (handler) =>
    new Promise((res) => {
      const s = createServer(handler);
      s.listen(0, "127.0.0.1", () => res(s));
    });
  const png = readFileSync(join(FIXTURES, "hero.png"));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10"><image width="10" height="10" xlink:href="data:image/png;base64,${png.toString("base64").slice(0, 200)}"/></svg>`;
  const other = await listen((req, res) => {
    // An image another origin serves with no CORS header, so fetch() cannot read it
    if (req.url.startsWith("/nocors.png")) {
      res.writeHead(200, { "Content-Type": "image/png" });
      return res.end(png);
    }
    if (req.url.startsWith("/bitmap.svg")) {
      res.writeHead(200, { "Content-Type": "image/svg+xml", "Access-Control-Allow-Origin": "*" });
      return res.end(svg);
    }
    res.writeHead(200, { "Content-Type": "application/javascript" });
    res.end("window.__third = true;");
  });
  const otherUrl = `http://127.0.0.1:${other.address().port}`;
  const main = await listen((req, res) => {
    const path = req.url.split("?")[0];
    const query = req.url.split("?")[1] ?? "";
    const send = (type, body) => {
      res.writeHead(200, { "Content-Type": type });
      res.end(body);
    };
    if (path === "/empty") return send("text/html", "<!DOCTYPE html><html><head><title>e</title></head><body><h1>Empty</h1></body></html>");
    // The server waits `?ms=N` before answering, which sets the TTFB of the page
    if (path === "/slow-ttfb") {
      const ms = Number(new URLSearchParams(query).get("ms") || 0);
      return setTimeout(() => send("text/html", "<!DOCTYPE html><html><head><title>s</title></head><body><h1>Slow TTFB</h1></body></html>"), ms);
    }
    if (path === "/seeded") return send("text/html", SEEDED_PAGE(otherUrl));
    const withHeader = HEADER_HINT_PAGES(otherUrl)[path];
    if (withHeader) {
      if (req.method === "HEAD" && withHeader.head) {
        res.writeHead(withHeader.head);
        return res.end();
      }
      res.writeHead(200, { "Content-Type": "text/html", Link: withHeader.link });
      return res.end(withHeader.html);
    }
    const small = SMALL_PAGES(otherUrl)[path];
    if (small) return send("text/html", small);
    if (path === "/mq.css") return send("text/css", "@media (min-width: 900px){.desk{color:red;margin:1px}.wide{padding:2px}}");
    if (path === "/sw.js") return send("application/javascript", SW_SCRIPT);
    if (path === "/sw-register") return send("text/html", SW_REGISTER_PAGE);
    if (path === "/sw-app") return send("text/html", SW_APP_PAGE(otherUrl));
    if (path === "/net.js") return send("application/javascript", "window.__net = true;");
    if (path === "/big") return send("text/html", `<!DOCTYPE html><html><head><title>big</title><script src="/big.js"></script><script src="/app.js" defer></script></head><body><h1>big</h1></body></html>`);
    if (path === "/big.js") return send("application/javascript", "/*" + "x".repeat(1_300_000) + "*/window.__big = true;");
    if (path === "/behaviors") return send("text/html", BEHAVIORS_PAGE(query));
    if (path === "/heavy") return send("text/html", HEAVY_PAGE(otherUrl));
    if (path === "/frame") return send("text/html", "<p>frame</p>");
    // Also under a path with the transformations of a CDN, which hold commas (/f_auto,q_80/hero.png)
    if (path === "/hero.png" || path.endsWith("/hero.png")) return send("image/png", png);
    // The same bytes under the type of another format: the tests check what the snippets read
    // from the URL or the response, not how the browser decodes it
    if (path === "/hero.jxl") return send("image/jxl", png);
    if (path === "/image-avif") return send("image/avif", png);
    if (path.startsWith("/typed/")) return send(new URLSearchParams(query).get("type") || "image/png", png);
    if (path === "/style.css") return send("text/css", "h1{color:#333}");
    if (path.endsWith(".js")) return send("application/javascript", "window.__app = true;");
    res.writeHead(404);
    res.end();
  });
  const base = `http://127.0.0.1:${main.address().port}`;
  return {
    base,
    otherBase: otherUrl,
    close: () => Promise.all([main, other].map((s) => new Promise((r) => s.close(r)))),
  };
}

// The functions a snippet exposes on window to read its data later: getters such as getINP()
// and getINPDetails(), checkBfcache() and analyzeContentVisibilityOpportunities(). Other window
// functions (stopFSLDetector(), the fetch wrapper) do not return results.
export function exposedGetters(source) {
  const names = [...source.matchAll(/window\.(\w+)\s*=(?!=)/g)].map((m) => m[1]);
  return [...new Set(names)].filter((n) => /^(get|check|analyze)[A-Z]/.test(n));
}

// Runs a snippet on a page, drives some interaction, calls its getDataFn when it tracks and
// every other getter it exposes, and returns the set of contract violations found. A violation
// of the getDataFn is prefixed with "getter:", one of another getter with its name.
export async function observeSnippet(browser, base, name, pageName) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  try {
    await page.goto(`${base}/${pageName}`, { waitUntil: "load" });
    await page.waitForTimeout(pageName === "empty" ? 200 : 800);
    const source = loadSnippet(name).trim().replace(/;\s*$/, "");
    const run = (expr) =>
      page.evaluate(
        async ({ expr, inspectSrc }) => {
          const inspect = new Function(`return ${inspectSrc}`)();
          return inspect(await (0, eval)(expr));
        },
        { expr, inspectSrc: inspectInPage.toString() }
      );

    const first = await run(source);
    const found = checkResult(name, first);
    const result = first.json ? JSON.parse(first.json) : null;

    let interacted = false;
    const interact = async () => {
      if (interacted || pageName === "empty") return;
      interacted = true;
      await page.click("#go");
      await page.keyboard.press("Tab");
      await page.mouse.wheel(0, 900);
      await page.waitForTimeout(400);
    };

    if (result?.status === "tracking") {
      if (typeof result.getDataFn !== "string" || result.getDataFn === "") {
        found.add("tracking-without-getter");
      } else {
        // getDataFn can be a path such as "loafHelpers.getData"
        const exists = await page.evaluate(
          (fn) => typeof fn.split(".").reduce((o, k) => o?.[k], window) === "function",
          result.getDataFn
        );
        if (!exists) found.add("tracking-without-getter");
        else {
          await interact();
          const second = await run(`window.${result.getDataFn}()`);
          for (const v of checkResult(name, second, "getter:")) found.add(v);
        }
      }
    }

    // A snippet that returned unsupported or failed early may not define its getters
    const getters = exposedGetters(source).filter((fn) => fn !== result?.getDataFn);
    for (const fn of getters) {
      if (!(await page.evaluate((fn) => typeof window[fn] === "function", fn))) continue;
      await interact();
      for (const v of checkResult(name, await run(`window.${fn}()`), `${fn}:`)) found.add(v);
    }
    return found;
  } finally {
    await page.close();
  }
}

export const launch = () => chromium.launch();
