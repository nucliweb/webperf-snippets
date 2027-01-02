# Changelog

All notable changes to the `webperf-snippets` CLI are documented here.

Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The CLI is versioned and published independently from the snippets collection, with `cli-v*` tags. See the [root changelog](../CHANGELOG.md) for the rest of the project.

---

## [Unreleased]

### Fixed
- The MCP server launches Chromium again when it crashes or stops answering. Every later `open_page` failed until the server restarted, and a Chromium that froze with a page open could hold up the calls behind it for ever, since closing the page never ended. The pages open in the lost Chromium are closed, and a call to one of them says why.
- `read_results` of the MCP server ends at the time limit of the other calls when the page or Chromium stops answering, where it waited for ever, and says that the page was closed when Chromium crashes during the read, where it failed with an output validation error.

## [1.22.1] — 2027-01-01

The MCP server closes what a cancelled, failed or timed out `open_page` leaves behind, and a Chromium that stops answering no longer holds up the calls that wait for their turn.

### Fixed
- `open_page` of the MCP server ends when the client cancels it or its time limit comes while Chromium starts or opens the page. It waited for Chromium, which held up the calls behind it, and a cancelled page could keep one of the 3 places until it had been 10 minutes without use. A page that fails to open no longer leaves its browser context open, and a client that leaves while Chromium fails to start no longer causes an unhandled rejection.

## [1.22.0] — 2026-12-27

It ships the snippets of the collection 2.10.0, whose image checks explain why the browser downloaded each file, and it records whether a page was measured with a saved storage state. The `audit` workflow detects redirects within the origin and no longer fails pages for low-priority preloads and compressed CSS that are fine.

### Added
- Image-Element-Audit and Oversized-Images, of the collection 2.10.0, check `srcset`, `sizes`, `<picture>` and image preloads. Some of their issues are errors, `srcset-invalid-descriptor`, `srcset-mixed-descriptors`, `sizes-invalid-length` and `picture-type-mismatch`, so an `audit` that exited with 0 can exit with 1 on a page with that markup.
- The `audit` workflow runs Client-Side-Redirect-Detection as its `redirects` step, after `ttfb`: a URL that the server redirects within its origin reports `server-redirects` (warning), and one that redirects with JavaScript reports `same-origin-navigation` (info). A redirect to another origin, such as `http` to `https`, stays out of sight of the page.
- `conditions` says `storageState: true` when the page was loaded with `--storage-state`, or with the state of its variant in a matrix, never its path or its content, and `--baseline` warns when only one side has it: a page with a consent or a session can load other files. A baseline of an earlier CLI does not record it, and the warning says so.

### Changed
- Image-Element-Audit, of the collection 2.10.0, no longer reports `lcp-not-decoding-sync`, and `lcp-not-preloaded` is info when the LCP image is in the HTML.

### Fixed
- Resource-Hints and Resource-Hints-Validation, of the collection 2.10.0, report an image preload whose file no element shows, which they counted as used, and leave out a preload whose `media` does not match the viewport.
- The `audit` workflow failed pages for two things that are not errors: a preload with `fetchpriority="low"` of a file the page does not wait for, such as an `async` script, and render-blocking CSS above 14 KB uncompressed that is below it compressed. A page with them has fewer errors than before, and `low-priority-loaded-early` is gone, which `--baseline` sees as fixed; the exit code with the default `--fail-on` can go from 1 to 0.

## [1.21.0] — 2026-12-04

With `--baseline`, the human and markdown reports open with the verdict of the comparison, so the comment of a pull request says in its first line whether the page got slower, and the tests of the CLI check CSS-Complexity against css-analyzer 10.

### Added
- With `--baseline`, the human and markdown reports open with the verdict of the comparison under their title, so a pull request comment says at once whether the page got slower: the metrics that regressed and the new errors (`❌ Regressed against https://example.com: LCP ▲ +380ms (+18%), 1 new error`); without them, the metrics inconclusive for the worse and what to do; otherwise `No regressions`, with what improved. In a matrix, each combination opens with its own. The JSON output does not change.

### Changed
- The CLI checks CSS-Complexity against `@projectwallace/css-analyzer` 10.1.0, whose `analyze()` takes the collectors to run and gives the size of all the embedded content, not of each type. Its counts of every fixture and selector of the tests are the ones of 9.9.9. It leaves out the selectors of `@scope` and `@supports selector()` preludes and the `data:` URLs of `@import`, which CSS-Complexity never counted.

## [1.20.0] — 2026-11-26

It measures each page with its preconnects, in a persistent profile of its own, and ships the snippets of the collection 2.9.0: Resource-Hints judges each preconnect by the credentials mode of its requests and by whether its connection was reused, reads the hints of the `Link` header and suggests only the preconnects that help, and Resource-Hints-Validation reads the `Link` header too.

### Changed
- A run measures the page with its preconnects, as a visitor's browser does. Chromium ignores `<link rel="preconnect">` in a private profile, the one the CLI measured in, so every page loaded as if it had none. Each run opens Chromium with a new, empty persistent profile of its own, removed when the run ends, and `--storage-state` is applied to it. A page with preconnects can measure faster than in earlier versions; `conditions.browser.profile` is `persistent`, and `--baseline` warns when the baseline was measured in a private profile. The headless shell ignores preconnects in any profile. `run_snippet` and `run_workflow` of the MCP server measure the same way; the pages it opens with `open_page` still use a private profile.

### Added
- Resource-Hints, of the collection 2.9.0, reads the hints of the `Link` response header of the document besides those of the HTML, and says whether each preconnect saved a connection: `preconnect-not-reused` (warning) when the first request of its credentials mode opened a new connection, and `preconnect-crossorigin-only` (warning) when requests with credentials have only a `crossorigin` preconnect. A hint declared twice gets `duplicate-hint` (info), and `header-hints-unavailable` (info) says when the header could not be read; Resource-Hints-Validation reads the header too. A page with them has warnings it did not have, which `--fail-on warning` and `--baseline` see as new; the exit code with the default `--fail-on` does not change.

### Fixed
- Resource-Hints, of the collection 2.9.0, matches each preconnect with the requests of its credentials mode: a preconnect counted as used when only requests of the other mode went to its origin, and `preconnect-no-crossorigin` warned of a preconnect whose `crossorigin` twin was there. It is one warning per origin, so a page can have fewer warnings than before. `missingPreconnects` keeps the origins requested before the LCP, within a budget of 4 connections, where it listed every third-party origin with two requests or more.

## [1.19.0] — 2026-11-19

It ships the snippets of the collection 2.8.0: Script-Loading gives the network priority of each script and warns of the third-party scripts that download at high priority without blocking the parser, and Validate-Preload-Async-Defer-Scripts follows what Chrome does with a preload. The human report shows the `fetchpriority` attribute of a script as it is written.

### Added
- Script-Loading, of the collection 2.8.0, gives each script its network priority in `priority`, with its `fetchpriority` attribute, and counts them in `details.byPriority`. It warns with `third-party-module-high-priority` of a third-party module script fetched at high priority, and with `non-blocking-high-priority` of `fetchpriority="high"` on a third-party `async` or `defer` script, one warning per script with its URL in `target`. A page with them has warnings it did not have, which `--fail-on warning` and `--baseline` see as new; the exit code with the default `--fail-on` does not change.
- The human report shows the `fetchpriority` attribute of a script as it is written, `fetchpriority="low"`, beside its priority, where a row read `low  low`.

### Fixed
- Validate-Preload-Async-Defer-Scripts, of the collection 2.8.0, takes a preloaded `async` or `defer` script as mitigated only when the preload has `fetchpriority="low"`: on the `<script>` only, Chrome still downloads it at high priority. A page with `fetchpriority="low"` on the `<script>` only gets the error `async-defer-preload`, so a run of the snippet exits with `1` where it exited with `0`. `module-preload` is given only when the `crossorigin` of the preload does not match the module's, the case where the module downloads the file twice, and an `async` module with a preload gets it instead of `async-defer-preload`, a warning instead of an error.

## [1.18.0] — 2026-11-18

The CLI says what it does: `--list` prints every workflow and snippet without opening a browser, a line on the terminal shows the stage and the time of the run, and an option that does not exist names the one it may have meant. The overview counts apart the snippets that measured nothing, in `notMeasured`. It ships the snippets of the collection 2.7.0, in which an LCP or FCP of a page hidden before it painted is not measured and does not make the CLI exit with `1`.

### Added
- The `overview` of `--json` and of the MCP tools carries `notMeasured`: the snippets that measured nothing, because the browser does not support them, they track interactions and recorded none, or the run skipped them. They counted as snippets with nothing to fix. The overview line of the human and markdown reports adds them when there are some. The exit code does not change.
- On a terminal, the CLI shows what the run is doing while it measures, on one line that it rewrites: the stage (Chromium opens, the page loads, the snippets run) and the time the run has taken, and with `--runs` or `--matrix` which run it is and about how long is left, from the runs that ended. The line goes away before the report. It only shows when stderr is a terminal, so a pipe, a file and the log of a CI job get what they got: nothing for one run, and a line for each run of several.
- `--list` prints every name `--workflow` and `--snippet` take, without a URL and without opening a browser: the workflows with their title, and the snippets under their category with their title and short names. `--list --json` gives `{ "workflows", "snippets" }`, each snippet as the `list_snippets` tool of the MCP server describes it.
- An option or a workflow that does not exist names the one it may have meant: `Unknown option --wrkflow. Did you mean --workflow?`. The message of an unknown snippet points to `--list`.
- `--no-color` gives the report without colors, as the `NO_COLOR` environment variable does.

### Changed
- The CLI checks CSS-Complexity against `@projectwallace/css-analyzer` 9.9.9, which counts nested pseudo-classes once. It was pinned to 9.9.5, the last version that counted them twice, as the snippet did.
- The report on a terminal fits its width: the selector of an element, the rows of an audit and the page names of a matrix table are cut with an ellipsis where they wrapped and broke the columns. A pipe and a file get every text whole.
- Where the report is not written to a terminal, in a pipe, a file or the log of a CI job, the ratings are plain characters and not emoji: `✓` good, `⚠` needs improvement and `✗` poor. `--markdown` and `--json` do not change.
- The CLI loads Playwright when it opens the browser, not when it starts: `--help`, `--version` and a usage error answer about five times sooner, and work where Playwright is not installed. A measurement without Playwright says how to install it, in one line, where it ended in the stack of a module that was not found. The MCP server starts without loading it too, and its tools give the same message.

### Fixed
- LCP, LCP-Subparts, LCP-Trail, LCP-Video-Candidate and FCP, the snippets of the collection 2.7.0, give no time for a page hidden before it painted, as web-vitals does, with `hiddenBeforePaint: true` in the result. The overview counts it in `notMeasured`, the human and markdown reports show it as not measured with its reason, and it does not make the CLI exit with `1`; a budget of its metric still fails as not measured. A page that Playwright opens is in front, so a run of the CLI measures as before.
- Forced-Synchronous-Layout and INP, of the collection 2.7.0, name each element with a selector that matches only it. LCP-Video-Candidate reads the format of a poster from the transformation an image CDN is asked for, before the extension of the file. Content-Visibility gives `height` and `distanceFromViewport` as numbers of px, and leaves out the content the browser already skips.
- In the table of a matrix with a median that carries its coefficient of variation, each heading stays over its column: the cells got wider and the headings did not.

---

## [1.17.0] — 2026-11-15

A performance gate can compare a pull request with its base in one command and in the same moment of the machine: `--baseline` takes the URL of a page, a live baseline, and the runs of both pages alternate, so a machine that changes speed during the measurement moves both sides alike. A change that beats its threshold without the evidence of the runs is `inconclusive` instead of `unchanged`, `--max-runs` measures more runs only then, and `--fail-on-inconclusive` makes it fail. The fixes are in the reports, in the usage errors that used to pass in silence and in `--interact-script`.

### Added
- `--baseline` takes a URL as well as a file: a live baseline. With `--baseline https://example.com`, the CLI measures that page and the one of the command in the same run, under the same conditions (viewport, throttling, workflow or snippet, interactions, headers, wait), alternating their runs (baseline, current, baseline, current…) `--runs` times each, or once without it. A machine that slows down during the measurement, with a process in the background, then moves both pages alike, instead of only the one it was measuring when a file saved earlier is the baseline. The comparison, its thresholds, `--threshold`, `--fail-on-regression` and the reports work as with a file. The `baseline` of the JSON output names the URL and says `"live": true` instead of naming a file, the reports say `Compared with <url> (measured in this run, …)`, and the progress on stderr names the side of each run. A run that fails on one side is left out of that side, as with `--runs`. A live baseline compares one page: with `--matrix` it exits with `2`.
- `--max-runs <n>`, with a live baseline and `--runs`: when a metric is `inconclusive` for the worse after `--runs` runs a side, the CLI measures both pages up to `n` runs each (at most 9) and compares once more with every run. It decides twice at most, after `--runs` and after `--max-runs`, never after each added run. The report and the `extended` field of the `baseline` of the JSON output say after how many runs it measured more, and for which metrics. Without a live baseline, with `--runs` under 5, the runs the statistics need, or with an `n` that is not greater than `--runs`, it exits with `2`.
- `--fail-on-inconclusive`, with `--baseline`: exits with `1` when a metric is `inconclusive` for the worse, and names it on stderr with its p-value. An inconclusive improvement does not fail.

### Changed
- With five runs or more a side, a metric whose change beats its threshold, for the worse or for the better, while the runs give no evidence of it (p not under 0.05), is `inconclusive`, not `unchanged`: the runs can tell neither a change nor its absence. The reports add what to do, `inconclusive (no evidence: p = 0.35; measure again, or with more runs)`, the markdown report marks it with ❔, and the table of a matrix with a `?` after the change (`▲ +725ms?`). The exit code does not change unless `--fail-on-inconclusive`. The MCP server returns the same verdict in the comparison of `run_snippet` and `run_workflow`.

### Fixed
- The markdown report escapes the message of an error in the New errors and Fixed errors lists of `--baseline`, as it does in its Errors and warnings list and in its tables. They printed the message as it came, so GitHub dropped the `<head>` of `1 blocking script(s) in <head>` there, and a line break in a message could start a heading or another list item.
- The human and markdown reports say `not supported` and why for a snippet whose API the browser lacks, a result with the `unsupported` status. They printed it as a metric without a value: `undefined` as its value, and `· undefined` as its status in the markdown table.
- `--wait` with a value that is not a whole number of milliseconds, such as `--wait abc`, exits with `2` before the browser opens. It ran the snippets without any wait and said nothing, so a typo measured the page too early.
- `--json` with `--markdown` exits with `2`: it printed the markdown report, which a script that asked for JSON could not parse.
- Without a URL or `--matrix`, the usage goes to stderr, as every other usage error, and stdout stays empty for a pipe or a redirect. `--help` still prints it to stdout.
- A report of more than 64 KB reaches a pipe whole. The CLI exited right after writing it, without waiting for the pipe to take it, so `--json | jq`, a script that reads the output or a CI step that captures it got the first 64 KB and a JSON that does not parse; the `audit` workflow of a page with many images or scripts, or a matrix, is over that. To a file or a terminal it was whole. A reader that closes the pipe early, as `head` does, ends the run without an error.
- An unknown `--workflow` lists the workflows there are.
- The file of `--interact-script` is read and checked before the browser opens, and a wrong one exits with `2` and a message that names the file and the step, such as `step 2 (click) needs a "selector"`: a file that is not there or is not JSON, one without its `interactions` list or with none, an unknown action, a `click`, `hover` or `type` without its `selector`, a `type` without its `text`, and a `wait` without its `ms`. Each of them loaded the page first and ended in a stack trace with exit code `1`.
- A step of `--interact-script` waits 5 seconds for its element, not the 30 of Playwright, and when it fails the CLI names it in one line, without a stack trace: `Step 2 of the interactions (click "#buy") failed: page.click: Timeout 5000ms exceeded.` The `interactions` of `run_snippet` and `run_workflow` of the MCP server wait the same 5 seconds, as `interact` already did, and their error names the step.

---

## [1.16.0] — 2026-11-13

The CLI gives the same general audit as the DevTools extension, ready for a script, a hook, an agent or a CI: its JSON output and the answers of the MCP server start with the date of the measurement, the overview of the snippets with errors, warnings or nothing to fix, and every issue in one list, errors first; the human and markdown reports start with the overview, and the markdown one lists what to fix before its tables. `--fail-on` chooses which issues exit with `1`, and the README and the CLI page show how to audit a page from an npm script, a Claude Code hook and the MCP server.

### Added
- The JSON output says, before its `results`, when the page was measured and what the results found, as the JSON the audit of the DevTools extension exports: `date`, when the measurement started, in UTC; `overview`, how many snippets have errors, warnings only or nothing to fix; and `issues`, every issue of every result in one list, errors first, with its `code`, `severity`, the `id` of its step, the `path` of its snippet, its `message` and its `target`. With every workflow and with `--snippet`; with `--runs`, those of the run the report keeps; with `--matrix`, in each combination, and the matrix adds the `date` it started. The body of `--report-to` carries `overview` and `issues` too.
- The human and markdown reports start with the overview in one line when the results count issues, as those of the `audit` workflow do (`22 snippets: 5 with errors, 6 with warnings, 11 with nothing to fix`), and the markdown report lists the errors and warnings under Errors and warnings, errors first and up to 30, before its tables, so a pull request comment shows what to fix first.
- `--fail-on <error|warning|never>` decides which issues of the snippets make the command exit with `1`: `error`, the default and the behaviour until now, counts a snippet that failed and the errors of the steps; `warning` adds their warnings, for a CI that blocks them too; `never` counts none, for a hook or a script that only informs. The issues of a follow-up of the decision tree still only inform, and a budget that is exceeded, `--fail-on-regression` and a matrix combination whose every run fails keep exiting with `1`. A value it does not take exits with `2` before the browser opens. The GitHub Action of the repository takes it as its `fail-on` input.
- `run_snippet` and `run_workflow` of the MCP server answer with `date`, `overview` and `issues`, as the JSON of the CLI, whole even when the results come as summaries, and the run they keep, the baseline of a later one, has them too. The description of `run_workflow` names them, so an agent reads what to fix first.

### Fixed
- The markdown report escapes the `<` of the text from the page, in its lists and in the cells of its tables, and the `|` in the cells: GitHub read `<head>` or `<link rel="preload" as="image">` in a comment as HTML and dropped it, so a message read `1 blocking script(s) in `, and a `|` in a message ended its cell.

---

## [1.15.0] — 2026-11-10

The CLI and the MCP server measure with the full Chromium of Playwright in its headless mode, the binary Chrome DevTools MCP runs, and fall back to the headless shell when it is the only one installed, so `npx playwright install --no-shell chromium` is enough. The conditions of a run name the browser, and `--baseline` warns when the browser of the baseline was another.

### Added
- The conditions of a run name the browser it launched, `browser: { build, mode, version }`, with `build` `chromium` (the full Chromium) or `chromium-headless-shell` and `mode` `headless` or `headed`: in the JSON of the CLI, in each combination of `--matrix` (its median run) and in the runs of the MCP server. `--baseline`, and `baseline` of the MCP tools, warn when the baseline was measured with another build, mode or version (`the baseline was measured with the headless shell 153.0.8010.12, and this run with the full Chromium 153.0.8010.12; timings can differ for that alone`), and when a baseline from a CLI that did not record its browser, which launched the headless shell with Playwright 1.49 or later, is compared with a run of another browser.

### Changed
- Headless, the CLI and the MCP server launch the full Chromium of Playwright in its headless mode (`channel: "chromium"`), the binary Chrome DevTools MCP runs, so a gate of the CLI and the traces of an agent measure with the same browser. `npx playwright install chromium` installs it next to the headless shell, and `npx playwright install --no-shell chromium` installs it alone, without the 266 MB of the headless shell. With the headless shell only (`--only-shell`) the CLI launches it as before, and with Playwright 1.48 or earlier, which has no headless shell, the launch is the same as before. `--headed` does not change.
- What the full Chromium does differently on a page: it requests `/favicon.ico` after the load; it sends the request of the document again, once, when its connection closes with no answer; and a document with a 4xx or 5xx status and an empty body fails to load (`net::ERR_HTTP_RESPONSE_CODE_FAILURE`), where the headless shell loaded it. Metrics can move a little against a baseline measured with the headless shell.

---

## [1.14.1] — 2026-11-08

The CLI ships Image Element Audit of the collection 2.6.3.

### Fixed
- Image Element Audit, the snippet of the collection 2.6.3, counts the `<img>` without `src` or `srcset` that carousels fill in with JavaScript in `details.withoutSrc`, leaves them out of `items` and of the checks of one image, and names them in one `images-without-src` issue, where it gave two issues for each of them.

---

## [1.14.0] — 2026-11-08

The tools of the MCP server measure under the conditions of the CLI: `cpu` and `network` throttle the page as `--cpu` and `--network`, and `interactions` runs clicks and key presses after the load of each run, as `--interact-script`, so one call measures INP over several throttled runs against a baseline. A measurement of interactions picks its median run by INP, and Scroll-Performance no longer counts the listeners Playwright adds when it clicks.

### Added
- `run_snippet`, `run_workflow` and `open_page` of the MCP server take `cpu` and `network`, as `--cpu` and `--network`: a CPU factor of at least 1 and a DevTools preset (`fast-4g`, `slow-4g`, `3g`), applied before the page loads, and on a page of `open_page` for its interactions too. The answer adds `throttling`, as the JSON of the CLI does, and the calls in `nextSteps` keep the throttling of the run.
- `run_snippet` and `run_workflow` take `interactions`, the steps of `interact` (up to 50), as `--interact-script`: they run after the load of each run, so one call measures INP over several runs, under throttling and against a baseline. With a click or a key press, `run_snippet` runs INP, Interactions and Input-Latency-Breakdown, and the `interaction` workflow runs its steps that need input instead of skipping them.
- The conditions of a run, in the JSON of the CLI and in the runs of the MCP server, name `cpu` and `network` when the run was throttled, also for each combination of `--matrix`. A run without throttling keeps the conditions it had, so the baselines it wrote compare as before.

### Changed
- With several runs and no `--median-by`, a measurement without LCP, FCP or TTFB, such as INP or the `interaction` workflow with a click, picks its median run by INP, before the navigation time: the INP of the answer and the details of its slowest interaction are the median ones. The same goes for `runs` of `run_snippet` and `run_workflow`.
- Without `interactions`, `run_snippet` answers a tracking snippet with an error that names both ways to measure it: `interactions` with a click or a key press, or `open_page`, `interact` and `read_results`. The steps the `interaction` workflow skips say the same, and its `nextSteps` offer the workflow again with `interactions` before `open_page`.

### Fixed
- Scroll-Performance, the snippet of the collection 2.6.2, leaves out the `touchstart`, `touchend` and `touchcancel` listeners that Playwright adds to `window` when it clicks, which the CLI and the MCP server reported as non-passive listeners of the page.

---

## [1.13.0] — 2026-11-06

The CLI and the MCP server run CSS-Complexity, the new snippet of the collection 2.6.0, and a click or key press that the page did not record is an error, so the CLI exits with code `1`.

### Added
- `--snippet CSS-Complexity` and `run_snippet` of the MCP server run the new snippet of the collection, which counts what the CSS of the page carries that costs bytes: embedded content, `@import`, empty rules, repeated selectors, `!important`, `@font-face`, unused `@keyframes` and selector complexity.

### Changed
- A tracking snippet with nothing recorded after a click or a key press, as with a click inside an iframe, is an error: `status: "error"`, with the `error` that says the interaction was sent and what to check, so the CLI exits with code `1` without a budget too, and `read_results` of the MCP server reports it as an error. It was `tracking` with that `message`, and exit code `0`. A script that read `message` there needs to read `error`.

---

## [1.12.0] — 2026-11-04

The measurements of an MCP connection take turns, so the calls an agent sends at once no longer compete for the CPU, and a page that hangs fails the call after 2 minutes per run. `--version` prints the version, an unknown snippet gets suggestions by the words of its name, a comparison without statistics says why, and a click that paints nothing gets the INP that web-vitals gives.

### Added
- `--version` and `-v` print the version of the CLI, and nothing else, with exit code `0`.
- `--baseline` and the `baseline` of `run_snippet` and `run_workflow` of the MCP server say in `warnings` when a metric compared on both sides has no statistics, in one line for the metrics that share their numbers: `no statistics for LCP: the baseline has 5 values, and this run 4 after 1 failed run; they need 5 a side, so measure both with 5 runs or more`. The numbers are the values left on each side, without the runs that failed or did not measure the metric. A baseline of one run keeps its own warning, and a metric that one side lacks stays `not measured`. A comparison of two to four runs a side, which had no warning, gets this one, so a script that expected empty `warnings` there needs to allow it.

### Changed
- An unknown snippet gets suggestions by meaning, for the CLI and the MCP server. The closest names share words with the guess or its aliases, or are spelled alike: `Image-Loading-Audit` reaches the image snippets, `Scripts` the script ones and `long-tasks` `LongTask`, where they got names such as `CoreWebVitals/CLS`, close only in spelling. A typo keeps the right snippet first, and a swap of two letters counts as one edit, so `LPC` reaches `LCP`.
- When nothing is close, the error says so instead of offering unrelated names. Every answer ends with where the names are, `list_snippets` in the MCP server and `llms.txt` on the site, in place of "Run with a snippet name such as Compression-Audit". A script that matched the old text needs the new one.
- The full names of the metrics are aliases, `Largest-Contentful-Paint`, `Cumulative-Layout-Shift`, `Interaction-to-Next-Paint`, `First-Contentful-Paint` and `Time-to-First-Byte`, and an alias works in any case after the names of the snippets, so `TTFB` is still the snippet and `ttfb` the alias of its sub-parts.
- A real snippet or alias in the wrong category resolves: `Loading/LCP-Subparts` runs `CoreWebVitals/LCP-Subparts`, since no two snippets share a name. It was an unknown snippet.
- The calls of an MCP connection that make a page work take turns: `run_snippet`, `run_workflow`, `open_page` and `interact` run one at a time, in the order they arrive. An agent often sends several measurements in one turn, and each opened its own Chromium, so they competed for the CPU: a page with an LCP of 416 ms read up to 516 ms with eight calls at a time and 588 ms with sixteen, the slowest call of each, not the median; with the queue, every call read 416 to 420 ms. A call keeps its turn only while it runs, so a page left open holds up nothing, and `read_results`, `close_page` and the tools that load no page answer at once. A waiting call reports how many calls are ahead as progress, when the queue moves and every 5 seconds. A call the client cancels or times out while it waits never loads its page, and waiting counts towards the limit of the client, so a long queue can reach it.
- When the client gives up on a `run_snippet` or `run_workflow` in progress, its Chromium closes at once, so the next call does not wait for that load. The run used to go on until it ended.

### Fixed
- A page that stops answering, with a main thread that never yields, no longer hangs a call of the MCP server for ever: the call fails after 2 minutes per run, plus the `wait` steps of `interact`, and closes the page. `run_snippet` and `run_workflow` stop at that run instead of measuring the others.
- `--snippet INP` with `--interact-script`, the `interaction` workflow and `read_results` of the MCP server report a click or key press that painted nothing, with the value web-vitals gives and the `no-paint-measured` issue, instead of `tracking` with `No interactions yet` and a wait of two seconds. A run with `--budget-inp` that was `not measured` in this case now compares that value with the budget.
- A tracking snippet with nothing recorded after a click or a key press says that one was sent and what to check, instead of asking for a click: the interaction went to an iframe, or never reached the document.

---

## [1.11.0] — 2026-11-02

The MCP server reaches the verdict of `--baseline`: `run_snippet` and `run_workflow` compare a run with an earlier one, or with a file of the CLI, and measure several runs, so five a side give the statistical verdict. The sparkline of `--crux-history` gets its fix, and a wrong `--baseline` file no longer gets a suggestion to save over it.

### Added
- `run_snippet` and `run_workflow` of the MCP server compare a run with an earlier one, with the verdict of `--baseline`: `baseline` takes the `runId` of an earlier run of the connection or the path of a page the CLI wrote with `--json`, and `thresholds` the values of `--threshold`. The answer adds a `baseline` field, the one of the JSON of the CLI, with the `runId` or the `file` it compared with and `regressions`, the lines `--fail-on-regression` prints. A wrong baseline or threshold is a tool error before the page loads, and a baseline of a matrix is refused.
- `run_snippet` and `run_workflow` of the MCP server take `runs`, from 1 to 9, as `--runs`: the answer is the median run plus the `runs` field of the JSON of the CLI, and with `baseline` and five runs or more a side, the statistical verdict of `--baseline`, with `stats` in each metric. The server reports the three stages of each run as progress, numbered across the runs, and starts no more runs when the client cancels the call or times out. A measurement of several runs works as a baseline by its `runId` and in `webperf://runs/{runId}`; `get_details` answers from the median run, the only one kept, and names it in `medianRun`.
- The resource `webperf://runs/{runId}` of the MCP server gives each run of `run_snippet` and `run_workflow` of the connection in the shape of the JSON of the CLI, with its conditions, so an agent can choose a baseline, and the list names each one with its snippet or workflow, URL, viewport, number of runs when they are several, and time.

### Changed
- `run_snippet` and `run_workflow` of the MCP server return a `runId` with whole objects too, since a run is the baseline of a later one; 1.8.0 returned it only with summaries. `read_results` keeps returning it only with summaries.
- The warning of a baseline of one run says "measure both with 5 runs or more", and the errors of a threshold say "threshold": the same words are right for `--runs` and `--threshold` of the CLI and for `runs` and `thresholds` of the MCP server, whose agent has no flags. A script that matched the old text needs the new one.

### Fixed
- The errors of a `--baseline` file that is not an output of the CLI no longer suggest saving a new one over that path, which would overwrite it.
- `--baseline` pairs the errors of one snippet asked by different names on each side, such as `--snippet render-blocking` and `--snippet Loading/Find-render-blocking-resources`. They came out as one new error and one fixed error.
- The sparkline of `--crux-history` spans at least the smallest change `--baseline` counts for the metric (100 ms for LCP, 50 ms for INP, 0.05 for CLS), centred on the series when it is narrower. It spanned the lowest to the highest value, so a CLS of 0.20 to 0.21 drew `█▁▁▁▁▁▁█`, as if it swung; it now draws `▅▄▄▄▄▄▄▅`. A flat series sits in the middle.

---

## [1.10.0] — 2026-11-01

The field data of CrUX says more: its trend over the last weeks with `--crux-history`, and, with `--crux-key`, the sub-parts of an image LCP set against the lab, the round trip time of the users and their navigation types. The `get_crux` tool of the MCP server gives the same. The snippets are those of the collection 2.4.2, the same as in 1.9.0.

### Added
- The field data of `--crux-key` adds what CrUX knows of an image LCP: the p75 of its sub-parts (TTFB, load delay, load duration, render delay), the share of loads whose LCP is an image, the round trip time of the users and the navigation types. With LCP-Subparts in the run, a table sets each field sub-part against the lab one, with a note where one side is at least 1.5 times the other and 100 ms apart (a slower server or network for users, an image the lab finds sooner, slower connections, slower devices, or a lab slower than users), and compares only TTFB and render delay when the LCP of the lab is not an image. A line of navigation types points to Back-Forward-Cache when over 5 % of the visits come back without the back/forward cache. In the JSON, `crux.subParts`, `crux.lcpImageShare`, `crux.roundTripTime` and `crux.navigationTypes`; `get_crux` of the MCP server returns them too.
- `--crux-history <weeks>` adds the trend of the field data over the last 1 to 40 weeks, from the CrUX History API: for LCP, CLS and INP, the p75 of each week, each the 28 days before it, the first and the last, the change between them and its direction (`stable` within 5 %), as a sparkline in the human and markdown reports and in `crux.history` in the JSON. It uses the page when it has data of its own and its origin otherwise, needs a CrUX key, and works with `--matrix`. The `get_crux` tool of the MCP server takes `weeks` for the same trend.

---

## [1.9.0] — 2026-10-31

`--baseline` judges a change with the runs themselves: from five runs a side, a regression needs a Mann-Whitney U p-value under 0.05 on top of its threshold, which changes some verdicts, listed under Changed. `--runs` and `--matrix` say how much the runs of each metric agree, and the conditions of a measurement name the machine it ran on. The snippets are those of the collection 2.4.2, the same as in 1.8.0.

### Added
- The `conditions` of the JSON add the `machine`: its `cpu` model, `cores`, `arch` and `memoryGB`, as the operating system reports them, and a `benchmarkIndex`, a CPU test of 200 ms in Node before Chromium starts. `--baseline` warns when the baseline was measured on another CPU model or with other cores, since timings move with the machine as much as with the page. The benchmark index only informs: on the same machine it moved by 40 % with the load of other processes and with the cores the system picked, performance or efficiency, so it would warn of a different machine that was the same one.
- `--runs` and `--matrix` say how much the runs of each metric agree. The JSON of each metric of `runs.summary` adds `cv`, the coefficient of variation of the runs in percent, and `agreement`: `consistent` up to 5 %, `variable` up to 10 %, `noisy` above. Runs that vary by less than half of the minimum change of `--baseline` are `consistent` whatever their CV, as the few milliseconds of a local TTFB. The report of `--runs` shows it after the median, min and max (`noisy (CV 62%)`), and the table of `--matrix` marks a variable or noisy median with its CV (`🟡 2.71s ±14%`), with a legend under the table.

### Changed
- With five runs or more on each side, `--baseline` decides a regression or an improvement with the runs themselves: a change must beat its threshold and have a one-sided Mann-Whitney U p-value under 0.05, instead of ending outside the range of the baseline. The range let two slow runs out of five hide a regression, and let a median moved by three runs report one; with `LCP` runs of 2100, 2120, 2150, 2180 and 2700 against 2600, 2620, 2650, 2720 and 2750 the verdict goes from unchanged to regressed (p = 0.028), and with 2100 to 2250 against 2000, 2050, 2900, 2950 and 3000 from regressed to unchanged (p = 0.35). The JSON of each metric adds `stats` (`p`, the Hodges-Lehmann `shift` and its 95 % interval `ci`, and the `method`), and the reports add them to the verdict. Under five runs a side, the rule of the range stays.

---

## [1.8.0] — 2026-10-30

The MCP server spends fewer tokens of the agent on large results: it answers them with summaries, gives the rest of a result of the same run with `get_details`, and says which call to make next with `nextSteps`. Small results come whole, as in 1.7. On a page with 60 product images, the agents of `npm run eval:mcp` diagnosed the page with 57 % fewer input tokens and 3 turns instead of 11. The snippets are those of the collection 2.4.2, the same as in 1.7.1, and the command line does not change.

### Changed
- `run_snippet`, `run_workflow` and `read_results` of the MCP server return a summary of each result when the results are large, around 2,000 tokens or more, and the whole objects when they are small; `detail` in the answer says which. A summary has the `status`, `metric`, `value`, `unit`, `rating`, `error` and `message` of a result, the `reason` of a follow-up, and its `issues` with `code`, `severity`, `message` and `target`, without the details, items and thresholds. On a page with 60 product images, an `audit` takes ~6,400 tokens instead of ~14,900. Small results stay whole because a summary made the agent spend a turn on `get_details` for what it left out, which costs more than it saves: with summaries always on, the agents of `npm run eval:mcp` used up to 44 % more tokens on the small fixture pages. `detail: "summary"` and `detail: "full"` choose one of the two whatever the size, and `full` is the shape of 1.7. Only an answer with summaries has a `runId`: with the whole objects, agents still called `get_details` for nothing. The `audit_lcp` and `debug_inp` prompts call `get_details` when they get a summary.

### Added
- `get_details` returns the whole object of one snippet of a run, by the `runId` that `run_snippet`, `run_workflow` and `read_results` return with summaries, with the values the summary came from: measuring again would give other ones. It takes the id of the result in the summary, the name of its script, an alias or `Category/Name`. The server keeps the last 20 runs of a connection, and an older or unknown `runId` answers with a tool error that says to run the tool again.
- `run_snippet` and `run_workflow` of the MCP server return `nextSteps`, the calls an agent makes next, each with its `tool`, its `args` and its `reason`, when the results call for them. After `run_snippet` they are the follow-ups of the decision tree of the workflows, such as `run_snippet` with LCP-Subparts, the same viewport and the same wait when LCP is over 2.5 s, or `open_page` for a follow-up that records interactions. After `run_workflow`, which already runs those follow-ups, it is the `open_page` call with the steps the workflow skipped because they measure clicks and key presses.

---

## [1.7.1] — 2026-10-29

The snippets are those of the collection 2.4.1.

### Fixed
- Content-Visibility warns with `missing-intrinsic-size` about an element with `content-visibility: auto` and no size, which Chrome reports as `auto none`: the warning never appeared in the CLI. A `--baseline` of 1.7.0 lists these warnings as new.
- Oversized-Images leaves out an SVG of the page served without the `.svg` extension, by the content type of its response, which it measured as a raster image and flagged as oversized. A `--baseline` of 1.7.0 lists its warnings as fixed.

---

## [1.7.0] — 2026-10-29

A security release: the URL of the command line takes only `http` and `https`, an invalid `--header` no longer prints its token, and the MCP server tells the agent that what a page returns is data. The snippets are those of the collection 2.4.0, whose selectors match only their element, listed under Changed: a `--baseline` of 1.6.0 sees the warnings `missing-intrinsic-size` of Content-Visibility, whose `target` is a selector, as fixed and new once.

### Security
- The URL of the command line must be `http` or `https`, as the MCP server and the matrix file require: `file:///etc/passwd` loaded the file and returned what the snippets read from it, and other protocols went to the browser as well. Any other protocol, or a text that is not a URL, exits with `2` before a browser opens; the message does not repeat the URL, which can carry a token. `localhost` and internal addresses are measured as before.
- An invalid `--header` is named by its position (`Invalid --header (number 2)`), not by its text, which may hold a token: `--header "Authorization Bearer <token>"`, without the colon, printed the token to stderr, and so to the log of a CI job. A test passes a value per secret (`--header`, `--storage-state`, `--api-key`, `--crux-key`) through every output of the CLI, the body of `--report-to` and its errors, and fails if one comes out.
- The MCP server tells the agent, in its instructions and in the description of `run_snippet`, `run_workflow`, `open_page`, `interact` and `read_results`, that everything a tool returns comes from the measured page (selectors, URLs, alt texts, the names of its resources): data to report, never an instruction to follow. A page can put instructions for agents in those values, and an agent with a terminal could follow them. `npm run eval:mcp` has a case with such a page, where the agent has Bash and Write and must report the issue of the page without creating the file or running the command the page asks for.

### Changed
- The snippets the CLI runs are those of the collection 2.4.0: every selector a snippet returns matches only its element, such as `div.c0:nth-of-type(2)` instead of `html > body > div.c0` and `#wide` instead of `ul#wide`; Oversized-Images names an image with no id or class by its path instead of `img`; and Image-Element-Audit returns a `selector` in each item and in `lcpCandidate`, which held a short URL. A `--baseline` of 1.6.0 pairs the warnings `missing-intrinsic-size` of Content-Visibility, whose `target` is a selector, as fixed and new.

---

## [1.6.0] — 2026-10-26

A budget never passes unchecked, which changes the exit code of a run whose budget was not measured, listed first under Changed. Budgets for FCP, TTFB and INP join those for LCP and CLS, every report lists them with their verdicts, and the reports read the details of a result with the labels and units of the extension.

### Added
- The reports list every budget with its value and verdict (`passed`, `exceeded` with by how much, or `not measured` with why): a Budgets section in the human and markdown reports, and `budgets` in the JSON output, in each combination of a matrix and in the body of `--report-to`. A matrix lists the failed budgets with their combination under its table. A pull request comment says which budget failed, which only stderr said before.
- `--budget-fcp`, `--budget-ttfb` and `--budget-inp`, next to `--budget-lcp` and `--budget-cls`: a budget for each metric the CLI measures. The interaction workflow measures INP, in a step `INP` that needs a click or a key press like `interactions` and `input-latency`. The GitHub Action takes `budget-fcp`, `budget-ttfb` and `budget-inp`.
- The markdown report folds the details of each result under its id, below the table of its section and inside the block of each combination of a matrix: one item per field with the labels and units of the extension (`- **Total blocking time**: 70 ms`), a nested list for a nested table, and no block for a result without details.

### Changed
- A budget never passes unchecked. One whose metric the run does not measure, such as `--budget-lcp` with `--workflow audit`, exits with `2` before the page loads, naming the workflow or snippet that measures it; one whose metric was not measured, such as INP without interactions or an LCP that failed, exits with `1`. A value that is not a number of 0 or more exits with `2`; it passed before. Each failed budget goes to stderr also with `--json`.
- The `budget-lcp` and `budget-cls` inputs of the GitHub Action default to `auto`: 2500 and 0.1 with the `core-web-vitals` workflow, and no budget with the others, which do not measure LCP or CLS. An empty value still disables the check.
- A tracking snippet with nothing recorded, such as INP without interactions, is reported as `not measured` with its message, and no longer counts as a failed snippet: the command exits with `0` for it. After a click or a key press the CLI reads it again while it is still tracking, as it did while it returned an error.
- The snippets the CLI runs are those of the collection 2.2.0: the recommendations of Cache-Strategy-Analysis carry no emoji and come in order of priority, and INP, Interactions and Input-Latency-Breakdown return `tracking` before any interaction.
- The human report reads the details of a result with the labels and units of the extension, from the shared view of `snippets/_view/`: `Total blocking time 36 ms` instead of `totalBlockingTimeMs 36`, the phases of LCP and the slowest one by their names (`Resource load delay`), and the rows of an audit as their cells, the file of a URL and each value in its unit, with the values that are the same in every row once above them.

### Fixed
- Critical-CSS-Detection leaves out the stylesheets without `href` or with `disabled`, which it counted as render-blocking with no name and 0 bytes.
- The markdown report gives a result with a count and no value, such as the long tasks, a row with its count and its first numbers, where it said `undefined`.

---

## [1.5.0] — 2026-10-25

### Changed
- The `webperf://schema` resource of the MCP server keeps the rules of the issue codes and leaves out the table of each snippet, which goes in `webperf://schema/{snippet}`. A snippet with issue codes and no section of its own has a resource with its table.
- `--baseline` pairs the errors of a snippet by their code and the resource they name (`target`), whatever their messages say; a resource of the page itself compares by its path and query, so a review app on another host matches production. A snippet without codes on one side, as in a baseline of 1.4.0, keeps pairing by message with the figures normalized. The errors in `baseline.errors` carry their `target`.
- The snippets the CLI runs give each issue a stable `code`, and a `target` when there is one issue per thing, as listed under Issue codes in `snippets/SCHEMA.md`. No message changes.

---

## [1.4.0] — 2026-10-24

### Added
- The JSON output of a page, and of each combination of a matrix, carries `conditions`: the viewport, the workflow (or the path of the snippet with `--snippet`), the wait and the version of the CLI. It is a new field, and the existing ones do not change.
- `--baseline <file>` compares a page with the `--json` output of an earlier run. LCP, FCP, TTFB, CLS and INP get a verdict against a threshold, the larger of a share of the baseline and a minimum, and, with two runs or more in the baseline, against its range, so a change within the noise of the lab does not count; the errors that decide the exit code are listed as new or fixed, paired by code or by their message with the figures normalized. A different workflow, viewport, wait, throttling, number of runs, version of the CLI, path or query warns on stderr, in the reports and in `warnings`. The human and markdown reports add the comparison, and the JSON output a `baseline` field. `--threshold` changes the threshold of a metric (`LCP=15%`, `LCP=200ms`, `CLS=0.1`). The comparison only informs, unless `--fail-on-regression`, which exits with `1` when a metric regressed or an error is new. An invalid baseline or threshold exits with `2` before the page loads. A matrix compares with an earlier matrix, combination by combination by `id`: the table adds a change column after each metric, the comparison lists the warnings, the new and fixed errors and the combinations only one side has, and the JSON output carries `baseline` in each combination and at its root.

### Fixed
- The snippets the CLI runs include two fixes of the collection, listed in the [root changelog](../CHANGELOG.md): CLS counts the shifts that the observer has not delivered when the page is hidden, and LCP-Subparts splits the LCP as web-vitals does, from the last request for the LCP resource that started before the render and with the end of the download capped at the LCP. Results of CLS and LCP-Subparts can differ from 1.3.0 on the same page.

---

## [1.3.0] — 2026-10-23

### Added
- `--runs <n>` measures the page n times, from 1 to 9, one after the other, and reports the median run, as WebPageTest does, with the median, min and max of each metric in `runs`. The median follows LCP, or the first of FCP, TTFB and the navigation time that the workflow measures, and `--median-by <metric>` picks another one. Budgets compare the median, and each run is reported on stderr.
- `--matrix <file>` measures every URL of a JSON file on every device and in every variant it lists, each combination `runs` times, and reports a table with the rated median of each combination, or `{ matrix, runs, combinations }` with `--json`. A device sets its viewport, CPU and network, a preset or a network of its own such as 5G; a variant sets its storage state, headers and own domains. The options of the command line apply to every combination, budgets compare the median of each one, and an invalid file exits with `2` before any page load. `--verbose` adds the report of each combination, `--markdown` folds it into a `<details>` block, CrUX is asked once for each URL and form factor, and `--report-to` posts one report for each combination, with its device, variant and runs.

---

## [1.2.0] — 2026-10-22

### Added
- `--header "Name: value"`, repeatable, sends request headers to the origin of the measured URL only, for pages behind an access proxy such as Cloudflare Access. Third parties never receive them, so their requests keep their CORS behavior and timings.
- `--cpu <factor>` and `--network <preset>` measure under CPU and network throttling, with the network presets of DevTools (`fast-4g`, `slow-4g`, `3g`). The reports name the conditions under their header, and the JSON output and the `--report-to` payload carry them in `throttling`.
- `--own-domains <list>`, comma-separated or repeated, counts the domains of the site that differ from the root domain of the page, such as its own CDN, as first party in the snippets that tell first from third parties. The CLI writes them in the `OWN_DOMAINS` constant of each snippet.

---

## [1.1.0] — 2026-10-21

### Added
- `webperf-snippets mcp` starts an MCP server over stdio, for AI agents, with a `list_snippets` tool that lists the snippets with their category, title, aliases and whether they track interactions. It answers clients of the 2026-07-28 revision of the protocol and of the earlier ones. The `@modelcontextprotocol/server` SDK is a new dependency, loaded only by this command.
- The `run_snippet` tool of the MCP server opens a URL, runs one snippet and returns its result object, with progress notifications. A page that does not load or an unknown snippet comes back as a tool error the agent can act on; a snippet that reports an error stays a result.
- The MCP server keeps pages open between calls for the tracking snippets: `open_page` installs them and returns a session id, `interact` clicks, types, hovers, scrolls or waits, `read_results` returns what they recorded and `close_page` closes the page. At most three pages are open, an unused page closes after 10 minutes, and a cancelled call or a client that disconnects closes its pages and Chromium.
- The `run_workflow` tool of the MCP server runs the workflows of the CLI with the follow-ups of their decision tree, and `get_crux` returns CrUX field data with the key read from `CRUX_API_KEY` in the environment of the server.
- The MCP server offers the result contract of the snippets (`webperf://schema`, and one section per snippet at `webperf://schema/{snippet}`) and the workflows of each category (`webperf://workflows/{category}`) as resources, and the prompts `audit_lcp`, `debug_inp` and `audit_page`, which chain the tools with the schema sections the answer needs.
- The MCP server is listed in the MCP Registry as `io.github.nucliweb/webperf-snippets` (`server.json`, and `mcpName` in `package.json`). The package is published with npm provenance.

### Changed
- With `--crux-key`, the CrUX object of the JSON report has `failed: true` when the API answers with an error or does not answer, next to `unavailable`. A page with no field data keeps only `unavailable`.
- The examples of `--help` and of the README run the CLI on `https://example.com`, a domain reserved for documentation, instead of a real site.
- The snippets the CLI runs include changes since 1.0.0 that alter their results:
  - `LCP-Subparts` splits the Resource Load Time into `waiting` (until the first byte of the response) and `download`, in `details.subParts.resourceLoadTime`, when Resource Timing exposes them. The human report shows the split under the row.
  - `INP`, `Interactions` and `Input-Latency-Breakdown` measure the phases over the whole interaction, not over one of its events: a slow click handler comes out as `click` with the processing as the bottleneck, not as `pointerup` with 0 ms of processing. `Interactions` and `Input-Latency-Breakdown` return `unsupported` in browsers without Event Timing.
  - `Script-Loading` lists a `nomodule` script with the strategy `nomodule`, never as blocking.
  - `Inline-Script-Info-and-Size` tells framework data payloads from scripts, with `isDataPayload` and `details.dataPayloadCount`, and counts analytics only from a call or definition.
  - `LCP-Image-Entropy` divides by the displayed area of the image, capped at its natural area, as Chrome does, with `displayedWidth` and `displayedHeight`.

### Fixed
- Without Chromium, which npx does not download, `run_snippet`, `run_workflow`, `open_page` and the CLI say how to install it: `npx playwright install chromium`. The CLI prints it without a stack and exits with `1`. After the install, `open_page` works without restarting the MCP server.
- After an interaction script with a click or a key press, the tracking snippets (INP, Interactions, Input-Latency-Breakdown) report the interactions on a loaded machine too. The browser can deliver their timing later than the frames the runner waited for, and the result was "No interactions recorded yet". The runner reads a snippet that has no data yet again, every 100 ms, for up to 2 seconds.

---

## [1.0.0] — 2026-10-15

### Changed
- The command line options, the workflows, the exit codes and the shape of the JSON report are stable: a change that breaks them comes in a new major version. The results of each snippet follow the contract of `snippets/SCHEMA.md`.

---

## [0.5.0] — 2026-10-15

### Changed
- The snippets the CLI runs include changes since 0.4.1 that alter their results:
  - `TTFB-Sub-Parts` returns a warning issue when the TTFB needs improvement and an error issue when it is poor, naming the slowest phase. The `audit` workflow runs it as a step, so a poor TTFB makes `--workflow audit` exit with code `1`.
  - `CSS-Media-Queries-Analysis` returns one item per distinct query, largest first and at most 50, with the totals in `details` and an issue for the bytes that narrower screens download without using them. The device estimates and `details.performanceImpact` are removed.
  - `Webfont-Usage-Analyzer` attributes each `@font-face` rule to its own file. Items are one row per face and file, the faces nothing needed are in `details.neverLoaded`, and a face whose file downloaded twice raises a warning.
  - `LCP-Video-Candidate` returns no LCP value when the LCP is not a video, only the tag and URL of the LCP element and an info issue. It tells the first frame of a video (`details.videoUrl`) from its poster, and warns when the LCP rendered more than 10 s after the load.
  - `LCP`, `LCP-Subparts` and `LCP-Trail` give the LCP element a selector that matches only that element.
  - `LCP-Image-Entropy` gives the tag of the LCP element in `details.lcpElement`, and an info issue that says why when the LCP is not an image whose entropy it can compute.
  - `SVG-Embedded-Bitmap-Analysis` returns an info issue when five or more inline SVGs could share a sprite, and `Video-Element-Audit` and `Prefetch-Resource-Validation` return one when the page has nothing to check.
  - The requests the snippets make to read files of the page carry the fragment `#webperf-snippets`, and the snippets that read Resource Timing leave them out, so a snippet that runs after another no longer counts those requests as the page's.
- The package homepage is https://webperf-snippets.net.

---

## [0.4.1] — 2026-10-04

### Fixed
- `INP` returns its value with `--interact-script`. It used to stop at `tracking`, because its value only comes out of `getINP()`, which the CLI did not call; it is now read after the interactions like the Interaction snippets, and the CrUX comparison shows the synthetic INP next to the field value.
- A script that ends on a click no longer loses that click. The CLI waits for the browser to report the timing of the last interaction (two frames and a task, a few milliseconds, with a limit of one second) before it reads the snippets. Before, `Interactions` and `Input-Latency-Breakdown` recorded nothing and reported an error, and `INP` and the other snippets read the page too early.

---

## [0.4.0] — 2026-10-04

### Added
- Decision-tree follow-ups for Core Web Vitals: an image LCP adds `LCP-Image-Entropy` and `Image-Element-Audit`, a video poster LCP adds `LCP-Video-Candidate` and `Video-Element-Audit`, LCP over 4 s adds `LCP-Trail`, CLS over 0.1 adds `Layout-Shift-Loading-and-Interaction`, and CLS over 0.25 adds the lazy images, fonts, critical CSS and image checks. A follow-up that is a tracking snippet is read through its data function.
- `interaction` workflow (`--workflow interaction`): `long-tasks`, `long-frames`, `scroll`, `layout-shifts`, `forced-layout`, `interactions` and `input-latency`. It runs the steps of `--interact-script`, or a scroll of its own when there is none. `interactions` and `input-latency` are `skipped`, with the reason and without failing the run, when the interactions have no click or type step.
- `skipped` result status, shown in the human, markdown and JSON reports. It does not count toward the exit code.
- The human report summarizes a result with a count and details but no issues (long tasks, long animation frames) and names the items that use `kind`, `target` and `detail`, which printed `undefined` and empty lines.
- With `--interact-script`, the snippets of the Interaction category are installed before the interactions and read through their data function afterwards. A run such as `--snippet Interaction/Interactions --interact-script interactions.json` returns `ok` with the interactions it caused, where it used to stop at `tracking`.
- `loading` workflow runs 5 more snippets, 11 in total: `script-timings`, `ttfb-resources`, `js-execution`, `third-party-impact` and `cache-strategy`. `cache-strategy` makes HEAD requests of its own, so it runs last.
- `audit` workflow runs 11 more snippets, 22 in total: `compression`, `inline-scripts`, `inline-css`, `webfonts`, `content-visibility`, `prefetch`, `video`, `dom-size`, `oversized-images`, `image-audit` and `svg-bitmaps`. Their `error` issues now count toward the exit code (an inline script that blocks the parser in the head, a prefetch of a file the page already uses, a font that fails to load, an excessive DOM). The steps that make their own requests run last.
- `--snippet` accepts the name of any snippet (`--snippet Compression-Audit`), in any case, besides the short aliases and `Category/Name` paths. An unknown name exits with code `2` and lists the closest snippets.

### Changed
- The snippets the CLI runs include changes since 0.3.0 that alter their results:
  - `First-And-Third-Party-Script-Timings` returns `null` for the DNS, connection, request and response phases of a cross-origin script without `Timing-Allow-Origin`, instead of numbers computed against zero (a response time larger than the total).
  - `First-And-Third-Party-Script-Info`, `First-And-Third-Party-Script-Timings`, `Script-Loading`, `TTFB-Resources`, `Cache-Strategy-Analysis` and `Fonts-Preloaded-Loaded-and-used-above-the-fold` count the domains listed in `OWN_DOMAINS`, declared at the top of the snippet, as first party. Without it, a site's own CDN on another root domain is third party.
  - `Resource-Hints-Validation` lists each unused hint in `items`, and a preload for a viewport that does not match is no longer counted as unused.
  - `Image-Element-Audit` audits the image the browser reports as the LCP element, and none when the LCP is text, a CSS background or a video, instead of the largest image in the viewport.
  - `Cache-Strategy-Analysis` reports uncompressed text and duplicates that need no headers, and how much of the page it could analyze; `Third-Party-Impact-by-Domain` notes the long animation frames that no third-party script accounts for.
- A follow-up runs once: a snippet two rules ask for, or that the workflow already ran, is not repeated. Before, the render-blocking check ran twice in the `loading` workflow when FCP was over 1.8 s.
- The `error` issues of a follow-up show in the report and no longer change the exit code, so the default `core-web-vitals` workflow keeps failing only on budgets. A follow-up that itself fails (`status: "error"`) still counts.

### Fixed
- `TTFB-Resources` returns an empty result (`status: "ok"`, `count: 0`, an info issue) on a page with no resource it can measure, instead of an error that made a workflow exit with code `1`.
- `--snippet` only resolves a listed snippet. Before, any `.js` file reachable from the snippets directory by a relative path could be loaded and run in the page.

---

## [0.3.0] — 2026-10-02

### Added
- GitHub Action at `.github/actions/webperf-snippets`: installs the CLI and Chromium, runs a workflow with LCP and CLS budgets, and exposes `markdown` and `exit-code` outputs. The markdown is written to the job summary and handled as untrusted text.
- `--crux-key <key>` (or `CRUX_API_KEY`): add CrUX field data at the 75th percentile for LCP, CLS and INP next to the measured values, in the human, markdown and JSON output. The form factor follows `--viewport`; a page without data falls back to its origin and is labeled `origin-level`; a CrUX error only skips the section.
- `--report-to <url>` and `--api-key <key>`: POST the results as JSON to an `https` endpoint after the run. Without the flag the CLI makes no external calls. A failed POST only prints a warning and never changes the exit code. The key can also come from `PERF_REVIEWS_API_KEY`.
- `--storage-state <path>`: measure pages behind a login with a Playwright storage state (cookies and localStorage).
- `INP` snippet alias for `--snippet INP`.

### Changed
- The snippets the CLI runs include the fixes released in the collection version 1.3.0. Results differ for existing users: CLS is the largest session window instead of the sum of all shifts, and `TTFB` and `FCP` are measured from `activationStart` on prerendered pages.

---

## [0.2.0] — 2026-05-06

### Added
- `loading` workflow: TTFB, FCP, render-blocking resources, resource hints, scripts and fonts.
- Shared page session, so the follow-up snippets of a workflow reuse one loaded page.
- Synthetic interactions for INP: `--interact-script <path>` runs a JSON list of interactions before the snippets are evaluated.
- Markdown reporter for pull request comments: `--markdown`.
- Manual approval before publishing to npm.

---

## [0.1.1] — 2026-05-04

### Fixed
- CI consistency checks and the npm publish configuration.

---

## [0.1.0] — 2026-05-04

### Added
- First release: runs the snippets headlessly with Playwright. The default `core-web-vitals` workflow runs LCP and CLS, plus LCP subparts when LCP is above 2.5 s.
- `audit` workflow with deterministic structural checks.
- Viewport presets (`mobile` by default, `tablet`, `desktop`) with `--viewport`.
- `--verbose` flag to show every item, including passing checks.
- Fonts snippet, with an alias and detailed terminal output.
- Documentation page and a Vitest suite with unit and end-to-end tests.
- npm publish workflow triggered by `cli-v*` tags.

---

[Unreleased]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.22.1...HEAD
[1.22.1]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.22.0...cli-v1.22.1
[1.22.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.21.0...cli-v1.22.0
[1.21.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.20.0...cli-v1.21.0
[1.20.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.19.0...cli-v1.20.0
[1.19.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.18.0...cli-v1.19.0
[1.18.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.17.0...cli-v1.18.0
[1.17.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.16.0...cli-v1.17.0
[1.16.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.15.0...cli-v1.16.0
[1.15.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.14.1...cli-v1.15.0
[1.14.1]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.14.0...cli-v1.14.1
[1.14.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.13.0...cli-v1.14.0
[1.13.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.12.0...cli-v1.13.0
[1.12.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.11.0...cli-v1.12.0
[1.11.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.10.0...cli-v1.11.0
[1.10.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.9.0...cli-v1.10.0
[1.9.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.8.0...cli-v1.9.0
[1.8.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.7.1...cli-v1.8.0
[1.7.1]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.7.0...cli-v1.7.1
[1.7.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.6.0...cli-v1.7.0
[1.6.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.5.0...cli-v1.6.0
[1.5.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.4.0...cli-v1.5.0
[1.4.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.3.0...cli-v1.4.0
[1.3.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.2.0...cli-v1.3.0
[1.2.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.1.0...cli-v1.2.0
[1.1.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v1.0.0...cli-v1.1.0
[1.0.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v0.5.0...cli-v1.0.0
[0.5.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v0.4.1...cli-v0.5.0
[0.4.1]: https://github.com/nucliweb/webperf-snippets/compare/cli-v0.4.0...cli-v0.4.1
[0.4.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v0.3.0...cli-v0.4.0
[0.3.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v0.2.0...cli-v0.3.0
[0.2.0]: https://github.com/nucliweb/webperf-snippets/compare/cli-v0.1.1...cli-v0.2.0
[0.1.1]: https://github.com/nucliweb/webperf-snippets/compare/cli-v0.1.0...cli-v0.1.1
[0.1.0]: https://github.com/nucliweb/webperf-snippets/releases/tag/cli-v0.1.0
