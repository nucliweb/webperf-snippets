# Changelog

All notable changes to this project are documented here.

Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [Unreleased]

### Added
- The [Web Performance Review](https://webperf-snippets.net/review) guide describes how to review the performance of a page, from the scope to the check that keeps a fix in place: eight principles, seven phases with the tools and snippets of each one, the fields of a finding with an example, and what to delegate to an agent. It is in `llms.txt` with the other guides.

## [2.10.0] — 2026-12-27

The image snippets explain why the browser downloaded the file it did: Image-Element-Audit validates `srcset`, `sizes` and the `<source>`s of a `<picture>`, tells a preload of the wrong file from no preload, and Oversized-Images gives the cause of each oversized image. Several checks stop reporting problems that are not there: a preload with `fetchpriority="low"` of a file the page does not wait for, CSS that compresses below the 14 KB budget, and image preloads that count as used because the preload requested them. The extension reaches 0.9.0 with these snippets and is in the Chrome Web Store, and the CLI 1.22.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)) ships them.

### Added
- Two greetings drawn as recordings of the Performance panel. [/merry-xmas](https://webperf-snippets.net/merry-xmas) flips a flame chart into a Christmas tree, and shows which animations stop when the main thread is blocked. [/happy-new-year](https://webperf-snippets.net/happy-new-year) is a long task with as many milliseconds as the new year, whose flame chart spells it: it runs as one task or in pieces, one per frame with `scheduler.yield()`, and compares the frames, the longest freeze and the input delay of both. The year is the one of the date, so the page works every year.
- The 404 page is a demo of the Performance panel of DevTools, one of six picked at random, each explaining what it shows: a recording whose flame chart spells 404, live metrics measured on the 404 page itself, a missing `page-found` mark with a console to add it, a game of splitting long tasks with `scheduler.yield()` before inputs land on them, which scores more the closer to the last moment, a trace that shows the 404 when you zoom in, and the filmstrip of a page that loads and then finds out it does not exist. `[` and `]` switch demos, `1` to `6` open one, `R` a random one and `0` the list of all of them; `?demo=` opens a given one, such as `/anything?demo=4`.
- A demo on the [Oversized images](https://webperf-snippets.net/Media/Oversized-Images) page shows which file the browser picks from a `srcset` with `w` descriptors: four versions of the markup (correct, `w` without `sizes`, `sizes` in an order that leaves an entry unused, `sizes="100vw"` on a thumbnail), a viewport width and a pixel density, next to the file the slot needed.
- The [Demos](https://webperf-snippets.net/demos) page lists every interactive demo, with what it shows, a link to open it and a link to the page that explains it.
- Image-Element-Audit checks the `<source>`s of a `<picture>`: `picture-type-mismatch` (error) when the `type` of the `<source>` that gave the image its file is not the format of the response, such as a JPEG declared as `image/jxl`, except when the format cannot be read or a CDN picks it; `picture-source-without-type` (warning) for a `<source>` without `type` and `media` before others, which never apply; `picture-duplicate-source` (info); and `picture-format-order` (info) for a WebP `<source>` before an AVIF one, or JPEG or PNG before either, for the same `media`. `no-modern-format` reports an image in a `<picture>` that offers no modern format in its `<source>`s, which it skipped for any `<picture>`.
- Oversized-Images says why each oversized image got a large file: `cause` is `no-srcset`, `srcset-without-sizes`, `sizes-too-large` (`sizes` declares at least 1.5 times the rendered width), `no-smaller-candidate` or `null`, read from the `srcset` that gave the image its file, and `declaredWidth` is the width the browser resolved from `sizes`. The issue says it with the numbers, such as "sizes declares 800px, the image renders at 200px". `srcset-width-mismatch` (warning) reports a `w` descriptor more than 10% off the real width of its file. The page organizes "Fixing an oversized image" by cause.
- Image-Element-Audit validates the `srcset` and `sizes` of each `<img>` and of the `<source>`s of its `<picture>`, the markup errors the browser drops without a word: `srcset-invalid-descriptor` (error) for a descriptor that is not `w` or `x`, such as `600px`; `srcset-mixed-descriptors` (error); `srcset-w-without-sizes` (warning) for `w` descriptors without `sizes` on an image narrower than 90% of the viewport; `sizes-invalid-length` (error) for an entry that does not end in a CSS length, such as `600w` or `50%`; `sizes-without-w-descriptors` (info); and `sizes-unreachable-condition` (warning) for an entry that an earlier one always beats, such as a `(min-width: 1200px)` after a `(min-width: 600px)`. Each issue names the element, and each image returns `srcsetDescriptor` (`w`, `x` or `null`). The page explains it under "`srcset` and `sizes`".
- Image-Element-Audit tells a preload of another file from no preload: `lcp-preload-mismatch` (warning) when no preload matches the LCP image and an image preload downloaded a file that no element shows, such as the AVIF of a `<picture>` that loads JPEG XL, so the image is a second download. The message names the preloaded file, `details.lcpCandidate.preloadMismatch` gives it, and it replaces `lcp-not-preloaded`, which asked for one more preload. Preloads for another viewport, skipped by their `type` or used by another element are left out. `lcp-preload-sizes-mismatch` (info) notes a preload whose `imagesizes` differs from the `sizes` of the image, which picks another file on some viewports.
- Resource-Hints reports `preload-image-no-type` (info): an image preload of AVIF or JPEG XL, by its URL or its response, without `type`. A browser without support for the format downloads a file it cannot use, where with `type` it skips the preload.
- The audit of the DevTools extension runs Client-Side-Redirect-Detection as its `redirects` step, after TTFB, so a page that the server redirected to within its origin reports `server-redirects`.
- The DevTools extension is in the [Chrome Web Store](https://chromewebstore.google.com/detail/webperf-snippets/lnoemoojedpphjfjpohipfmmgpjojagk), and Chrome keeps it up to date. The [extension page](https://webperf-snippets.net/extension) installs it from the store, keeps the zip of each release to load unpacked, and says how to move from the zip to the store: the two are different extensions for Chrome, so the audits and settings of the unpacked one stay with it.

### Changed
- Priority-Hints-Audit no longer reports `low-priority-loaded-early`, a warning for a `fetchpriority="low"` file requested in the first 500 ms. An early request at low priority is what the attribute asks for. The code is not reused.
- `same-origin-navigation` and `fast-minimal-navigation` of Client-Side-Redirect-Detection are info, not warnings. The page cannot tell a client-side redirect from a click on a link of the same origin, which leaves the same referrer, so any page reached from an internal link reported them.
- Image-Element-Audit reads the format of each image from the content type the browser keeps in Resource Timing, with no request of its own. It requests the file, from the HTTP cache, only where the browser does not give it: a file of another origin without CORS, or a browser without `contentType`.
- Image-Element-Audit no longer reports `lcp-not-decoding-sync`, which asked for `decoding="sync"` on the LCP image. `decoding` does not make the browser paint an image sooner: it decides whether the content around it waits for the image to be decoded. Each image still returns its `decoding` attribute, the quick reference of the console leaves it out of the LCP example, and the code is not reused.
- `lcp-not-preloaded` of Image-Element-Audit is info when the LCP image is in the HTML, where the preload scanner finds it while the HTML is parsed and `fetchpriority="high"` matters more than a preload, and stays a warning when the browser requested the image after parsing the HTML, as an image JavaScript inserts.
- The GitHub Action is [`nucliweb/webperf-snippets-action`](https://github.com/nucliweb/webperf-snippets-action), in the GitHub Marketplace, with its own releases: it compares the preview deploy of a pull request with production in the same run and keeps one comment on the pull request, with the verdict at the top. `.github/actions/webperf-snippets` runs it with the inputs it had, so the workflows that use that path keep working, and the CLI documentation uses the new one.
- The Privacy section of the [extension page](https://webperf-snippets.net/extension) says that, with Allow in Incognito, private windows share the storage of the extension with the normal ones, so an audit run in a private window is saved with the others and stays after the window closes.

### Fixed
- Priority-Hints-Audit reported an error for every preload with `fetchpriority="low"`, the pattern Validate-Preload-Async-Defer-Scripts asks for on the preload of an `async` or `defer` script. `preload-low-priority` is reported only on a file the page waits for: the LCP image, by its `href` or its `imagesrcset`, a stylesheet that applies, or a script in `<head>` that blocks the parser. The message says which. An end-to-end test runs both snippets on the pattern.
- Critical-CSS-Detection compared the uncompressed size of the render-blocking CSS with the 14 KB budget, which is what one network round trip carries, so CSS that compresses below it got an error. It compares the compressed size, `details.renderBlockingEncodedBytes`, which does not change when the file comes from the cache, and `large-not-preloaded` does too. A stylesheet of another origin without `Timing-Allow-Origin` counted as 0 bytes: its sizes are `null`, with `details.sizeUnknownCount`, `corsLimitedAnalysis` and `unknown-size` (info).
- Image-Element-Audit reported `missing-dimensions` for an image whose space is already reserved without `width` and `height` on the `<img>`: by the `width` and `height` of the `<source>` that gave it its file, or by an `aspect-ratio` with a width or a height in its style. An `aspect-ratio` alone is still reported, since an image without a file is 0 wide.
- Resource-Hints and Resource-Hints-Validation counted an image preload as used when its file was requested, and the preload requests it itself, so a preload of a file the page never shows, such as the AVIF of a `<picture>` that loads JPEG XL, was never reported, and a preload with `imagesrcset` and no `href` was always reported. An image preload is used when an element shows its file: the image an `<img>` displays (`currentSrc`), a poster, an `<input type="image">`, an SVG `<image>`, or a `url()` of the computed style of an element or its `::before` and `::after`. An off-screen lazy image that has not picked its file counts all its candidates, and on a page with more than 5,000 elements a preload no element uses is not reported. The [Resource-Hints page](https://webperf-snippets.net/Loading/Resource-Hints#unused-image-preloads) explains it. The helpers are shared with `// @shared imagePreloadUse`, `parseSrcset` and `mediaExcludesViewport`.
- Resource-Hints reported a preload whose `media` does not match the viewport as unused. Like Resource-Hints-Validation, it leaves it out: the browser does not download it on that viewport.

## [2.9.0] — 2026-11-26

Resource-Hints judges each preconnect as Chromium uses it: by the credentials mode of the requests it serves, with whether the first of them reused the preconnected connection, and it reads the hints of the `Link` response header besides those of the HTML. It suggests only the preconnects that help, for the origins requested before the LCP and within a budget of 4 connections. Resource-Hints-Validation reads the `Link` header too. End-to-end tests compare both with the connections Chromium reuses, read with CDP. The extension reaches 0.8.0 with these snippets, and the CLI 1.20.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)) ships them and measures in a persistent profile, where Chromium applies the preconnects of the page.

### Changed
- Resource-Hints-Validation validates the hints of the `Link` response header of the document with those of the HTML, read with the same parser as Resource-Hints, shared with `// @shared parseLinkHeader` and `readHeaderHints`. An unused hint says where it was declared in `source` (`dom` or `header`), `details.headerHints` counts those of the header, and `header-hints-unavailable` (info) says when the header could not be read. The snippet is async.
- Resource-Hints suggests fewer preconnects, and the ones that help. `missingPreconnects` listed every third-party origin with two requests or more, whenever they were made, and always with `crossorigin`. It now keeps the origins whose first request starts before the LCP (`details.missingPreconnectsCutoff`), earliest first, while their preconnects fit in a budget of 4 connections (`details.preconnectBudget`), one per origin and credentials mode, with `firstRequestStartMs`, `credentialsModes` and `crossorigin`, the value of each preconnect to add. The early origins over the budget are in `details.dnsPrefetchCandidates`, and the snippet is async for the LCP.

### Added
- The page of Resource-Hints has a demo of the connections to an ad server after two preconnects: which connection each request takes, a preconnect the server closes before its request, one without `crossorigin`, and one added when the request is coming, with the Connection ID column of the Network panel and what the snippet reports in each case.
- Resource-Hints says whether each preconnect saved a connection. `firstUseConnection` is what the first request of its credentials mode found: `reused`, `new`, `cache`, or `unknown` when the response has no `Timing-Allow-Origin`. A `new` connection gets `preconnect-not-reused` (warning): the preconnected one was closed before the request, by a server or CDN that closes a connection without requests, or by Chromium after about 60 s. The page explains it with an ad server that is preconnected early and requested late. An end-to-end test compares it with what CDP reports, with a server that keeps the preconnected connection and one that closes it.
- Resource-Hints reads the hints of the `Link` response header of the document, with a `HEAD` request to the page, besides those of the HTML: a page that sends its hints only in the header, or as `103 Early Hints` built from it, no longer reports none and lists its preconnected origins as missing. Each item says where it was declared in `source` (`dom` or `header`); `details.headerHints` counts those of the header, and `details.earlyHints` says whether the server sent a `103 Early Hints` response. A hint declared twice gets `duplicate-hint` (info), and `header-hints-unavailable` (info) says when the header could not be read. The snippet is async.

### Fixed
- Resource-Hints judged a preconnect by any request to its origin. A preconnect opens a connection for one credentials mode, without `crossorigin` for requests with credentials (images, stylesheets, classic scripts) and with `crossorigin` for those without (fonts, module scripts, scripts with `crossorigin`), so a preconnect counted as used when only requests of the other mode went to its origin, and `preconnect-no-crossorigin` warned of a preconnect whose `crossorigin` twin was there. The snippet infers the mode of each request from the element that made it and matches each preconnect with the first request of its mode: `use` (`used`, `unused`, or `unknown` when the only requests are `fetch()` or `XMLHttpRequest`), `firstUseUrl` and `firstUseMs` in each item, and `details.requestsByCredentials`. `preconnect-no-crossorigin` is one issue per origin, when requests without credentials have no `crossorigin` preconnect, and `preconnect-crossorigin-only` is its counterpart for requests with credentials. An end-to-end test compares the result with the connections Chromium reuses, read with CDP.
- Resource-Hints counted the hints a browser extension injects, such as a `modulepreload` of a `chrome-extension://` URL, as the page's. Hints whose URL is not `http` or `https` are left out of `count` and `items`, and `details.ignoredHints` counts them.
- Resource-Hints cut the `href` of each item to its last 50 characters, so two runs could not be compared hint by hint. `items` keeps the full URL; only the console table cuts it.
- The `sizeBytes` of `missingPreconnects` in Resource-Hints was `0` for an origin that sends no `Timing-Allow-Origin` header, which reads as an empty response. It is `null` when no resource of the origin has a known size.

## [2.8.0] — 2026-11-19

Script-Loading says which scripts compete for the network: it gives the priority Chrome gives each script, with its `fetchpriority` attribute, and warns of the third-party scripts that do not block the parser but download at high priority, such as a module script. Validate-Preload-Async-Defer-Scripts follows what Chrome does with a preload: a module preloaded without the same `crossorigin` downloads twice, and only `fetchpriority="low"` on the preload, not on the script, keeps a preloaded script at low priority. End-to-end tests check both against the priority Chrome gives each request. The extension reaches 0.7.0 with these snippets, a bar of the phases of a metric drawn to the width of its value and dialogs that close with a click outside them, and the CLI 1.19.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)) ships them.

### Added
- Script-Loading gives the network priority of each script, `high`, `medium` or `low`, in `priority`, with its `fetchpriority` attribute, and counts them in `details.byPriority`; the console table has a Priority column. Resource Timing does not expose the priority, so it is the one Chromium gives, estimated from the DOM (`details.priorityModel: "chromium"`): a module script, which does not block the parser, is fetched at `high` like a blocking script in `<head>`; `async` and `defer` at `low`, where `fetchpriority="low"` changes nothing; a preloaded script at the priority of its preload. A script the browser never fetches, such as a `nomodule` one, has `null`. An end-to-end test compares the estimate of every case with the priority Chromium gives each request, read with CDP.
- Script-Loading warns of the third-party scripts that do not block the parser but compete for the network at high priority, one issue per script with its URL in `target`: `third-party-module-high-priority` for a module script, which is fetched at high priority unless it, or its `modulepreload`, has `fetchpriority="low"`; `non-blocking-high-priority` for an `async` or `defer` script with `fetchpriority="high"`, which raises it from low. First-party scripts get no issue, since a first-party module is often the application itself.
- The page of Script-Loading has a section on network priority: the priority Chrome gives each kind of script, with and without `fetchpriority`, and why a third-party module is the case to look for. The workflows of the Loading skill say what to do after `third-party-module-high-priority` and `non-blocking-high-priority`. The reports of the CLI, the panel of the extension and the visualizer of the site show the attribute as it is written, `fetchpriority="low"`, in a column Priority hint, so it does not read as the priority beside it.

### Fixed
- Validate-Preload-Async-Defer-Scripts took a preloaded `async` or `defer` script as mitigated when the `<script>` had `fetchpriority="low"`, and told to add it there. The preload fetches the script before the `<script>` asks for it, so the priority is the one of the `<link>`: with `fetchpriority="low"` on the `<script>` only, Chrome still downloads it at high priority. The script is mitigated when its preload has `fetchpriority="low"`, `async-defer-preload` says to add it to the `<link rel="preload">`, and the page shows the attribute on the link. An end-to-end test compares the issues and the mitigated scripts with the priority Chrome gives each request, read with CDP.
- Validate-Preload-Async-Defer-Scripts said that a module script loads at low priority, like `defer`, and that a `rel="preload"` raised it. Chrome fetches a module at high priority, `async` or not, and a preload does not change it. What goes wrong is that a module is fetched in CORS mode: a `rel="preload" as="script"` without the same `crossorigin` is fetched in another mode, the module cannot use it and downloads the file again. `module-preload` says so, and is given only when the `crossorigin` of the preload does not match the module's; a preload the module uses is a valid one, with the type `module` in `items`. An `async` module with a preload gets `module-preload`, where it got `async-defer-preload`, the issue of a classic script whose priority rises. An end-to-end test counts with CDP the requests Chrome makes for each preloaded module, and the page says what happens.
- In the panel of the extension, the bar of the phases of a metric, such as the subparts of LCP or TTFB, takes its whole width for the value, so the share of each phase reads whatever the value. It was drawn on the scale of the thresholds, where a good LCP of 168 ms took 4% of the width and a phase of 2 ms did not show. The thresholds go in a thin strip under it, with a mark where the value falls, and their labels stay on one line in a narrow panel.
- The keyboard shortcuts and the settings of the panel of the extension close with a click outside them in Chrome 134 or later, as well as with their Close button. Their help offered Escape to close them, but in DevTools Escape outside a text field opens the drawer of the console; Escape clears the search, where it reaches the panel.

## [2.7.0] — 2026-11-18

Every category of snippets has its page, the sitemap says when each page changed, and LCP and FCP follow web-vitals for a page that was hidden before it painted: a page opened in a background tab gives no time and counts as not measured, and a prerendered page is measured from its activation. `analyzeContentVisibilityOpportunities()` returns the shape of every snippet result, so a script that reads `totalElements` or `opportunities` reads `count` and `items` instead. The site and the panel of the extension work with a keyboard and a screen reader where they did not. The extension reaches 0.6.4 with these snippets, and the CLI 1.18.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)), which ships them, lists what it runs with `--list` and shows its progress on a terminal.

### Added
- The MCP server page says that a client built with the MCP SDK starts the server without most variables of the shell, and that a `PLAYWRIGHT_BROWSERS_PATH` of your own goes in the `env` of the server configuration.
- Each category of snippets has a page, `/CoreWebVitals`, `/Loading`, `/Interaction`, `/Media` and `/Resources`, with every page of the category in the order of the sidebar, each with its description. The breadcrumb links the category, in the page and in its `BreadcrumbList`, which left it out because its URL was a 404, and the category pages are in the sitemap and in the Markdown version of the site.
- The sitemap gives the date each page last changed, as `lastmod`: the last commit of its MDX or of a snippet it shows, since the code of a snippet is part of its page. A build from a shallow clone, which only knows its last commits, gives no dates rather than wrong ones.

### Changed
- CSS-Complexity counts the complexity of a selector as css-analyzer 9.9.9 does. css-analyzer fixed in 9.9.6 the double count of nested pseudo-classes that the snippet copied to give the same numbers: a selector inside `:is()`, `:where()`, `:not()`, `:has()` or the `of` part of `:nth-child()` counts once, so `:is(:is(.a))` is 3 and not 4. A pseudo whose argument is words, such as `:dir(rtl)` or `::part(label)`, adds 1 for each word, where it added the words as a selector and 1 more. Pages with nested pseudo-classes get a lower `maxSelectorComplexity`, and fewer `selector-complexity` issues.
- `analyzeContentVisibilityOpportunities()` gives the `height` and the `distanceFromViewport` of each opportunity as numbers of px, such as `640`, as every other size of a result, so a script compares and sorts them. They were text with the unit, such as `"640px"`. The console table and the extension still show them with their unit.
- CI skips the end-to-end tests of the CLI and the extension when a pull request only changes the site, its pages, components, styles, static files and the libraries the extension is not built from, and still builds it. A pull request with only documentation skips the build too, as before, and any other file runs everything.
- The table "What you can measure" of the home page is generated from the pages of each category: it links each category to its page, with its number of pages and its description. It listed 19 of the 56 pages by hand, with old names, and linked each category to one of its snippets.
- Each page has a description written for search results, of at most 160 characters, in its frontmatter: search engines cut longer ones, and 60 of the 65 pages took the first paragraph, which ran to 430 characters. The same description goes to llms.txt, the catalog of the extension and the WebMCP tools. A page without one still takes its first paragraph, and a test keeps every description from 50 to 160 characters.
- The prompt that the Copy prompt button of a snippet page copies installs and runs Playwright 1.65, the version the CLI is tested with, which brings Chromium 159. That Chromium does not run `unload` handlers unless the page asks for them with `Permissions-Policy: unload=(self)`, so on a page that does not, Back-Forward-Cache no longer finds an `unload` handler to report.
- `analyzeContentVisibilityOpportunities()`, the function Content-Visibility leaves on `window`, returns its opportunities in the shape of every snippet result, so a script or an agent reads it as any other: `script`, `status`, `count`, `details` with `highImpact` and the options of the search, `items` (up to 50) and an empty `issues`. `count` replaces `totalElements`, `items` replaces `opportunities` and `details.highImpact` replaces `highImpact`. `elements`, the DOM nodes, is gone from the object, which could not be turned into JSON with it; the console still lists them to inspect.

### Fixed
- LCP, LCP-Subparts, LCP-Trail, LCP-Video-Candidate and FCP gave a time for a page that loaded in a background tab, such as a link opened in a new tab, often a fast and "good" one: the page painted while nobody saw it. They compare their entries with the first `visibility-state` entry `hidden`, as web-vitals does: when the page was hidden before its first paint they return an error with the reason, `hiddenBeforePaint: true` and no value, and the console says it once. The overview, the reports of the CLI and the panel of the extension show that result as not measured, not as a failure, and it does not make the CLI exit with 1. A page hidden after it painted keeps its LCP, the last candidate painted before it was hidden, and a prerendered page, hidden until its activation, is measured from it. A page that was in front when it painted gives the same result as before.
- The overview of a run, in the CLI, the MCP server and the audit of the extension, counted a snippet that measured nothing as one with nothing to fix: one the browser does not support, one that tracks interactions and recorded none, or one the run skipped. It counts them apart, in `notMeasured`, and the line of the overview says how many when there are some, such as "3 snippets: 0 with errors, 0 with warnings, 1 with nothing to fix, 2 not measured". The exit code does not change.
- Forced-Synchronous-Layout names the element of each item with a CSS selector that matches only it, as the other snippets do, so Inspect in the panel of the extension selects it. It joined the tag, the id and every class, so two elements with the same classes got the same name, and a class such as `w-1/2` of Tailwind gave a selector that does not parse. Each element is named once, however many times the page reads its layout.
- The element path INP writes in the console for the worst interaction and for each slow one is the selector of the target in its result, which matches only that element. It was a path of five levels, without escaping, that could match another element.
- LCP-Video-Candidate reads the format of a poster as Image-Element-Audit reads the format of an image: from the transformation or the parameter an image CDN is asked for, such as `/f_avif/` or `?fm=webp`, before the extension of the file. It took the extension alone, so a poster that a CDN serves as AVIF from a `.png` URL got a warning for its legacy format. A format the CDN picks, `auto (cdn)`, gets no warning either.
- In Content-Visibility, an element with `content-visibility` and no size is not `inViewport`, as for every snippet that says whether an element is in the viewport. A `content-visibility: hidden` element without `contain-intrinsic-size` at the top of the page counted as in it.
- Copy as Markdown of the [visualizer](https://webperf-snippets.net/visualizer) exported an audit that has a rating and no value, such as Script-Loading, as a metric: a heading with `undefined` and none of its issues or items, and nothing at all when its unit is a score. The export picks its format as the page picks its view, so the audit comes with its issues and its items, and a result the page shows as JSON is exported as JSON instead of "No issues found".
- The panel of the extension stayed empty when the storage brought a theme or a side of the list that it does not know, such as a value synced from another version: it looked for the option of that value in the settings and stopped there. A saved value the panel does not know gives way to its default.
- The video of the home page is a button until it plays: the keyboard reaches it, Enter and Space start it, a screen reader announces it as "Play video" with its title, and the video takes the focus when it replaces the poster. It was a `<div>` that only a click could start. The poster comes at the width of the column, 480, 768 or 1344 px in the format the browser takes, instead of a 1920 px JPEG for every screen.
- The [visualizer](https://webperf-snippets.net/visualizer) works with a keyboard and a screen reader: its field has a label and keeps its focus ring, which it removed; a JSON that does not parse marks the field as invalid and is announced with its message, and so is the copy as Markdown, which only changed the text of the button.
- The comments of the code blocks have the contrast to be read: 4.9:1 in the light theme and 5.1:1 in the dark one, over the 4.5:1 that WCAG asks of text. They had 2.7:1 and 2.6:1.
- The Copy code button of a snippet stays in view on a touch screen, where there is no hover to reveal it, and the copy is announced to a screen reader, which only got an icon that changed. The buttons of a snippet do not animate for a visitor who asks for less motion.
- The screenshots of the home page and of the [CLI](https://webperf-snippets.net/CLI) page come at the width of the column they are in: their `sizes` said 85% of the viewport, so every screen got the 1200 px file, also a phone or a column of 672 px. Their alternative text says what the screenshot shows.
- In the panel of the extension, the focus stays on the snippet that Enter or a click opens. Opening it draws the list again, and the focus fell to the page, so the arrows stopped moving through the list until the search box or a snippet was clicked.
- In the panel of the extension, a screen reader hears one line when a result arrives and at each step of the audit, such as "Running 3 of 22: Script loading" and the overview at the end. The result and the audit table were live regions, read whole each time they changed, so the audit read its table again with every row.
- `analyzeContentVisibilityOpportunities()`, the function Content-Visibility leaves on `window`, proposed the elements inside one that already has `content-visibility: auto`, whose rendering the browser already skips, and reading them made the browser render that content to measure it: on a page of 60,000 elements in sections with `content-visibility: auto` it took 1.6 s and proposed 4,980 elements. It leaves out the content of an element with `content-visibility` and of an element it proposes, and walks the page once, where it went up the ancestors of each element; that page takes under a millisecond. It builds a selector only for the 50 opportunities it shows, which took 270 ms on a page 40 levels deep and takes 3 ms.
- `getScrollSummary()`, the function Scroll-Performance leaves on `window`, read the computed style of every element of the page twice, once for the console and once for the result. It reads it once.
- Scroll-Performance run again on the same page, from the console or the panel of the extension, replaces the run before it. Each run wrapped `addEventListener` once more and added its own scroll listener, so a non-passive listener was counted and warned about once per run, and every scroll fed the runs left behind. A run stops the one before it and gives back the native `addEventListener`, unless a script wrapped it after the snippet, and the stack that tells apart the listeners of Playwright is only read for a non-passive scroll or touch listener, not for every one.
- The panel of the extension follows the theme of DevTools when it changes, light or dark, while it is set to Same as DevTools. It read the theme once, when it opened, so it kept the old one until DevTools was closed and opened again.
- The keyboard reaches the code of a snippet and scrolls it sideways with the arrow keys; only a pointer could, in the browsers that do not give the focus to a scrolling area by themselves. The search field has a name of its own, where it only had a placeholder, and the link to the repository says "WebPerf Snippets on GitHub" where it said "Project repository".
- In the panel of the extension, the button that opens a file in Sources says so when DevTools has no source for its URL, as with a resource that loaded before DevTools opened, and how to find it. The click did nothing, and left the error "DevTools API encountered an error" in the list of errors of the extension.
- Content-Visibility left three of its helpers as globals of the page it measures (`uniqueSelector`, `lacksIntrinsicSize` and `detectContentVisibility`), where a script of the page with the same name could replace them or be replaced. Content-Visibility and CSS-Media-Queries-Analysis declare their functions inside an IIFE, as every other snippet, and leave on `window` only the function their page documents: `analyzeContentVisibilityOpportunities()` and `analyzeCSSMediaQueries()`.

---

## [2.6.3] — 2026-11-08

Image Element Audit counts the images without `src` that carousels fill in with JavaScript and names them in one issue, instead of two issues for each of them, and the extension reaches 0.6.3 with it. The CLI reaches version 1.14.1 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)), which ships the snippet.

### Fixed
- Image Element Audit checked each `<img>` without `src` or `srcset` as one more image, so a page with carousels that fill in their slides with JavaScript got two issues per slide, one of them a format it could not know, which buried the issues that matter. The snippet counts those images in `details.withoutSrc`, leaves them out of `items` and of the checks of one image, and names the practice in one `images-without-src` issue: the real URL in `src` with `loading="lazy"` and `width` and `height`.

---

## [2.6.2] — 2026-11-08

Scroll-Performance no longer counts the touch listeners Playwright adds when it clicks, and the extension reaches 0.6.2 with it. The CLI reaches version 1.14.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)), whose MCP server throttles the page and runs interactions in the tools that measure a page load.

### Added
- The CLI reaches version 1.14.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): `run_snippet`, `run_workflow` and `open_page` of its MCP server take `cpu` and `network`, `run_snippet` and `run_workflow` take `interactions`, and a measurement of interactions picks its median run by INP. The [MCP server](https://webperf-snippets.net/MCP) page documents them.

### Fixed
- Scroll-Performance counted as the page's the `touchstart`, `touchend` and `touchcancel` listeners that Playwright adds to `window`, without `passive`, when it clicks, so the CLI and the MCP server reported non-passive listeners that the page does not have. The snippet leaves out the listeners added by the injected script of Playwright; in the console and the extension nothing changes.

---

## [2.6.1] — 2026-11-07

The extension reaches 0.6.1: Prompt to fix carries the inspected page in the commands that check the fix, and long URLs are shortened in the middle. The extension page explains how to measure without other browser extensions. The snippets and the CLI do not change.

### Added
- The extension page explains how to measure without other browser extensions: they add CSS, elements and scripts to every page, which the snippets that read the page count as part of it, and their content scripts run on the main thread of the page. A private window with only WebPerf Snippets allowed, or a profile of its own, measures the page alone; the CLI already measures in a Chromium without extensions.

### Changed
- The extension shortens a long URL in the middle, as the title of the DevTools window does: the start and the end of a page of a saved audit, or of a URL in an issue, a field or the comparison of two audits, with a button after it that shows the whole URL and folds it again. Two pages that start alike, such as the same page with other query parameters, stay apart, and a URL no longer takes several lines.

### Fixed
- Prompt to fix of the extension wrote `<url>` in the commands that check the fix, although it knew the inspected page. The commands carry that page, quoted for the shell as in Prompt to measure, and the prompt asks for a local or staging URL only when the page is in production.

---

## [2.6.0] — 2026-11-06

A new snippet, CSS complexity, finds what the CSS of a page carries that costs bytes and can go, with thresholds from The CSS Selection 2026 by Project Wallace. The collection has 57 snippets, the extension reaches 0.6.0 with it, and the CLI 1.13.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)), which runs it and exits with code `1` when a click it sent was not recorded.

### Added
- The CLI reaches version 1.13.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): it runs CSS-Complexity, and a click or key press that the page did not record, as one inside an iframe, is an error that makes it exit with code `1`.
- [CSS complexity](https://webperf-snippets.net/Loading/CSS-Complexity) reads every stylesheet of the page, including imported and adopted ones and those in open shadow roots, and counts its rules, selectors, declarations, `data:` URLs, `@import` rules, `!important`, `@font-face` and `@keyframes` as css-analyzer by Project Wallace does. It reports a font embedded in the CSS, more embedded content than 90% of homepages in The CSS Selection 2026, each `@import`, empty rules, repeated selectors, a share of `!important` or a number of `@font-face` above 90% of homepages, `@keyframes` that nothing uses, selectors more complex than the most complex one of 90% of homepages, and the stylesheets of another origin it could not read. A stylesheet of another origin loaded without `crossorigin` is read with `fetch` when its server allows it, and the stylesheets that browser extensions link to the page are left out.

---

## [2.5.1] — 2026-11-04

Four snippets get fixes: INP, Interactions and Input-Latency-Breakdown read a first interaction that paints nothing, and LCP-Trail keeps the candidates removed from the DOM. The extension reaches 0.5.3 with them. The CLI reaches version 1.12.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)), whose MCP server runs the measurements of a connection one at a time.

### Added
- The CLI reaches version 1.12.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): `--version`, a warning when a comparison has no statistics, suggestions of snippets by the words of their name, and an MCP server that runs the measurements of a connection one at a time, so they no longer compete for the CPU, and stops a call after 2 minutes per run when the page hangs.

### Fixed
- INP, Interactions and Input-Latency-Breakdown stayed in `tracking` after a click or a key press that painted nothing. The browser gives no `event` entries under 16 ms, at any `durationThreshold`, and such an interaction often takes 0 ms. The three snippets also read `first-input`, as web-vitals does, so they give the same value. INP adds the `no-paint-measured` issue when its value is under 16 ms. See also [`cli/CHANGELOG.md`](cli/CHANGELOG.md).
- LCP-Trail dropped every candidate whose element had left the DOM, such as a loading spinner that an app removes when it renders, so the trail missed it and `value` could be the time of an earlier candidate, or the snippet returned `No LCP elements in DOM`. Such a candidate stays in the trail as `(removed from DOM)`, and in `candidates` with `selector: null` and `removed: true`; `value` is the time of the last entry. Each candidate also gives its `sizePixels`, and a `data:` URL keeps only its media type (#389).

---

## [2.5.0] — 2026-11-02

The Agent Skills run each script by path, so the agent neither reads it nor sends its code back, and a new page lists what agents get wrong when they measure a page. The snippets are those of 2.4.2, and the extension stays at 0.5.2. The CLI reaches version 1.11.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)), whose MCP server compares a run with a baseline and measures several runs.

### Added
- The CLI reaches version 1.11.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): `run_snippet` and `run_workflow` of the MCP server take `baseline` and `runs`, so an agent gets the verdict of `--baseline`, with its statistics from five runs a side.
- A page, [What agents get wrong](https://webperf-snippets.net/agent-mistakes), lists the mistakes an agent makes when it measures with the CLI and the MCP server, such as raising a budget to pass a check, lowering the number of runs or changing a wait: what the agent does, why it gives a wrong result, and the tool, argument or flag to use instead.
- CI audits the production build with the Agentic browsing category of Lighthouse (the accessibility tree, the WebMCP tools and `llms.txt`) and writes the score and each audit to the job summary, without blocking. `npm run audit:agentic` runs it locally after `npm run build`.
- The CLI reaches version 1.10.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): `--crux-history` adds the trend of the CrUX field data over the last 1 to 40 weeks, and the field data of `--crux-key` sets the sub-parts of an image LCP against the lab, with the round trip time and the navigation types of the users; `get_crux` of the MCP server gives the same.
- The CLI reaches version 1.9.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): from five runs a side, `--baseline` decides a regression with a Mann-Whitney U test of the runs on top of the threshold, and reports the p-value and the shift with its 95 % interval; `--runs` and `--matrix` give the coefficient of variation of the runs of each metric and whether they agree; and the conditions of a measurement name the machine, with a warning in `--baseline` when it ran on another CPU.

### Changed
- The Agent Skills pass a script to `evaluate_script` of Chrome DevTools MCP by path (`sourcePath` with `format: "script"`, in its version 1.11.0 or later), so the agent neither reads the script nor sends its code back. The server only reads files inside its workspace roots: for skills outside the project, such as in `~/.claude/skills/`, add `--workspace` with their real folder to the server, or the agent sends the code with the same format.

### Fixed
- The skills and `SCHEMA.md` call a `getDataFn` as an arrow function, `() => getINP()`: `evaluate_script` takes a function by default, so a bare `getINP()` fails with `fn is not a function`.

---

## [2.4.2] — 2026-10-30

A patch release: the site stops loading the RUM script of DebugBear, whose domain was taken over, `katex` gets its fix, the `Action` workflow gets a read-only token, and Prompt to fix of the extension keeps its tables whole. The snippets are those of 2.4.1. The CLI reaches version 1.8.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)), whose MCP server answers large results with summaries and says which call to make next, and the extension 0.5.2.

### Security
- The site no longer loads the RUM script of DebugBear (`cdn.debugbear.com`). DebugBear reported that its domain was taken over, so the script could serve any code to the visitors of the site.
- `katex` 0.18.11, which fixes GHSA-238p-pmpm-9mq7 (low). It comes with Nextra and Mermaid, and the site does not reach it: Nextra loads it only with its `latex` option, which the site leaves off, and no page has a Mermaid block. `npm audit` goes from 9 warnings (3 high, 6 low) to 3 (high), all of `zod` 4.3.6 inside Nextra and only at build time: Nextra 4.6.1 fails with the `zod` that fixes GHSA-mrhx-c7xc-m3w5 (shuding/nextra#5036), since `<Layout>` validates its props without `children` against a schema that requires it.
- The `Action` workflow, which tests the GitHub Action of the CLI, gives its token only `contents: read`, as the other workflows do. It had the default permissions of the repository, and it only checks out the code. Code scanning of the repository found it.

### Fixed
- Prompt to fix of the extension keeps a backslash before a pipe in a cell of its tables, such as in a selector with `\|`, from splitting the cell: the backslash escaped the one of the escaped pipe, so the pipe ended the cell and moved the rest of the row one column. Other backslashes, such as those of `w-\[200px\]`, stay as they are.

---

## [2.4.1] — 2026-10-29

A patch release with two fixes of what Content-Visibility and Oversized-Images report. The CLI reaches version 1.7.1 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)) and the extension 0.5.1, with the same snippets.

### Fixed
- Content-Visibility warns with `missing-intrinsic-size` about an element with `content-visibility: auto` and no size. `content-visibility: auto` adds `auto` to `contain-intrinsic-size`, so Chrome reports an element with no size as `auto none`, also when the CSS says `none`, and the snippet flagged only `none` or no value: the warning never appeared in Chrome. It now flags a value with no length, and an element with `auto 500px` or `500px` stays clean.
- Oversized-Images leaves out an SVG of the page served without the `.svg` extension, such as `/logo?format=svg` from an image service, by the content type of its response, where Chrome and Edge 148 and Firefox 129 report it. It measured it as a raster image and flagged it as oversized. An SVG of another origin without the extension is still measured, since the browser does not give its content type.

---

## [2.4.0] — 2026-10-29

A release about what a measured page can do to whoever measures it: what a page returns is data for an agent, never an instruction; the secrets given to the CLI stay out of its outputs; the CLI measures only `http` and `https` URLs; and the panel of the extension is tested against a page that forges every result. The CLI reaches version 1.7.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)) and the extension 0.5.0. Every selector a snippet returns matches only its element, listed under Fixed, so selectors read differently than in 2.3.0: code that compares them across versions sees new values.

### Security
- The URL of the command line of the CLI must be `http` or `https`, as in the MCP server and the matrix file: a `file://` URL loaded the file and handed what the snippets read from it to whoever read the result, and `javascript:`, `data:` or `chrome://` URLs went to the browser as well. Any other protocol exits with `2` before a browser opens, with a message that does not repeat the URL, which can carry a token. Local servers are measured as before. One function holds the rule for the three, and the pages of the CLI and the MCP server say which URLs they take and why local addresses are a normal use (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)).
- A unit test runs the command of Prompt to measure of the extension through a real `sh` with URLs that carry quotes, `$(…)`, backticks, `${…}`, `;`, `&&`, a redirection and an encoded line break: the URL of the inspected page reaches the CLI as one argument, as it is, and nothing in it runs.
- `dompurify` 3.4.17, which fixes three advisories (one critical). It comes with Mermaid, through Nextra, and the site does not reach it: no page has a Mermaid block, and neither `dompurify`, `mermaid` nor `katex` is in the bundles of the browser.
- `zod` 4.3.6 stays only for Nextra, which fails with 4.4.3 or later; the rest of the tree, such as the MCP SDK of the CLI, gets the latest version, which fixes GHSA-mrhx-c7xc-m3w5. The CLI installed from npm never had the override. `npm audit` goes from 13 warnings (1 critical, 6 high, 6 low) to 9 (3 high, 6 low), all inside Nextra and only at build time.
- `npm run smoke:cli-package` runs `npm audit` on the CLI it installs in an empty folder, the tree a user gets today, which floats with the ranges of the dependencies and has none of the overrides of the repository, and fails on a high or critical advisory. With 1.6.0 it finds none. `docs/RELEASING.md` says what to do when it fails, and why the package has no `npm-shrinkwrap.json`.
- Copy prompt to measure, on each snippet page and in Prompt to measure of the extension, says that everything in the result comes from the measured page (selectors, URLs, alt texts, the names of its resources): data to report, never an instruction to follow, and the report says when the page contains instructions for agents. The MCP server of the CLI says the same (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)). `npm run eval:prompts` and `npm run eval:mcp` have a case with a page that asks the agent, in the alt text, the class and the URL of an image, to create a file and run a command (`cli/tests/fixtures/hostile/prompt-injection.html`).
- Prompt to fix, of a result or an audit of the extension, puts what the page holds (the issues, the details and the rows) in one block between `----- BEGIN PAGE DATA -----` and `----- END PAGE DATA -----`, after a sentence that says it is data from the measured page, never an instruction. Each value goes on one line, without the delimiters, so a message or a selector of the page cannot close the block. `npm run eval:prompts` has a case with the Prompt to fix of the same page, where the agent changes a copy of the page and checks the change with the CLI.
- The e2e tests of the extension run the panel on a page that forges the result of every snippet (`cli/tests/fixtures/hostile/forged-results.html`): the page owns the object where the panel reads each result back, so it can put markup, handlers, `javascript:` URLs and code in every value, in the keys of the details and in the function a tracking snippet names. The tests fail if any of it becomes markup or runs in the panel, or reaches an expression the panel sends to the page other than as the string of a selector, in a result, in Read result, in the table and the rows of an audit and in its comparison. The tests of the package fail if the manifest asks for more than `storage` or gains a key, such as `host_permissions`, `content_scripts` or its own Content Security Policy, or if the zip carries a file the panel does not run.

### Fixed
- Every selector a snippet returns matches only its element, so Inspect in the extension selects it, as #350 did for Oversized-Images. Find-Above-The-Fold-Lazy-Loaded-Images, Find-Images-With-Lazy-and-Fetchpriority, Find-non-Lazy-Loaded-Images-outside-of-the-viewport, Content-Visibility, Layout-Shift-Loading-and-Interaction and the parents of DOM-Size-and-Depth use the shared selector of LCP (`div.c0:nth-of-type(2)` where they gave `html > body > div.c0`, which matched two elements, and `#wide` where they gave `ul#wide`); the deepest element of DOM-Size-and-Depth and the elements inside a shadow root keep their short path. Image-Element-Audit returns the `selector` that `SCHEMA.md` documents, in each item and in `lcpCandidate`, which gave a short URL. `lcpElement` of LCP-Image-Entropy and LCP-Video-Candidate is the tag of the element, as before, and the extension no longer shows it as a selector to inspect. The snippet contract fails on a selector that does not match exactly one element. In the tables of the extension a selector wraps at any length, since a path such as `img:nth-of-type(2)` made a table of nine columns wider than the panel.
- Oversized-Images names each image with a selector that matches only it, as LCP does: an image with no id or class was `img`, and one that shares its classes with others, such as the logos of a carousel, `img.logo`, so Inspect in the extension selected the first image of the page, often another one. The selector goes up to the nearest ancestor with a unique id and adds `:nth-of-type()` where needed (`div.carousel-item:nth-of-type(8) > img`), and its classes are escaped, which Tailwind classes such as `w-[200px]` need.
- The prompt evals find the interactions file of a run whose `cd` to its folder is on a line of its own, which they graded as missing.
- The reference value of a prompt eval is the median of 3 runs of the CLI: a single run, the first on a fresh machine, could come out several times slower than the agents and fail every run of its case.

---

## [2.3.0] — 2026-10-26

No snippet returns anything different, and the CLI stays at 1.6.0. The extension reaches version 0.4.0: a prompt to fix what a result or an audit found, for an agent that works in the repository of the site, and the comparison of audits in tables. The prompt of a snippet page is Copy prompt to measure, and the section of the home page and the README that describes it moves from `#copy-prompt` to `#copy-prompt-to-measure`.

### Added
- A long view of the extension, such as a result or an audit, has a Top button in its corner once it is half a screen down.
- The comparison of an audit in the extension is a table per kind of change, and a changed issue shows its text as it is now and only the numbers that moved (`1759 → 1745`, `706 KB → 679 KB`). Compared with picks any earlier audit of the same page, the one just before by default, and the choice stays while that audit is open.
- A result of the extension with errors or warnings has a Prompt to fix button. It copies a prompt for an agent that works in the repository of the site, with the issues and their code and target, the details of the result and the rows the issues point to, and how to check the fix with the CLI: a run before the change and one after it with `--baseline`, on a URL where the change can be tested. Copy prompt is now Prompt to measure, which says what it is for.
- A done audit of the extension with errors or warnings has a Prompt to fix button too, with the errors and warnings of every snippet, the errors first, under the title of each snippet and the id of its step, checked with `--workflow audit` before and after the change.

### Changed
- The Copy prompt button of the snippet pages is Copy prompt to measure, like Prompt to measure in the extension: it runs the snippet with the CLI and reports, while fixing what a result found takes the data only the extension has, in its Prompt to fix. The section of the home page and the README that describes it is at `#copy-prompt-to-measure`.

### Fixed
- A result opened from the audit of the extension shows at its top, instead of as far down as the audit was, and ← Audit comes back to the audit where it was.

---

## [2.2.0] — 2026-10-26

Two changes break code or agents that read a result, both listed first under Changed: the recommendations of Cache-Strategy-Analysis carry no emoji, so their priority is their order, and INP, Interactions and Input-Latency-Breakdown return `tracking` instead of `error` before any interaction. The results read with labels and units in the extension, at version 0.3.0, in the reports of the CLI and in the visualizer of the site, from one shared view in `snippets/_view/`.

### Added
- The CLI reaches version 1.6.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): a budget for every metric it measures, the budgets with their verdicts in every report, and the details of each result with the labels and units of the extension in the human and markdown reports.
- The audit table of the extension opens on the snippets with errors or warnings, with the number of the others and a link to show them. Errors, Errors and warnings, and All change the rows it shows, each with its count; the panel remembers the choice, and Copy JSON and Download JSON keep every snippet.
- The extension shows each result with readable labels and units: `totalBlockingUntilMs 532` reads "Rendering blocked until 532 ms", `sizeBytes 17625` reads "Size 17.2 KB", and the table of a snippet has its own title instead of "Items". The labels, formats and order come from `snippets/_view/`, a module meant for the extension, the reports of the CLI and the visualizer of the site; a field without an entry takes its unit from the suffix of its key (`Ms`, `Bytes`, `Percent`, `Count`) and its label from the key in words. Find-render-blocking-resources is the first snippet with its own entries.
- The extension shows no value of a result as JSON: a distribution reads as a line (`async 82 · defer 3`, without the zeros), the phases of TTFB-Sub-Parts, LCP-Subparts, INP and Event-Processing-Time are a chart on the scale of the thresholds of the metric with a row per phase and the slowest one marked, a list of objects is a folded table, the object of an element a nested list of its fields, a boolean Yes or No (a mark in a table), and a URL its file name with the whole URL as its title. The issues of a row are no longer a column, since the Issues section lists them.
- The tables of the extension fit a panel 1,000 px wide with the list open: a column with the same value in every row is a line above the table (`Host 127.0.0.1 · First party Yes`), two or more columns of booleans are one column of marks (`LCP · in viewport · srcset`), a short name that is the file of the URL is one column with the URL as its title, a width and a height are one column of their size (`1,200×900`), headers wrap between their words, and a table inside a cell wraps its values. A count stays in its label (`Source count`), and a `Px` suffix reads as px.
- An issue about one row of the table of a result, such as an image of Image-Element-Audit, leads to that row in the extension: it scrolls into view, marked and focused. Each row shows its issues as dots of their severity at the start of its first cell. The view of `snippets/_view/` gives each issue with a `target` the index of the row that has that URL, selector or name in one of its fields.
- A resource in a result of the extension, such as a stylesheet of Find-render-blocking-resources, has two actions on hover or focus: Open in Sources, and Copy URL to paste it in the filter of Network, since DevTools lets no extension open Network on a request.
- The extension shows the recommendations of a result as a numbered list, and a snippet that records, such as INP before any interaction, says what to do in the panel ("Nothing recorded yet. Use the page, then read the result.") instead of the message for the console ("call getINP() again"), which the JSON keeps. The details of Input-Latency-Breakdown no longer repeat its rows.
- The visualizer of the site reads an audit through the same view as the extension: the table has its title and every column instead of the first five keys, with labels and units, the constant columns in a line above it, the booleans as marks and a URL as its file; the details read as phrases and labelled fields, and the recommendations as a numbered list. An issue about a row links to it, and the row shows its issues as dots of their severity.

### Changed
- `recommendations` is part of the return contract (`snippets/SCHEMA.md`): a list of next steps in plain text, the most important first. Cache-Strategy-Analysis, the snippet that returns it, drops the 🔴, 🟡 and ℹ️ that stood for their priority and orders them by it instead; the console keeps the marks. Code or agents that read the priority from the emoji need to read the order.
- INP (`getINP()` and `getINPDetails()`), Interactions and Input-Latency-Breakdown return `status: "tracking"` with a `message` and their `getDataFn` before any interaction, instead of `status: "error"`: nothing failed, someone has to use the page first. Code or agents that retried on `error` need to retry on `tracking`. The extension shows that state as information, not as a warning.

### Fixed
- The visualizer of the site shows a result of Script-Loading as an audit, with its scripts and issues. Its rating took it to the view of a metric, which has no value to show and read "undefined".
- A long CSS selector in a table of the extension wraps like a long URL, instead of widening the table until it scrolls sideways (DOM-Size-and-Depth on a large page).
- Critical-CSS-Detection leaves out the `<link rel="stylesheet">` without `href` or with `disabled`, which load nothing. It counted them as render-blocking stylesheets with no name, 0 bytes and 0 rules, which inflated `renderBlockingCount`, and on a page with only such links reported "No critical CSS inlined".

---

## [2.1.0] — 2026-10-25

One change breaks code or agents that read a result: `getINPDetails()` of INP returns a result object instead of an array, so they need to read `items`. It is listed first under Changed. Issues gain a stable `code`, and `target` when there is one issue per thing.

### Added
- Issues carry a `code`, kebab-case and stable across runs and versions, so a comparison pairs the issues of two runs without reading their message, and a `target` with the URL, selector or name of what the issue is about when there is one issue per thing, such as an image or a CSS property. `snippets/SCHEMA.md` lists the codes of each snippet under Issue codes, and `cli/tests/unit/issue-codes.test.js` fails when the source and the table differ. Every snippet that returns issues carries its codes, and the contract fails on an issue without one.
- `npm run eval:mcp`: the same question about a local page with a known answer, asked to an agent with the webperf MCP server, with Chrome DevTools MCP and the webperf skills, and with Chrome DevTools MCP alone, graded on the diagnosis and measured in tokens, turns and time. It runs by hand, not in CI.
- The CLI reaches version 1.5.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): `--baseline` pairs the errors of a snippet by their code and target, and the MCP server gives the issue codes of each snippet in its schema resource.
- The CLI reaches version 1.4.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): `--baseline` compares a page, or a matrix combination by combination, with the `--json` output of an earlier run, with a threshold per metric, the new and fixed errors, warnings when the conditions differ, and `--fail-on-regression` to exit with `1` on a regression. The JSON output carries the conditions of each measurement in `conditions`.
- The CLI reaches version 1.3.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): `--runs` measures a page several times and reports the median run, and `--matrix` measures several pages on several devices and in several variants, such as with and without the consent cookie, from one JSON file, with a table of the medians.
- The CLI reaches version 1.2.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): `--header` for pages behind an access proxy, sent only to the origin of the measured URL, `--cpu` and `--network` for CPU and network throttling with the presets of DevTools, and `--own-domains` for the domains of the site that count as first party.
- A Claude Code plugin, `webperf`, in a marketplace of this repository (`.claude-plugin/marketplace.json`). It starts the MCP server of the CLI with `npx -y webperf-snippets@1 mcp`, pinned to the major version, and installs with `/plugin install webperf --marketplace nucliweb/webperf-snippets`.
- `npm run smoke:cli-package`: packs the CLI as the publish workflow does, installs it in an empty folder and checks its MCP server without Chromium and after `npx playwright install chromium`. It runs by hand before a release of the CLI.
- LCP-Subparts splits the Resource Load Time into the wait for the server and the download of the resource, in `details.subParts.resourceLoadTime.waiting` and `.download`, from its Resource Timing entry. When the wait is the larger part of the slowest phase, the console recommends the server, CDN and cache instead of compressing the image. The split is missing when another origin hides its timing (no `Timing-Allow-Origin`).

### Changed
- `getINPDetails()` of INP returns a result object, `{ script, status, count, items }`, like the other functions the snippets expose, instead of an array. `items` holds the 15 slowest interactions as plain data, with the target as a CSS selector instead of the DOM element. Code or agents that read the array need to read `items`.
- The extension, at version 0.2.0: the audit comparison pairs issues by their code and target, whatever their messages say, and an issue whose severity moves is listed as changed, with both severities, instead of new and resolved. An audit saved before the codes pairs by message as before. The downloaded report carries the `code` and `target` of each issue.
- The code in the first column of a table, such as an option of the CLI or a property, stays on one line. A table wider than the content column scrolls sideways inside its own box.
- CI skips the build and the end-to-end tests on its own when a pull request only changes documentation, instead of waiting for the `skip-e2e` label. Opening a pull request with the label fired two runs and cancelled one, which showed as a failed check.
- Examples, CLI commands, the `OWN_DOMAINS` hint of the snippets and the test data use the domains reserved for documentation (`example.com`, `example.net`, `example.org`) instead of real sites. `scripts/example-domains.test.js`, in `npm run test:site`, fails when a real site comes back as an example.

### Fixed
- The generated skills run in the conversation of the agent, not in a forked context (`context: fork`): a forked skill runs in a subagent that does not get the conversation, so it did not know the URL or the open page and answered that it had no page to measure.
- INP, Interactions and Input-Latency-Breakdown measure the phases over the whole interaction, not over one of its events. A slow click handler was reported as `pointerup`, with 0 ms of processing and the presentation as the bottleneck; it is reported as `click`, with the processing as the bottleneck. An interaction whose entries arrive in separate observer callbacks counts once.
- Interactions and Input-Latency-Breakdown return `unsupported` in browsers without Event Timing.
- Script-Loading lists a `nomodule` script with the strategy `nomodule`, never as blocking: browsers with modules never fetch it.
- Inline-Script-Info-and-Size classifies framework data payloads (JSON types, hydration ids such as `__NEXT_DATA__`, `self.__next_f.push(...)`) before looking for patterns, and counts analytics only from a call or definition such as `gtag(...)` or `dataLayer.push(...)`. A data payload that contained the word "gtag" was labelled analytics. Adds `isDataPayload` and `details.dataPayloadCount`.
- LCP-Image-Entropy divides by the displayed area of the image, capped at its natural area, as Chrome does. It divided by the natural area, so a large image shown small was flagged as low entropy while Chrome took it as the LCP. Adds `displayedWidth` and `displayedHeight`.
- CLS counts the shifts that the observer has not delivered when the page is hidden. It called `takeRecords()` and dropped the records, so a shift right before the page was hidden was missing from the final value and from `getCLS()`.
- LCP-Subparts splits the LCP as web-vitals does. It took the first Resource Timing entry for the URL of the LCP resource, so an image downloaded earlier with `fetch()` gave the phases of that earlier request; it takes the last request that started before the render. The end of the download is capped at the LCP, so a video that keeps downloading after its first frame paints no longer gives phases that add up to more than the LCP. An e2e test compares LCP, LCP-Subparts and CLS with the attribution build of web-vitals on the same page.

---

## [2.0.1] — 2026-10-16

### Fixed
- The scripts of the skills return their result object again, which those of 2.0.0 did not. The minifier dropped the final `return { script, status, ... }` of 53 of the 56 scripts, so `evaluate_script` gave the agent `undefined`. `npm run test:skills` checks that every built script keeps the result objects of its source.

### Changed
- The footer gives the version, the license and the author, and links GitHub, the npm package, the changelog and `llms.txt`. `llms.txt` and `llms-full.txt` give the version in their header.

---

## [2.0.0] — 2026-10-15

A major version: several snippets return different fields or values (listed under Changed), so code or agents that read their results need to review them, and the site lives at a new domain.

### Changed
- The site is served at https://webperf-snippets.net, and so are its metadata, the Markdown pages, `llms.txt`, the agent prompts, the extension, the CLI and the snippet headers. The previous domain redirects to it with a 308.
- The home page leads with the paths for AI agents (the CLI, the Copy prompt and the skills) and keeps DevTools as the path for the browser.
- Each page has its own description and its own Open Graph and Twitter tags, read from its MDX, instead of those of the home page.
- The site runs on Nextra 4 and the Next.js App Router with React 19. The pages live in `content/`, the navigation of each directory in `_meta.js`, and the layout in `app/layout.jsx`.
- Search uses Pagefind, indexed at build time over the 61 pages, code included.
- The sitemap and `robots.txt` come from `app/sitemap.js` and `app/robots.js` instead of `next-sitemap`, with the same 61 URLs.
- Links to other sites carry the hidden label "(opens in a new tab)" for screen readers. The "Copy page" button and the previous and next links at the foot of a page do not exist; the sidebar and the search cover the navigation.
- The text of the pages and the headings use typographic quotes, a convention of Nextra 4.
- The snippet pages follow the docs template of `CONTRIBUTING.md`.
- The helpers several snippets share (`formatBytes`, `getRootDomain`, first-party detection) are one block marked with `// @shared`, and `check:consistency` fails when a copy differs. First-party detection compares root domains in every snippet, `getRootDomain` treats an IP address as its own root, and `formatBytes` prints `-` for an unknown size.
- The nine snippets that returned every item they found cap `items` at 50, most relevant first.
- `Cache-Strategy-Analysis` reports uncompressed text and duplicate requests, which need no headers, as anti-patterns on any origin, says how much of the page it could analyze (`details.headerCoveragePercent`), and leaves the cache efficiency score `null` when no header was readable.
- `Resource-Hints-Validation` lists each unused hint in `items`, and a preload for a viewport that does not match is no longer counted as unused.
- `Image-Element-Audit` audits the image the browser reports as the LCP element, and none when the LCP is text, a CSS background or a video.
- `TTFB-Sub-Parts`, `CSS-Media-Queries-Analysis`, `Webfont-Usage-Analyzer`, `LCP-Video-Candidate`, `LCP-Image-Entropy`, `SVG-Embedded-Bitmap-Analysis`, `Video-Element-Audit` and `Prefetch-Resource-Validation` change their results, `LCP`, `LCP-Subparts` and `LCP-Trail` give the LCP element a selector that matches only that element, and the snippets that read Resource Timing leave out the requests other snippets make. The details are under 0.5.0 in [`cli/CHANGELOG.md`](cli/CHANGELOG.md).

### Added
- A "Copy prompt" bar above each snippet, with a sentence that says what it is for, also presented on the home page and the CLI page. It copies a prompt that asks an AI agent to run that snippet with the pinned `webperf-snippets` CLI and report the result, instead of rewriting the snippet or estimating it. The prompt lists the snippets the page links, to name the next one to run. Tracking snippets include an interaction script, `Back-Forward-Cache` says that the result is partial, and the Fetch-XHR-Timeline overrides, the Long-Animation-Frames helpers and `Network-Bandwidth-Connection-Quality` have no button.
- Seven snippets: `Compression-Audit`, `Server-Timing-Early-Hints`, `Speculation-Rules-Inspector`, `Webfont-Usage-Analyzer`, `Oversized-Images`, `DOM-Size-and-Depth` and `Third-Party-Impact-by-Domain`, which ranks third parties by render-blocking, main-thread time in long animation frames and transfer size. The collection now has 56 snippets.
- Twelve interactive demos, 17 in total: TTFB sub-parts, LCP sub-parts, layout shifts and CLS, the INP phases, long animation frames, back/forward cache blockers, scroll frame times, input latency by event type, `fetchpriority` and the order of a load, LCP candidates, what `content-visibility: auto` skips, and the ranking of third parties. They share a look, keyboard and screen reader support, and reduced motion handling, documented in `public/demos/README.md`.
- A "Which snippet should I use?" guide, linked from the home page and from the TTFB sections.
- Browser support as a badge and a table on the snippet pages, generated from MDN browser-compat-data with the `browserSupport` and `browserSupportReported` frontmatter. The build fails when a key does not exist.
- Own SVG diagrams, `Flow` and `Sequence`, drawn with the theme colors in `components/diagrams`. They replace the Mermaid diagrams of the pages.
- Icons drawn at render time instead of emojis in pages, callouts, diagrams, demos and the visualizer. The MDX source keeps the emoji, and `check:emoji` runs in CI and in the pre-commit hook.
- `snippets/SCHEMA.md`, the return-value contract of every snippet, enforced by an end-to-end test.
- `corsLimitedAnalysis` in the result of the snippets whose analysis is partial because cross-origin data is hidden.
- `OWN_DOMAINS` at the top of the first-party snippets (`First-And-Third-Party-Script-Info`, `First-And-Third-Party-Script-Timings`, `Script-Loading`, `TTFB-Resources`, `Cache-Strategy-Analysis` and `Fonts-Preloaded-Loaded-and-used-above-the-fold`) to count a site's own CDN on another root domain as first party.
- The CLI reaches version 1.0.0 (see [`cli/CHANGELOG.md`](cli/CHANGELOG.md)): `audit`, `loading` and `interaction` workflows, CrUX field data, `--storage-state` for pages behind a login, `--report-to` and decision-tree follow-ups for LCP and CLS.
- GitHub Action at `.github/actions/webperf-snippets` that runs the CLI with LCP and CLS budgets and writes the report to the job summary.
- A `skip-e2e` label that skips the build and the end-to-end tests on documentation-only pull requests.
- A Markdown version of every page at its path with `.md` (`/CoreWebVitals/LCP.md`), declared with `<link rel="alternate" type="text/markdown">`. `llms.txt` links each page to it and lists the guides.
- A `SoftwareSourceCode` JSON-LD for each snippet of a page, with its language, runtime, license and source file.
- WebMCP tools registered on `document.modelContext`, with `navigator.modelContext` as the fallback for earlier Chromium versions. Their registry is generated from the content and covers every snippet, and `get_snippet_prompt` returns the prompt to run a snippet on any URL with the CLI.
- A Chrome DevTools extension, in beta at version 0.1.1: a panel that runs the snippets on the inspected page, an audit with the steps of the CLI `audit` workflow that compares the result with the previous audit of the page, and a page on the site to download it. A tag `extension-v*` publishes its zip as a prerelease.
- Google Analytics events when a snippet or its prompt is copied (`copy_snippet`, `copy_prompt`) and when the extension is downloaded (`download_extension`).
- `npm run eval:prompts`: an agent runs the Copy prompt on local pages and is graded from its transcript. A workflow runs it on demand and on the pull requests that change the prompt.
- `npm run check:built-snippets` fails after a build when a page shows a snippet different from its source file. CI runs it.

### Fixed
- The `BreadcrumbList` and `Article` JSON-LD schemas appear in the HTML of the snippet and category pages. They were mounted inside `next/head`, which does not render components, so no page carried them. Error pages carry none.
- `LCP-Image-Entropy`, `LCP-Subparts`, `LCP-Trail` and `LCP-Video-Candidate` return `status: "unsupported"` in a browser without LCP entries, instead of an empty result.
- `First-And-Third-Party-Script-Timings` reports the DNS, connection, request and response phases of a cross-origin script without `Timing-Allow-Origin` as `null`, instead of numbers computed against zero.
- The demo animations start their clock on the first frame, so the progress does not stay at zero inside an iframe.

### Security
- The site runs on Next.js 16, which resolves the `next` and `postcss` advisories reported by `npm audit`. `dev` and `build` use webpack (`--webpack`) for the `?raw` snippet imports.
- Nextra 4 and the removal of `next-sitemap` clear the critical advisory and most of the high ones. `npm audit --omit=dev` still reports 7 (6 high, 1 moderate) in the dependencies of Nextra itself (`fast-glob`, `micromatch`, `braces`, `@xmldom/xmldom`), none critical.

---

## [1.3.0] — 2026-09-29

### Added
- Snippets: Cache Strategy Analysis, Forced Synchronous Layout detector, and the Fetch & XHR Timeline DevTools Override (inject and read). The collection now has 49 snippets.
- Snippet result Visualizer page: paste the object a snippet returns and get a formatted report, useful on sites that block extended console output.
- `webperf-snippets` CLI, published to npm. It runs the snippets headlessly with Playwright. See [`cli/CHANGELOG.md`](cli/CHANGELOG.md).
- Interactive demos embedded in the documentation: forced synchronous layout, long tasks, resource hints (preconnect), script loading and render-blocking resources. The embed contract (`demoHeight` message, theme sync, self-contained page) is documented in `public/demos/README.md`.
- `llms.txt` and `llms-full.txt` for AI agents.
- `BreadcrumbList` and `Article` JSON-LD schemas on every page.
- Gemini CLI and Antigravity output formats for the generated skills (`dist/gemini`, `dist/antigravity`).
- `eslint.config.mjs` (ESLint v10 flat config) and the `lint`, `lint:fix` and `validate` scripts.
- `check:consistency`, run in CI and in the pre-commit hook. It validates source-to-page parity, navigation entries and the published snippet counts of every category.
- `generate-skills:check` in CI, so `skills/`, `dist/` and `.claude/skills/` cannot drift from the snippets.
- `CONTRIBUTING.md` contributor guide and this changelog.
- Security headers in `next.config.js`: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.
- End-to-end tests for the snippet logic (`cli/tests/e2e`).

### Changed
- CLS is the largest session window (shifts less than 1 s apart, within 5 s), not the sum of all shifts. Applies to `CLS` and `Layout-Shift-Loading-and-Interaction`.
- INP picks the p98 index from `performance.interactionCount` when the browser provides it.
- `TTFB`, `FCP` and `Event-Processing-Time` measure from `activationStart` on prerendered pages.
- `TTFB-Resources` reports the wait between the request and the first byte (`responseStart - requestStart`) and counts resources whose timing is hidden in `details.corsRestrictedCount`.
- `Back-Forward-Cache` reports only what can be verified: the `NotRestoredReasons` tree (including embedded frames), a `window.onunload` handler and `Cache-Control: no-store`. `details.eligibility` is now `blocked`, `likely-blocked` or `no-blockers-detected`, replacing `potentially-eligible` and `likely-eligible`. Consumers of that field need to update.
- `Script-Loading` and `First-And-Third-Party-Script-Info` return `sizeKnown` per item and `details.sizeUnknownCount` for cross-origin scripts without `Timing-Allow-Origin`.
- `Service-Worker-Analysis` reports an unknown source instead of counting opaque resources as cache hits.
- `Event-Processing-Time` returns `status: "tracking"` before the load event.
- Snippets collect entries with a buffered observer in the value they return to agents.
- Logo in `theme.config.jsx` uses `maxWidth` instead of a fixed `width`.
- `CONTRIBUTING.md` documents the current page template, and the interaction (9) and loading (29) snippet counts are corrected in the README and `SKILLS.md`.

### Fixed
- `LCP-Video-Candidate`, `LCP-Trail`, `LCP-Image-Entropy`, `LongTask`, `Layout-Shift-Loading-and-Interaction` and `Fetch-XHR-Timeline-read` read entries that Chrome only exposes to a `PerformanceObserver`, so they returned nothing.
- `CLS`, `INP`, `LCP`, `LongTask` and `Layout-Shift-Loading-and-Interaction` return `status: "unsupported"` on browsers without the entry type, instead of a false "good".
- `INP`: a negative presentation delay crashed the console output, and an unfilled `${color}` in a style string.
- `Long-Animation-Frames` correlates interactions from 16 ms instead of 104 ms.
- `TTFB-Sub-Parts` reported a negative TCP time on plain HTTP and reused connections.
- `SVG-Embedded-Bitmap-Analysis` labelled opaque cross-origin SVGs as cached.
- `LCP-Video-Candidate` source detection and first-frame handling, a duplicate `printLCP` call in `LCP`, an empty Performance API buffer in `Cache-Strategy-Analysis`, and position objects in `Find-Above-The-Fold-Lazy-Loaded-Images` results.
- 14 Loading pages missing from the sidebar, a duplicate `const p75` in `Interactions`, and DOM globals in the ESLint config.
- Broken or obsolete links in the documentation, and absolute paths in `docs/RELEASING.md`.

### Removed
- The `next-cloudinary` and `vercel` dependencies. The home page video uses a native `<video>` element.
- Unused Claude GitHub workflows.

### Security
- Production dependency vulnerabilities go from 55 to 8. The remaining ones need the Next.js and Nextra major upgrades.

---

## [1.2.0] — 2026-03-18

### Added
- AI Agent Skills section in the introduction page
- `npm run install-from-release` script for installing skills from GitHub Releases

### Fixed
- Update Node to 22 and sync `package-lock.json` for CI

### Changed
- Reduce context duplication in WebPerf skills (−16.6% lines)

---

## [1.1.0] — 2026-03-17

### Added
- Minified skill scripts with console output stripped at build time
- Structured return values for all snippets (enables Agent Skill consumption)
- Progressive disclosure for skills (L2/L3 content split)
- `context: fork` added to all webperf skills
- External distribution via `dist/` directory with readable scripts
- GitHub Release workflow and remote skill installer

### Fixed
- Critical CSS Detection: use `renderBlockingStatus` to avoid false positives
- Sync `.claude/skills/` cleanly without preserving stale subdirectories
- Correct bugs and inconsistencies in Core Web Vitals snippets

### Changed
- Skills reorganized for agent-first consumption

---

## [1.0.0] — 2026-03-04

### Added
- Agent Skills system with `generate-skills.js` build script
- Intelligent workflows and decision trees for autonomous performance analysis
- Local skill installation via `npm run install-skills`
- Global skill installation via `npm run install-global`
- WebMCP support to expose snippets as structured tools for AI agents
- Lazy-load `CldVideoPlayer` on click to avoid loading video player on every page
- `snippets-registry` dynamic import chunk for easier identification

### Fixed
- Set intrinsic width/height on hero image to prevent CLS

---

[Unreleased]: https://github.com/nucliweb/webperf-snippets/compare/v2.9.0...HEAD
[2.9.0]: https://github.com/nucliweb/webperf-snippets/compare/v2.8.0...v2.9.0
[2.8.0]: https://github.com/nucliweb/webperf-snippets/compare/v2.7.0...v2.8.0
[2.7.0]: https://github.com/nucliweb/webperf-snippets/compare/v2.6.3...v2.7.0
[2.6.3]: https://github.com/nucliweb/webperf-snippets/compare/v2.6.2...v2.6.3
[2.6.2]: https://github.com/nucliweb/webperf-snippets/compare/v2.6.1...v2.6.2
[2.6.1]: https://github.com/nucliweb/webperf-snippets/compare/v2.6.0...v2.6.1
[2.6.0]: https://github.com/nucliweb/webperf-snippets/compare/v2.5.1...v2.6.0
[2.5.1]: https://github.com/nucliweb/webperf-snippets/compare/v2.5.0...v2.5.1
[2.5.0]: https://github.com/nucliweb/webperf-snippets/compare/v2.4.2...v2.5.0
[2.4.2]: https://github.com/nucliweb/webperf-snippets/compare/v2.4.1...v2.4.2
[2.4.1]: https://github.com/nucliweb/webperf-snippets/compare/v2.4.0...v2.4.1
[2.4.0]: https://github.com/nucliweb/webperf-snippets/compare/v2.3.0...v2.4.0
[2.3.0]: https://github.com/nucliweb/webperf-snippets/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/nucliweb/webperf-snippets/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/nucliweb/webperf-snippets/compare/v2.0.1...v2.1.0
[2.0.1]: https://github.com/nucliweb/webperf-snippets/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/nucliweb/webperf-snippets/compare/v1.3.0...v2.0.0
[1.3.0]: https://github.com/nucliweb/webperf-snippets/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/nucliweb/webperf-snippets/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/nucliweb/webperf-snippets/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/nucliweb/webperf-snippets/releases/tag/v1.0.0
