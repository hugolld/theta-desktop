// node_modules/@earendil-works/chord/dist/context/index.js
var ABORT_SIGNAL_CONTEXT_KEY = Object.freeze({
  token: /* @__PURE__ */ Symbol("chord.abortSignal")
});
var BaseContext = class {
  get abortSignal() {
    return this.value(ABORT_SIGNAL_CONTEXT_KEY);
  }
};
var EmptyContext = class extends BaseContext {
  #name;
  constructor(name) {
    super();
    this.#name = name;
  }
  value(_key) {
    return void 0;
  }
  toString() {
    return this.#name;
  }
};
var BACKGROUND_CONTEXT = new EmptyContext("[Context BACKGROUND_CONTEXT]");
var TODO_CONTEXT = new EmptyContext("[Context TODO_CONTEXT]");

// node_modules/@earendil-works/chord/dist/api.js
function defineService(id, options) {
  if (id.length === 0)
    throw new TypeError("Service ID must not be empty");
  if (id.startsWith("$chord."))
    throw new TypeError("Service IDs beginning with $chord. are reserved");
  return Object.freeze({ id, local: options?.local ?? false });
}

// extensions/theta-plan/contract.ts
var Plans = defineService("theta.plan.v1");

// extensions/theta-plan/desktop.ts
var STYLES = `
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
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === void 0 || value === false) continue;
    if (name === "class") node.className = String(value);
    else node.setAttribute(name, value === true ? "" : String(value));
  }
  for (const child of children)
    if (child !== null && child !== void 0 && child !== false) node.append(child);
  return node;
}
var BADGE_TEXT = {
  approved: "Approved",
  refused: "Refused",
  stale: "Changed since review",
  unreviewed: "Not reviewed"
};
var reviewBadge = (review) => h(
  "span",
  { class: "plan-badge", "data-testid": "plan-review", "data-s": review.status },
  BADGE_TEXT[review.status]
);
var decisionRow = (decision, revision) => h(
  "li",
  {
    class: "plan-decision",
    "data-testid": "plan-decision",
    "data-id": decision.id,
    "data-verdict": decision.decision
  },
  decision.id === "" ? "decision" : decision.id,
  ` \xB7 ${decision.decision} \xB7 at ${decision.planRevision} \xB7 `,
  decision.planRevision === revision ? "current revision" : "earlier revision",
  decision.rationale ? h("span", { class: "plan-rationale" }, decision.rationale) : null
);
var card = (plan, open) => h(
  "article",
  {
    class: "card",
    "data-testid": "plan-card",
    "data-id": plan.id,
    "data-revision": plan.revision,
    "data-status": plan.review ? plan.review.status : "unknown"
  },
  h(
    "div",
    { class: "card-head" },
    h("span", { class: "plan-id" }, plan.id),
    plan.review ? reviewBadge(plan.review) : null
  ),
  h("p", { class: "plan-path" }, plan.path),
  h("p", { class: "plan-revision" }, "revision ", h("code", {}, plan.revision)),
  plan.history.length ? h(
    "ul",
    { class: "plan-history" },
    ...plan.history.map((decision) => decisionRow(decision, plan.revision))
  ) : null,
  // The plan's source as a text node: never Markdown, never HTML.
  h(
    "details",
    { class: "plan-text", "data-path": plan.path, open: open || void 0 },
    h("summary", {}, "Plan text"),
    h("pre", { class: "plan-body" }, plan.text)
  )
);
var corruptAlert = (state) => {
  const { corruptLines } = state;
  const count = corruptLines.length;
  return h(
    "p",
    { class: "alert", role: "alert", "data-testid": "plan-ledger-alert" },
    `The notebook ledger has ${count} ${count === 1 ? "line that is not a JSON object" : "lines that are not JSON objects"} (${count === 1 ? "line" : "lines"} ${corruptLines.join(", ")}). `,
    "The plan-review gate refuses over a corrupt ledger, so no review status is shown. ",
    "Repair .theta/notebook.jsonl."
  );
};
var emptyState = (present) => h(
  "div",
  { class: "empty", "data-testid": "plan-empty" },
  h("p", {}, present ? "No plans written yet." : "No plans in this project yet."),
  h(
    "p",
    { class: "muted" },
    "Plan objects live in .theta/plans/ and appear here live. The pane is read-only: a plan review is answered in the plan-review gate's dialog, never here."
  )
);
async function mount(root, host) {
  host.signal.throwIfAborted();
  const style = h("style");
  style.textContent = STYLES;
  const view = h("main", { class: "plans" });
  root.replaceChildren(style, view);
  let state = null;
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
        ` \xB7 ${state.skippedFiles} ${state.skippedFiles === 1 ? "file" : "files"} not shown`
      );
    if (state.kind === "ledger-clean" && state.unresolvedDecisions > 0)
      parts.push(
        ` \xB7 ${state.unresolvedDecisions} ${state.unresolvedDecisions === 1 ? "decision cites" : "decisions cite"} no plan on disk`
      );
    status.replaceChildren(...parts);
  };
  const openDisclosures = () => {
    const open = /* @__PURE__ */ new Set();
    for (const details of body.querySelectorAll("details.plan-text[open]"))
      if (details.dataset.path) open.add(details.dataset.path);
    return open;
  };
  const rebuild = () => {
    const open = openDisclosures();
    const children = [];
    if (error) children.push(h("p", { class: "note", role: "alert" }, error));
    if (!state) {
      children.push(h("p", { class: "muted empty" }, "Connecting\u2026"));
    } else if (state.kind === "ledger-corrupt") {
      children.push(corruptAlert(state));
      if (state.plans.length > 0) {
        children.push(
          h(
            "div",
            { class: "cards" },
            ...state.plans.map((plan) => card(plan, open.has(plan.path)))
          )
        );
      } else {
        children.push(emptyState(state.present));
      }
    } else if (state.plans.length > 0) {
      children.push(
        h("div", { class: "cards" }, ...state.plans.map((plan) => card(plan, open.has(plan.path))))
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
    }
  });
  const service = binding.use(Plans);
  let unsubscribe = () => {
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    unsubscribe();
    host.signal.removeEventListener("abort", dispose);
    binding.dispose(BACKGROUND_CONTEXT).catch(() => {
    });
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
export {
  mount
};
