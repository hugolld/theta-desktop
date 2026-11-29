import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { DesktopViewContext } from "@theta-desktop/extension-ui/browser";
import type { PlanDecision, PlanRecord, PlanReview, PlanState } from "./contract.ts";
import { Plans } from "./contract.ts";

const STYLES = `
*{box-sizing:border-box}
html,body{margin:0;background:var(--background)}
.plans{
  --fg:var(--foreground);
  --muted:color-mix(in srgb,var(--fg) 56%,transparent);
  --faint:color-mix(in srgb,var(--fg) 36%,transparent);
  --line:color-mix(in srgb,var(--fg) 10%,transparent);
  --track:color-mix(in srgb,var(--fg) 7%,transparent);
  --ok:#3d9c74;
  --warn:#b7791f;
  --alert:#c94f44;
  font-family:ui-sans-serif,-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",sans-serif;
  font-size:13px;line-height:1.45;color:var(--fg);background:var(--background);
  padding:20px 20px 28px;min-height:100vh;-webkit-font-smoothing:antialiased;
}
h1{font-size:15px;font-weight:600;margin:0}
.muted{color:var(--muted)}
.status{margin:6px 0 0;color:var(--muted)}
.alert{margin:14px 0 0;border:1px solid color-mix(in srgb,var(--alert) 40%,transparent);border-radius:8px;background:color-mix(in srgb,var(--alert) 8%,transparent);padding:10px 12px;max-width:640px}
.cards{display:grid;gap:8px;margin-top:14px}
.card{border:1px solid var(--line);border-radius:8px;padding:9px 12px;background:color-mix(in srgb,var(--fg) 3%,transparent)}
.card-head{display:flex;align-items:center;gap:8px;min-width:0}
.plan-id{font:11px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted);background:var(--track);padding:0 6px;border-radius:4px}
.plan-badge{font-size:11px;padding:0 6px;border-radius:4px;white-space:nowrap}
.plan-badge[data-s=approved]{color:var(--ok);background:color-mix(in srgb,var(--ok) 12%,transparent)}
.plan-badge[data-s=refused]{color:var(--alert);background:color-mix(in srgb,var(--alert) 12%,transparent)}
.plan-badge[data-s=stale]{color:var(--warn);background:color-mix(in srgb,var(--warn) 12%,transparent)}
.plan-badge[data-s=unreviewed]{color:var(--muted);background:var(--track)}
.plan-path{margin:6px 0 0;font:11px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--faint);overflow-wrap:anywhere}
.plan-revision{margin:4px 0 0;color:var(--muted)}
.plan-revision code{font:11px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--track);padding:0 6px;border-radius:4px}
.plan-history{list-style:none;margin:8px 0 0;padding:8px 0 0;border-top:1px dashed var(--line);display:grid;gap:6px}
.plan-decision{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
.plan-rationale{display:block;color:var(--faint);font-size:11px}
details.plan-text{margin:8px 0 0;border-top:1px dashed var(--line);padding-top:8px}
details.plan-text summary{cursor:pointer;color:var(--muted);font-size:12px;width:fit-content}
details.plan-text summary:focus-visible{outline:2px solid color-mix(in srgb,var(--accent) 70%,transparent);outline-offset:2px}
details.plan-text[open] summary{margin-bottom:4px}
.plan-body{margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font:11px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted)}
.empty{padding:28px 0}
.empty p{margin:0 0 4px}
.note{color:var(--faint);font-size:12px;margin:12px 0 0}
`;

type Child = Node | string | null | undefined | false;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string | number | boolean | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (name === "class") node.className = String(value);
    else node.setAttribute(name, value === true ? "" : String(value));
  }
  for (const child of children)
    if (child !== null && child !== undefined && child !== false) node.append(child);
  return node;
}

/** The badge text per status; `unknown` has no badge, because the corrupt state asserts no review. */
const BADGE_TEXT: Record<PlanReview["status"], string> = {
  approved: "Approved",
  refused: "Refused",
  stale: "Changed since review",
  unreviewed: "Not reviewed",
};

const reviewBadge = (review: PlanReview) =>
  h(
    "span",
    { class: "plan-badge", "data-testid": "plan-review", "data-s": review.status },
    BADGE_TEXT[review.status],
  );

/** `dec-0001 · approved · at c6f6084b0e5f · current revision`, or ` · earlier revision`. */
const decisionRow = (decision: PlanDecision, revision: string) =>
  h(
    "li",
    {
      class: "plan-decision",
      "data-testid": "plan-decision",
      "data-id": decision.id,
      "data-verdict": decision.decision,
    },
    decision.id === "" ? "decision" : decision.id,
    ` · ${decision.decision} · at ${decision.planRevision} · `,
    decision.planRevision === revision ? "current revision" : "earlier revision",
    decision.rationale ? h("span", { class: "plan-rationale" }, decision.rationale) : null,
  );

type RenderedPlan = PlanRecord & { review?: PlanReview };

const card = (plan: RenderedPlan, open: boolean) =>
  h(
    "article",
    {
      class: "card",
      "data-testid": "plan-card",
      "data-id": plan.id,
      "data-revision": plan.revision,
      "data-status": plan.review ? plan.review.status : "unknown",
    },
    h(
      "div",
      { class: "card-head" },
      h("span", { class: "plan-id" }, plan.id),
      plan.review ? reviewBadge(plan.review) : null,
    ),
    h("p", { class: "plan-path" }, plan.path),
    h("p", { class: "plan-revision" }, "revision ", h("code", {}, plan.revision)),
    plan.history.length
      ? h(
          "ul",
          { class: "plan-history" },
          ...plan.history.map((decision) => decisionRow(decision, plan.revision)),
        )
      : null,
    // The plan's source as a text node: never Markdown, never HTML.
    h(
      "details",
      { class: "plan-text", "data-path": plan.path, open: open || undefined },
      h("summary", {}, "Plan text"),
      h("pre", { class: "plan-body" }, plan.text),
    ),
  );

const corruptAlert = (state: Extract<PlanState, { kind: "ledger-corrupt" }>) => {
  const { corruptLines } = state;
  const count = corruptLines.length;
  return h(
    "p",
    { class: "alert", role: "alert", "data-testid": "plan-ledger-alert" },
    `The notebook ledger has ${count} ${
      count === 1 ? "line that is not a JSON object" : "lines that are not JSON objects"
    } (${count === 1 ? "line" : "lines"} ${corruptLines.join(", ")}). `,
    "The plan-review gate refuses over a corrupt ledger, so no review status is shown. ",
    "Repair .theta/notebook.jsonl.",
  );
};

const emptyState = (present: boolean) =>
  h(
    "div",
    { class: "empty", "data-testid": "plan-empty" },
    h("p", {}, present ? "No plans written yet." : "No plans in this project yet."),
    h(
      "p",
      { class: "muted" },
      "Plan objects live in .theta/plans/ and appear here live. The pane is read-only: a plan review is answered in the plan-review gate's dialog, never here.",
    ),
  );

export async function mount(root: HTMLElement, host: DesktopViewContext): Promise<() => void> {
  host.signal.throwIfAborted();
  const style = h("style");
  style.textContent = STYLES;
  const view = h("main", { class: "plans" });
  // The frame document sets --background/--foreground/--accent and updates them on theme changes.
  root.replaceChildren(style, view);

  let state: PlanState | null = null;
  let error = "";
  let disposed = false;

  const status = h("p", { class: "status", "data-testid": "plan-status" });
  const body = h("div", {});
  view.append(h("header", {}, h("h1", {}, "Plans"), status), body);

  const syncStatus = () => {
    if (!state || !state.present) {
      status.replaceChildren();
      return;
    }
    const count = state.plans.length;
    const parts = [`${count} ${count === 1 ? "plan" : "plans"}`];
    if (state.skippedFiles > 0)
      parts.push(
        ` · ${state.skippedFiles} ${state.skippedFiles === 1 ? "file" : "files"} not shown`,
      );
    if (state.kind === "ledger-clean" && state.unresolvedDecisions > 0)
      parts.push(
        ` · ${state.unresolvedDecisions} ${
          state.unresolvedDecisions === 1 ? "decision cites" : "decisions cite"
        } no plan on disk`,
      );
    status.replaceChildren(...parts);
  };

  /** The disclosures the reader left open, keyed by plan path, so a rebuild keeps them. */
  const openDisclosures = () => {
    const open = new Set<string>();
    for (const details of body.querySelectorAll<HTMLDetailsElement>("details.plan-text[open]"))
      if (details.dataset.path) open.add(details.dataset.path);
    return open;
  };

  // Plans are mutable, so the body is rebuilt on each state; only the reader's
  // open disclosures carry across, while a plan's path is unchanged.
  const rebuild = () => {
    const open = openDisclosures();
    const children: Node[] = [];
    if (error) children.push(h("p", { class: "note", role: "alert" }, error));
    if (!state) {
      children.push(h("p", { class: "muted empty" }, "Connecting…"));
    } else if (state.kind === "ledger-corrupt") {
      children.push(corruptAlert(state));
      if (state.plans.length > 0) {
        children.push(
          h(
            "div",
            { class: "cards" },
            ...state.plans.map((plan) => card(plan, open.has(plan.path))),
          ),
        );
      } else {
        children.push(emptyState(state.present));
      }
    } else if (state.plans.length > 0) {
      children.push(
        h("div", { class: "cards" }, ...state.plans.map((plan) => card(plan, open.has(plan.path)))),
      );
    } else {
      children.push(emptyState(state.present));
    }
    body.replaceChildren(...children);
  };

  const render = () => {
    if (disposed) return;
    syncStatus();
    rebuild();
  };

  const binding = host.services.open({
    services: [Plans],
    assertAccess: () => host.signal.throwIfAborted(),
    onError: (reason) => {
      error = reason instanceof Error ? reason.message : String(reason);
      render();
    },
  });
  const service = binding.use(Plans);

  let unsubscribe = () => {};
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    unsubscribe();
    host.signal.removeEventListener("abort", dispose);
    binding.dispose(BACKGROUND_CONTEXT).catch(() => {});
    root.replaceChildren();
  };
  host.signal.addEventListener("abort", dispose, { once: true });
  render();
  try {
    await binding.ready(BACKGROUND_CONTEXT);
    host.signal.throwIfAborted();
    unsubscribe = service.state.subscribe((next) => {
      state = next;
      render();
    });
    if (service.state.value) state = service.state.value;
    render();
  } catch (reason) {
    dispose();
    throw reason;
  }
  return dispose;
}
