import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EARLY_SCRIPT, NotFound, NOT_FOUND_DEMOS, notFoundDemoSrc } from "./NotFound";

describe("notFoundDemoSrc", () => {
  it("picks a demo at random and tells it the path that was not found", () => {
    expect(notFoundDemoSrc({ pathname: "/snipets/LCP", search: "", random: 0 })).toBe(
      `/not-found/${NOT_FOUND_DEMOS[0]}?path=%2Fsnipets%2FLCP`,
    );
    expect(notFoundDemoSrc({ pathname: "/x", search: "", random: 0.999 })).toBe(
      `/not-found/${NOT_FOUND_DEMOS[NOT_FOUND_DEMOS.length - 1]}?path=%2Fx`,
    );
  });

  it("opens the demo that ?demo= asks for, counted from 1, so a link can share one", () => {
    expect(notFoundDemoSrc({ pathname: "/x", search: "?demo=4", random: 0 })).toBe(`/not-found/${NOT_FOUND_DEMOS[3]}?path=%2Fx`);
  });

  it("falls back to a random demo when ?demo= is not one of them", () => {
    for (const demo of ["0", "7", "abc", ""]) {
      expect(notFoundDemoSrc({ pathname: "/x", search: `?demo=${demo}`, random: 0 })).toBe(`/not-found/${NOT_FOUND_DEMOS[0]}?path=%2Fx`);
    }
  });
});

// Runs the script the server inlines after the iframe, with the frame and location it would see
function runEarlyScript({ src = null, pathname = "/x", search = "", random = 0 } = {}) {
  const frame = { src, getAttribute: (name) => (name === "src" ? frame.src : null) };
  const document = { getElementById: (id) => (id === "wp-not-found-demo" ? frame : null) };
  const math = Object.create(Math, { random: { value: () => random } });
  new Function("document", "location", "Math", EARLY_SCRIPT)(document, { pathname, search }, math);
  return frame.src;
}

describe("EARLY_SCRIPT", () => {
  it("gives the iframe its demo while the HTML is parsed, picked as notFoundDemoSrc does", () => {
    expect(runEarlyScript({ pathname: "/snipets/LCP", random: 0.5 })).toBe(notFoundDemoSrc({ pathname: "/snipets/LCP", search: "", random: 0.5 }));
    expect(runEarlyScript({ search: "?demo=3" })).toBe(`/not-found/${NOT_FOUND_DEMOS[2]}?path=%2Fx`);
  });

  it("leaves an iframe that already has a demo alone", () => {
    expect(runEarlyScript({ src: "/not-found/6-filmstrip.html?path=%2Fx", random: 0 })).toBe("/not-found/6-filmstrip.html?path=%2Fx");
  });
});

describe("NotFound", () => {
  it("renders a page not found with a link home, for a load without JavaScript", () => {
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).toContain("404");
    expect(html).toContain("Page not found");
    expect(html).toContain('href="/"');
  });

  it("renders the iframe without a demo, and the script that picks one before React hydrates", () => {
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).toMatch(/<iframe[^>]*id="wp-not-found-demo"/);
    expect(html).not.toMatch(/<iframe[^>]*\ssrc=/);
    expect(html.indexOf("<script>")).toBeGreaterThan(html.indexOf("<iframe"));
  });
});
