"use client";

import { useEffect, useRef } from "react";

// The demos of public/not-found/, in the order of their keys (1 to 6). The list in
// public/not-found/devtools.js is the same one (scripts/not-found-demos.test.js).
export const NOT_FOUND_DEMOS = [
  "1-flame-chart.html",
  "2-live-metrics.html",
  "3-missing-mark.html",
  "4-long-task-hunter.html",
  "5-zoom-reveal.html",
  "6-filmstrip.html",
];

// Inlined as text in EARLY_SCRIPT, so it uses nothing but its arguments and globals: no defaults,
// no names of this module, which the minifier renames.
function pickDemo({ pathname, search, random, demos }) {
  const asked = Number(new URLSearchParams(search).get("demo"));
  const index = Number.isInteger(asked) && asked >= 1 && asked <= demos.length
    ? asked - 1
    : Math.floor(random * demos.length);
  return `/not-found/${demos[index]}?path=${encodeURIComponent(pathname)}`;
}

/**
 * The demo to show for a path that was not found: the one `?demo=` asks for, counted from 1, so a
 * link can share a given one, or else one at random. The demo gets the path as `?path=`.
 */
export const notFoundDemoSrc = ({ pathname, search, random }) => pickDemo({ pathname, search, random, demos: NOT_FOUND_DEMOS });

const DEMO_ID = "wp-not-found-demo";

// Inlined after the iframe: it gives the iframe its demo while the HTML is parsed, so the demo
// loads without waiting for React to hydrate. The random pick happens only on the client.
export const EARLY_SCRIPT = `(function(){var f=document.getElementById(${JSON.stringify(DEMO_ID)});if(f&&!f.getAttribute("src"))f.src=(${pickDemo})({pathname:location.pathname,search:location.search,random:Math.random(),demos:${JSON.stringify(NOT_FOUND_DEMOS)}})})()`;

// The demo document has loaded, not the about:blank of an iframe that is still on its way
const demoLoaded = (frame) => {
  try {
    return frame.contentWindow.location.pathname.startsWith("/not-found/") && frame.contentDocument.readyState === "complete";
  } catch {
    return false;
  }
};

/**
 * The 404 page: one of the demos of public/not-found/, each an idea from the Performance panel of
 * DevTools, over the whole viewport. Inside it, keys switch to another demo. The iframe never gets
 * a src from React: EARLY_SCRIPT sets it on a full load, and the effect after a client-side
 * navigation, where the inlined script does not run. The "Page not found" under the demo shows only
 * when the demo takes long, or without JavaScript.
 */
export function NotFound() {
  const frameRef = useRef(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame.getAttribute("src")) {
      frame.src = notFoundDemoSrc({ pathname: location.pathname, search: location.search, random: Math.random() });
    }
    // Focused once loaded, so its keys work without a click first. It may have loaded before hydration.
    if (demoLoaded(frame)) frame.focus();
    else frame.addEventListener("load", () => frame.focus(), { once: true });

    // The page under the demo must not scroll
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = overflow;
    };
  }, []);

  return (
    <div className="wp-not-found">
      <div className="wp-not-found-fallback">
        <p className="wp-not-found-code">404</p>
        <h1>Page not found</h1>
        <a href="/">Back to home</a>
      </div>
      {/* src set outside React, so hydration leaves it alone */}
      <iframe ref={frameRef} id={DEMO_ID} className="wp-not-found-demo" title="404, page not found" suppressHydrationWarning />
      <script dangerouslySetInnerHTML={{ __html: EARLY_SCRIPT }} suppressHydrationWarning />
    </div>
  );
}
