import { analyze, summarize, summarize_numbers } from "@projectwallace/css-analyzer";
import { stylesheet, rules, selectors, declarations, atrules } from "@projectwallace/css-analyzer/collectors";

// The counts of @projectwallace/css-analyzer for the CSS of a page, with the names of the result of
// CSS-Complexity. The snippet reads the CSSOM and css-analyzer the text, so the tests only compare
// what the CSSOM does not rewrite, on fixtures without hacks or invalid declarations.
export function cssOracle(texts) {
  const css = texts.join("\n");
  const r = analyze(css, {
    stylesheet: stylesheet({ locations: true }),
    rules: rules(),
    selectors: selectors(),
    declarations: declarations(),
    atrules: atrules(),
  });
  const { embedded } = r.stylesheet;
  const complexity = r.selectors.total ? summarize_numbers(r.selectors.complexity) : { max: 0, mode: 0 };
  return {
    ruleCount: r.rules.total,
    selectorCount: r.selectors.total,
    declarationCount: r.declarations.total,
    embeddedBytes: embedded.size,
    embeddedCount: embedded.total,
    // css-analyzer gives the size of all the embedded content only: the bytes of a type are the
    // length of its data: URLs, read in the url() at each of their locations
    embeddedTypes: [...embedded.unique]
      .map(([type, { count, locations }]) => ({
        type,
        count,
        bytes: locations.reduce((sum, l) => sum + dataUrl(css.slice(l.start_offset, l.end_offset)).length, 0),
      }))
      .sort((a, b) => b.bytes - a.bytes || a.type.localeCompare(b.type)),
    importCount: r.atrules.imports.total,
    emptyRuleCount: r.rules.empty,
    selectorUniqueness: r.selectors.total ? Math.round(summarize(r.selectors).uniqueness_ratio * 1000) / 1000 : 1,
    importantCount: r.declarations.importants.total,
    importantPercent: r.declarations.total
      ? Math.round((r.declarations.importants.total / r.declarations.total) * 1000) / 10
      : 0,
    fontFaceCount: r.atrules.font_faces.total,
    keyframesCount: r.atrules.keyframes.total,
    unusedKeyframes: [...r.atrules.keyframes.unused].sort(),
    maxSelectorComplexity: complexity.max,
    commonSelectorComplexity: complexity.mode,
  };
}

// The data: URL of url("data:...") or url(data:...)
const dataUrl = (urlFunction) => urlFunction.replace(/^url\(\s*(["']?)([\s\S]*?)\1\s*\)$/i, "$2");
