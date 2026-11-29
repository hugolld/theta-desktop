import { defineFacet } from "@earendil-works/chord";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerDesktopView } from "@theta-desktop/extension-ui";
import { Plans, type PlanState } from "./contract.ts";
import { PlanWatcher } from "./watcher.ts";

/** The state before any read: no plans directory yet, nothing to review. */
const EMPTY_STATE: PlanState = {
  kind: "ledger-clean",
  present: false,
  plans: [],
  skippedFiles: 0,
  unresolvedDecisions: 0,
};

export default function thetaPlanExtension(pi: ExtensionAPI): void {
  // One watcher per extension instance; the session cwd is stable within it.
  let watcher: PlanWatcher | null = null;
  const listeners = new Set<(next: PlanState) => void>();

  const publish = (state: PlanState) => {
    for (const listener of listeners) listener(state);
  };

  const startWatcher = (cwd: string) => {
    watcher?.stop();
    watcher = new PlanWatcher(cwd, publish, (error) => {
      console.error("[theta-plan] plan watch failed", error);
    });
    watcher.start().catch((error) => {
      console.error("[theta-plan] plan watch failed to start", error);
    });
  };

  pi.on("session_start", (_event, ctx) => {
    startWatcher(ctx.cwd);
  });
  pi.on("session_shutdown", () => {
    watcher?.stop();
    watcher = null;
  });

  registerDesktopView(pi, {
    id: "theta-plan",
    title: "Plans",
    source: import.meta.url,
    frontend: new URL("./dist/desktop.js", import.meta.url),
    backend: () =>
      defineFacet({
        id: "theta.plan.backend",
        setup(env) {
          const replicated = env.replicatedState(watcher?.snapshot() ?? EMPTY_STATE);
          const listener = (next: PlanState) => replicated.replace(BACKGROUND_CONTEXT, next);
          listeners.add(listener);
          env.own(() => {
            listeners.delete(listener);
          });
          env.provide(Plans, { state: replicated });
        },
      }),
  });
}
