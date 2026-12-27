import { cliVersion } from "./report-to.js";

// How a measurement was taken, kept in its JSON so that a later run compared with it can tell whether
// both were measured the same way. A snippet is named by its path, so an alias and its path match. The
// CPU factor and the network go in only when the run was throttled, so a run without throttling keeps
// the conditions of earlier versions. A saved storage state is recorded as `true`, and only when there
// was one: its path and its content, cookies and tokens, stay out. The browser is the one the run
// launched (browser.js, launchedBrowser).
export function measurementConditions({ viewport, workflow, snippet, waitMs, cpu, network, storageState, browser, machine }) {
  return {
    viewport,
    ...(snippet ? { snippet } : { workflow }),
    waitMs,
    ...(cpu != null ? { cpu } : {}),
    ...(network != null ? { network } : {}),
    ...(storageState ? { storageState: true } : {}),
    ...(browser ? { browser } : {}),
    cliVersion,
    ...(machine ? { machine } : {}),
  };
}
