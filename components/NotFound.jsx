"use client";

import { useEffect, useState } from "react";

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

/**
 * The demo to show for a path that was not found: the one `?demo=` asks for, counted from 1, so a
 * link can share a given one, or else one at random. The demo gets the path as `?path=`.
 */
export function notFoundDemoSrc({ pathname, search, random }) {
  const asked = Number(new URLSearchParams(search).get("demo"));
  const index = Number.isInteger(asked) && asked >= 1 && asked <= NOT_FOUND_DEMOS.length
    ? asked - 1
    : Math.floor(random * NOT_FOUND_DEMOS.length);
  return `/not-found/${NOT_FOUND_DEMOS[index]}?path=${encodeURIComponent(pathname)}`;
}

/**
 * The 404 page: one of the demos of public/not-found/, each an idea from the Performance panel of
 * DevTools, over the whole viewport. Inside it, keys switch to another demo. The server renders a
 * plain "Page not found" with a link home, which stays without JavaScript; the demo is picked on
 * the client, where the random choice cannot differ from the server render.
 */
export function NotFound() {
  const [src, setSrc] = useState(null);

  useEffect(() => {
    setSrc(notFoundDemoSrc({ pathname: location.pathname, search: location.search, random: Math.random() }));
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
      {src && (
        // Focused when it loads, so its keys work without a click first
        <iframe className="wp-not-found-demo" src={src} title="404, page not found" onLoad={(e) => e.currentTarget.focus()} />
      )}
    </div>
  );
}
