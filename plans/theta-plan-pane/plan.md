# Theta plan pane (pane 3)

Status: complete (built 2026-11-29). The carrier and rules were settled before
the work; this file records them and the four units as done.

## Decision record

- Pane 3 of the T14/T15 pane order: the project's plan objects
  (`.theta/plans/<plan-id>.md`) with their 12-hex revisions and the
  plan-review decisions recorded in `.theta/notebook.jsonl`, as a live
  workbench tab. It follows the theta-notebook pane's pattern unit for unit.
- Carrier: a desktop extension with a workbench tab — the theta-notebook
  pane's recorded carrier. No new app IPC; the renderer/main boundary stays
  untouched.
- Placement: `extensions/theta-plan/` (repo root), beside `theta-notebook/` —
  Theta-owned product surface, not upstream-derived demo content.
- Schema sources are theta-agent's (MIT): `extensions/lib/plan-object.ts`
  (citation grammar, revision digest, spec #200's chain),
  `extensions/notebook-cards.ts` (the plan-citing decision entry, spec #202),
  `extensions/plan-review-gate.ts` (the `durable-approval` check, spec #203)
  and `skills/theta-notebook/scripts/notebook.py` (`--plan-decision`). Types
  are duplicated deliberately in `contract.ts` — theta-desktop takes no
  dependency on theta-agent, and the shape may not fork (ADR 0002).
- The status rule follows the readers, not the cards validator: the latest
  decision citing the plan at its CURRENT revision governs; a decision at
  another revision never governs, even a later one. Pinned by theta-agent's
  committed vector (`plan-vector.md` → `c6f6084b0e5f`), copied byte-identical.
- Fail closed on a corrupt ledger, like the gate: a non-blank line that is not
  a JSON object makes the whole state corrupt, no review is asserted, and an
  alert names the lines to repair. Only complete lines are judged; an
  unterminated tail is held back unless it already parses as a JSON object.
  Citations that resolve to no decision and decisions citing no plan on disk
  are counted, never dropped.
- Read-only: no approve or refuse control anywhere. The plan-review gate's
  dialog is the single place to answer a review; a pane control would be a
  second decision surface.
- Plan text renders as text nodes only (`white-space: pre-wrap`), never as
  Markdown or HTML. No filter chips.
- Out of scope (v1): filters, opening plan files, any write path, and any
  approve or refuse control.

## Units

- [x] U1 Contract, pins, projection — `contract.ts` (state + service, chord),
      `plan-object.ts` (grammar + digest, ported by name, vector-pinned),
      `plans.ts` (`projectPlans`, pure, fail closed), fixtures copied
      byte-identical, 22 unit tests.
- [x] U2 Watcher + extension entry — `PlanWatcher` (one full read per tick,
      three watches followed forward, debounced, publishes only on change,
      fresh state graphs), `index.ts` (session_start/shutdown, facet
      `theta.plan.backend`, view `theta-plan`), 7 unit tests.
- [x] U3 Desktop view + bundle — `desktop.ts` (DOM contract per the Electron
      spec, disclosure kept open across rebuilds, refused badge on an alert
      tone, no Markdown), `build.mjs` (esbuild, browser platform, committed
      `dist/desktop.js` that passes Prettier as emitted, no
      `.prettierignore` change).
- [x] U4 Packaging + proof — README (status rule, fail-closed alert,
      read-only rule), root `typecheck:extension-examples` /
      `test:extension-examples` extended, `test:core:extension-plan-view`
      lane, real-Electron verification: seeded workspace → two cards + one
      skipped file → decision append flips live → hand edit flips stale with
      the new digest and the disclosure kept → refusal governs; empty state →
      creation followed → corrupt alert with `unknown` cards → delete.
