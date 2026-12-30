// Shared by the demos of the 404 page (components/NotFound.jsx shows one of them in an iframe):
// the chrome of DevTools (tabs, toolbar, status bar) drawn into the [data-devtools] placeholders,
// the path that was not found, the keys that switch demos and a tooltip.
(() => {
  const chrome = {
    tabs: "<div class=\"dt-tabs\" aria-hidden=\"true\">\n  <span class=\"ico\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.3\"><path d=\"M6 13H2.5V2.5H13V6\"/><path d=\"M7.5 7.5l6.5 2.6-2.7 1.1-1.1 2.7z\" fill=\"currentColor\"/></svg></span>\n  <span class=\"ico\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.3\"><rect x=\"4.5\" y=\"1.5\" width=\"7\" height=\"13\" rx=\"1.2\"/><path d=\"M7 12.5h2\"/></svg></span>\n  <span class=\"vsep\"></span>\n  <span class=\"tab\">Elements</span><span class=\"tab\">Console</span><span class=\"tab\">Sources</span><span class=\"tab\">Network</span><span class=\"tab on\">Performance</span><span class=\"tab\">Memory</span><span class=\"tab\">Application</span><span class=\"tab\">Lighthouse</span>\n  <span class=\"grow\"></span>\n  <span class=\"ico\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.3\"><circle cx=\"8\" cy=\"8\" r=\"2.2\"/><path d=\"M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M3.6 12.4L5 11M11 5l1.4-1.4\"/></svg></span>\n  <span class=\"ico\"><svg viewBox=\"0 0 16 16\" fill=\"currentColor\"><circle cx=\"8\" cy=\"3.5\" r=\"1.2\"/><circle cx=\"8\" cy=\"8\" r=\"1.2\"/><circle cx=\"8\" cy=\"12.5\" r=\"1.2\"/></svg></span>\n</div>",
    toolbar: "<div class=\"dt-toolbar\" aria-hidden=\"true\">\n  <span class=\"tb-ico tb-rec\"><svg viewBox=\"0 0 16 16\"><circle cx=\"8\" cy=\"8\" r=\"5\" fill=\"currentColor\"/></svg></span>\n  <span class=\"tb-ico\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\"><path d=\"M13 8a5 5 0 1 1-1.6-3.7\"/><path d=\"M12 1.8v3h-3\" /></svg></span>\n  <span class=\"tb-ico\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\"><circle cx=\"8\" cy=\"8\" r=\"5.5\"/><path d=\"M4.2 11.8l7.6-7.6\"/></svg></span>\n  <span class=\"tb-sep\"></span>\n  <span class=\"tb-ico\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\"><path d=\"M8 11V2.5M4.5 6L8 2.5 11.5 6M2.5 13.5h11\"/></svg></span>\n  <span class=\"tb-ico\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\"><path d=\"M8 2.5V11M4.5 7.5L8 11l3.5-3.5M2.5 13.5h11\"/></svg></span>\n  <span class=\"tb-sep\"></span>\n  <span class=\"tb-select\">webperf-snippets.net #404 &#9662;</span>\n  <span class=\"tb-sep\"></span>\n  <span class=\"tb-check\"><i class=\"on\"></i>Screenshots</span>\n  <span class=\"tb-check\"><i></i>Memory</span>\n  <span class=\"grow\"></span>\n  <span class=\"tb-ico\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.3\"><circle cx=\"8\" cy=\"8\" r=\"2.2\"/><path d=\"M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M3.6 12.4L5 11M11 5l1.4-1.4\"/></svg></span>\n</div>",
    status: "<div class=\"dt-status\">\n  <span class=\"code404\">404</span>\n  <span class=\"path\" data-path></span>\n  <a href=\"/\" target=\"_top\">Back to home</a>\n  <span class=\"grow\"></span>\n  <span class=\"demo-nav\"><span data-demo-n></span> &middot; <kbd>[</kbd> <kbd>]</kbd> switch &middot; <kbd>R</kbd> random &middot; <kbd>0</kbd> all demos</span>\n</div>",
  };
  document.querySelectorAll("[data-devtools]").forEach((el) => { el.outerHTML = chrome[el.dataset.devtools]; });
})();

(() => {
  // The path that was not found, which the 404 page passes as ?path=. A demo opened on its own
  // shows a typo instead.
  const params = new URLSearchParams(location.search);
  window.__path = params.get("path") || "/snipets/LCP";
  document.querySelectorAll("[data-path]").forEach((el) => { el.textContent = window.__path; });

  const demos = [
    "1-flame-chart.html",
    "2-live-metrics.html",
    "3-missing-mark.html",
    "4-long-task-hunter.html",
    "5-zoom-reveal.html",
    "6-filmstrip.html",
  ];
  const here = location.pathname.split("/").pop();
  const i = demos.indexOf(here);
  document.querySelectorAll("[data-demo-n]").forEach((el) => { el.textContent = `Demo ${i + 1}/${demos.length}`; });
  const go = (file) => { location.href = file + location.search; };

  // The greetings of public/holidays/ use this script too, and they are not in the list
  if (here === "index.html" || i >= 0) addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
    if (e.key === "]") go(demos[(i + 1) % demos.length]);
    else if (e.key === "[") go(demos[(i - 1 + demos.length) % demos.length]);
    else if (e.key === "r" || e.key === "R") {
      let j;
      do { j = Math.floor(Math.random() * demos.length); } while (j === i);
      go(demos[j]);
    } else if (/^[1-6]$/.test(e.key)) go(demos[Number(e.key) - 1]);
    else if (e.key === "0") go("index.html");
  });

  // Shared tooltip
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.setAttribute("role", "tooltip");
  document.body.appendChild(tip);
  window.__tip = {
    show(html, x, y) {
      tip.innerHTML = html;
      tip.style.display = "block";
      const r = tip.getBoundingClientRect();
      const left = Math.min(x + 14, innerWidth - r.width - 8);
      const top = y + 18 + r.height > innerHeight ? y - r.height - 10 : y + 18;
      tip.style.left = Math.max(8, left) + "px";
      tip.style.top = Math.max(8, top) + "px";
    },
    hide() { tip.style.display = "none"; },
  };
})();
