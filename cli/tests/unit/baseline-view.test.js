import { describe, it, expect } from "vitest";
import {
  baselineView,
  baselineHeadline,
  describeRegressions,
  describeInconclusive,
  changeCell,
  matrixComparisonView,
  describeMatrixRegressions,
  describeMatrixInconclusive,
} from "../../src/reporters/baseline-view.js";

// A comparison as compareRun gives it
const comparison = (metrics, { errors = { new: [], fixed: [] }, warnings = [], runs = { count: 5, medianBy: "LCP" } } = {}) => ({
  file: "baseline.json",
  url: "https://example.com/",
  runs,
  metrics,
  errors,
  warnings,
});

describe("the view of a comparison with a baseline", () => {
  it("names the baseline, its URL and its runs", () => {
    expect(baselineView(comparison({})).summary).toBe("https://example.com/, 5 runs, median by LCP");
    expect(baselineView(comparison({}, { runs: { count: 1 } })).summary).toBe("https://example.com/, 1 run");
  });

  it("draws the change with its direction, in milliseconds and percent, or as a score for CLS", () => {
    const { rows } = baselineView(
      comparison({
        LCP: { baseline: 2100, current: 2480, delta: 380, deltaPercent: 18.1, threshold: 210, verdict: "regressed" },
        TTFB: { baseline: 610, current: 520, delta: -90, deltaPercent: -14.8, threshold: 100, verdict: "unchanged" },
        CLS: { baseline: 0.04, current: 0.038, delta: -0.002, deltaPercent: -5, threshold: 0.05, verdict: "unchanged" },
        FCP: { baseline: 900, current: 900, delta: 0, deltaPercent: 0, threshold: 100, verdict: "unchanged" },
      })
    );
    expect(rows.map((r) => r.change)).toEqual(["▲ +380ms (+18%)", "▼ −90ms (−15%)", "▼ −0.0020", "= 0ms (0%)"]);
  });

  it("says why a change is unchanged: under the threshold, or inside the range of the baseline", () => {
    const { rows } = baselineView(
      comparison({
        TTFB: { baseline: 610, current: 520, delta: -90, deltaPercent: -14.8, threshold: 100, verdict: "unchanged" },
        LCP: { baseline: 2100, current: 2400, delta: 300, deltaPercent: 14.3, threshold: 210, verdict: "unchanged" },
        CLS: { baseline: 0.04, current: 0.06, delta: 0.02, deltaPercent: 50, threshold: 0.05, verdict: "unchanged" },
        FCP: { baseline: 900, current: 900, delta: 0, deltaPercent: 0, threshold: 100, verdict: "unchanged" },
      })
    );
    expect(rows.map((r) => r.note)).toEqual(["under 100ms", "inside the range of the baseline", "under 0.05", null]);
  });

  it("gives the evidence of a change measured with five runs a side, and says what to do when there is none", () => {
    const { rows } = baselineView(
      comparison({
        LCP: { baseline: 2150, current: 2650, delta: 500, deltaPercent: 23.3, threshold: 215, verdict: "regressed", stats: { p: 0.0278, shift: 500, ci: [20, 600], method: "exact" } },
        FCP: { baseline: 2175, current: 2900, delta: 725, deltaPercent: 33.3, threshold: 217.5, verdict: "inconclusive", stats: { p: 0.3452, shift: 700, ci: [-175, 825], method: "exact" } },
        CLS: { baseline: 0.1, current: 0.02, delta: -0.08, deltaPercent: -80, threshold: 0.05, verdict: "improved", stats: { p: 0.004, shift: -0.08, ci: [-0.09, -0.07], method: "exact" } },
        TTFB: { baseline: 300, current: 340, delta: 40, deltaPercent: 13.3, threshold: 100, verdict: "unchanged", stats: { p: 0.004, shift: 40, ci: [30, 50], method: "exact" } },
      })
    );
    expect(rows.map((r) => r.note)).toEqual([
      "p = 0.028, +500ms, 95% CI +20ms to +600ms",
      "no evidence: p = 0.35; measure again, or with more runs",
      "p = 0.004, −0.0800, 95% CI −0.0900 to −0.0700",
      "under 100ms",
    ]);
  });

  it("names a file baseline by its file, and a live one by its URL, measured in this run", () => {
    expect(baselineView(comparison({}))).toMatchObject({ source: "baseline.json", summary: "https://example.com/, 5 runs, median by LCP" });
    const { file, ...live } = comparison({});
    expect(baselineView({ ...live, live: true })).toMatchObject({ source: "https://example.com/", summary: "measured in this run, 5 runs, median by LCP" });
    expect(baselineView({ ...live, live: true, runs: { count: 1 } }).summary).toBe("measured in this run, 1 run");
  });

  it("says when a live baseline measured more runs, and for which metrics", () => {
    const { file, ...live } = comparison({}, { runs: { count: 7, medianBy: "LCP" } });
    expect(baselineView({ ...live, live: true, extended: { after: 5, metrics: ["LCP", "FCP"] } }).extended).toBe(
      "LCP, FCP inconclusive for the worse after 5 runs a side: both pages measured 2 more, up to 7"
    );
    expect(baselineView({ ...live, live: true }).extended).toBeUndefined();
  });

  it("keeps a metric that one side did not measure, with no change", () => {
    const { rows } = baselineView(comparison({ INP: { baseline: 120, verdict: "not measured" } }));
    expect(rows).toEqual([{ metric: "INP", unit: "ms", baseline: 120, current: undefined, change: null, verdict: "not measured", note: null }]);
  });
});

describe("the regressions that decide the exit code", () => {
  it("are the metrics that regressed and the new errors, never the improvements or the fixed errors", () => {
    const regressions = describeRegressions(
      comparison(
        {
          LCP: { baseline: 2100, current: 2480, delta: 380, deltaPercent: 18.1, threshold: 210, verdict: "regressed" },
          TTFB: { baseline: 900, current: 500, delta: -400, deltaPercent: -44.4, threshold: 100, verdict: "improved" },
        },
        { errors: { new: [{ id: "render-blocking", message: "1 render-blocking resource(s) delay rendering until 25ms" }], fixed: [{ id: "fonts", message: "old" }] } }
      )
    );
    expect(regressions).toEqual(["LCP ▲ +380ms (+18%)", "new error render-blocking: 1 render-blocking resource(s) delay rendering until 25ms"]);
  });

  it("are none when nothing got worse", () => {
    expect(describeRegressions(comparison({ LCP: { baseline: 2100, current: 2150, delta: 50, deltaPercent: 2.4, threshold: 210, verdict: "unchanged" } }))).toEqual([]);
  });

  it("leave out an inconclusive metric, which only --fail-on-inconclusive counts", () => {
    const inconclusive = { LCP: { baseline: 2175, current: 2900, delta: 725, deltaPercent: 33.3, threshold: 217.5, verdict: "inconclusive", stats: { p: 0.3452 } } };
    expect(describeRegressions(comparison(inconclusive))).toEqual([]);
  });
});

describe("the inconclusive metrics that decide the exit code with --fail-on-inconclusive", () => {
  it("are the ones that got worse, with their p-value and what to do, never the ones that got better", () => {
    const lines = describeInconclusive(
      comparison({
        LCP: { baseline: 2175, current: 2900, delta: 725, deltaPercent: 33.3, threshold: 217.5, verdict: "inconclusive", stats: { p: 0.0754 } },
        FCP: { baseline: 2900, current: 2175, delta: -725, deltaPercent: -25, threshold: 290, verdict: "inconclusive", stats: { p: 0.0754 } },
        TTFB: { baseline: 300, current: 900, delta: 600, deltaPercent: 200, threshold: 100, verdict: "regressed", stats: { p: 0.004 } },
      })
    );
    expect(lines).toEqual(["LCP ▲ +725ms (+33%), p = 0.075; measure again, or with more runs"]);
  });

  it("name the combination of each one in a matrix", () => {
    const worse = { LCP: { baseline: 2175, current: 2900, delta: 725, deltaPercent: 33.3, threshold: 217.5, verdict: "inconclusive", stats: { p: 0.3452 } } };
    expect(describeMatrixInconclusive([{ id: "home · mobile", baseline: comparison(worse) }, { id: "about · mobile" }])).toEqual([
      "home · mobile: LCP ▲ +725ms (+33%), p = 0.35; measure again, or with more runs",
    ]);
  });
});

describe("the change cell of a matrix", () => {
  it("shows the change only when it counts, so the table reads at a glance", () => {
    expect(changeCell("LCP", { delta: 380, deltaPercent: 18.1, threshold: 210, verdict: "regressed" })).toEqual({ text: "▲ +380ms", verdict: "regressed" });
    expect(changeCell("TTFB", { delta: -400, deltaPercent: -44, threshold: 100, verdict: "improved" })).toEqual({ text: "▼ −400ms", verdict: "improved" });
    expect(changeCell("CLS", { delta: 0.08, deltaPercent: 200, threshold: 0.05, verdict: "regressed" })).toEqual({ text: "▲ +0.0800", verdict: "regressed" });
    expect(changeCell("LCP", { delta: 40, deltaPercent: 2, threshold: 210, verdict: "unchanged" })).toEqual({ text: "=", verdict: "unchanged" });
    expect(changeCell("INP", { baseline: 120, verdict: "not measured" })).toEqual({ text: "·", verdict: "not measured" });
  });

  it("shows an inconclusive change with a question mark, so it reads apart from a regression", () => {
    expect(changeCell("LCP", { delta: 725, deltaPercent: 33.3, threshold: 217.5, verdict: "inconclusive" })).toEqual({ text: "▲ +725ms?", verdict: "inconclusive" });
  });
});

describe("the comparison of a matrix", () => {
  const combo = (id, { warnings = [], errors = { new: [], fixed: [] }, metrics = {} } = {}) => ({ id, baseline: comparison(metrics, { warnings, errors }) });

  it("gives a warning that every combination has once, and names the combinations of the others", () => {
    const view = matrixComparisonView({ file: "last-week.json", added: [], missing: [], warnings: [] }, [
      combo("home · mobile", { warnings: ["the baseline has 1 run, so only the thresholds apply; measure both with 5 runs or more", "the baseline measured /a and this run /b"] }),
      combo("news · mobile", { warnings: ["the baseline has 1 run, so only the thresholds apply; measure both with 5 runs or more"] }),
      { id: "about · mobile" },
    ]);
    expect(view.warnings).toEqual(["the baseline has 1 run, so only the thresholds apply; measure both with 5 runs or more", "home · mobile: the baseline measured /a and this run /b"]);
  });

  it("lists the errors with their combination, and the combinations only one side has", () => {
    const view = matrixComparisonView({ file: "last-week.json", added: ["about · mobile"], missing: ["legacy · mobile"], warnings: [] }, [
      combo("home · mobile", { errors: { new: [{ id: "render-blocking", message: "1 render-blocking resource" }], fixed: [{ id: "fonts", message: "old" }] } }),
    ]);
    expect(view).toMatchObject({
      file: "last-week.json",
      newErrors: ["home · mobile: render-blocking: 1 render-blocking resource"],
      fixedErrors: ["home · mobile: fonts: old"],
      added: ["about · mobile"],
      missing: ["legacy · mobile"],
    });
  });

  it("names the combination of each regression", () => {
    const regressed = { LCP: { baseline: 2100, current: 2480, delta: 380, deltaPercent: 18.1, threshold: 210, verdict: "regressed" } };
    expect(describeMatrixRegressions([combo("product · mobile", { metrics: regressed }), combo("home · mobile"), { id: "about · mobile" }])).toEqual(["product · mobile: LCP ▲ +380ms (+18%)"]);
  });
});

describe("the headline of a comparison with a baseline", () => {
  const LCP_REGRESSED = { baseline: 2100, current: 2480, delta: 380, deltaPercent: 18.1, threshold: 210, verdict: "regressed" };
  const FCP_REGRESSED = { baseline: 900, current: 1100, delta: 200, deltaPercent: 22.2, threshold: 100, verdict: "regressed" };
  const LCP_IMPROVED = { baseline: 2000, current: 1600, delta: -400, deltaPercent: -20, threshold: 200, verdict: "improved" };
  const CLS_UNCHANGED = { baseline: 0.04, current: 0.038, delta: -0.002, deltaPercent: -5, threshold: 0.05, verdict: "unchanged" };
  const LCP_INCONCLUSIVE = { baseline: 2100, current: 2400, delta: 300, deltaPercent: 14.3, threshold: 210, verdict: "inconclusive", stats: { p: 0.31, shift: 300, ci: [-50, 600], method: "exact" } };
  const NOT_MEASURED = { baseline: null, current: 1200, verdict: "not measured" };
  const live = (metrics, options) => {
    const { file, ...rest } = comparison(metrics, options);
    return { ...rest, live: true };
  };

  it("names every metric that regressed and the new errors, against the URL of a live baseline", () => {
    const errors = { new: [{ id: "render-blocking", message: "1 render-blocking resource" }], fixed: [] };
    expect(baselineHeadline(live({ LCP: LCP_REGRESSED, FCP: FCP_REGRESSED, CLS: CLS_UNCHANGED }, { errors }))).toEqual({
      verdict: "regressed",
      text: "Regressed against https://example.com/: LCP ▲ +380ms (+18%), FCP ▲ +200ms (+22%), 1 new error",
    });
  });

  it("counts a new error alone as a regression, and names a file baseline by its file", () => {
    const errors = { new: [{ id: "a", message: "x" }, { id: "b", message: "y" }], fixed: [] };
    expect(baselineHeadline(comparison({ CLS: CLS_UNCHANGED }, { errors }))).toEqual({ verdict: "regressed", text: "Regressed against baseline.json: 2 new errors" });
  });

  it("says what to do with a metric inconclusive for the worse when nothing regressed", () => {
    expect(baselineHeadline(live({ LCP: LCP_INCONCLUSIVE, CLS: CLS_UNCHANGED }))).toEqual({
      verdict: "inconclusive",
      text: "Inconclusive against https://example.com/: LCP ▲ +300ms (+14%); measure again, or with more runs",
    });
  });

  it("passes with no regression, and names what improved", () => {
    expect(baselineHeadline(live({ CLS: CLS_UNCHANGED }))).toEqual({ verdict: "passed", text: "No regressions against https://example.com/" });
    expect(baselineHeadline(live({ LCP: LCP_IMPROVED, CLS: CLS_UNCHANGED, FCP: NOT_MEASURED }))).toEqual({
      verdict: "passed",
      text: "No regressions against https://example.com/; improved: LCP ▼ −400ms (−20%)",
    });
  });

  it("says that nothing was compared when no metric was measured on both sides", () => {
    expect(baselineHeadline(live({ FCP: NOT_MEASURED }))).toEqual({ verdict: "not compared", text: "Nothing compared with https://example.com/: no metric was measured on both sides" });
  });
});
