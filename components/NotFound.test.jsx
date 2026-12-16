import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NotFound, NOT_FOUND_DEMOS, notFoundDemoSrc } from "./NotFound";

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

describe("NotFound", () => {
  it("renders a page not found with a link home before the demo loads", () => {
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).toContain("404");
    expect(html).toContain("Page not found");
    expect(html).toContain('href="/"');
  });

  it("leaves the demo out of the server render, where the random pick would not match the client", () => {
    expect(renderToStaticMarkup(<NotFound />)).not.toContain("<iframe");
  });
});
