# Theta Plan

A file-based Pi extension that shows the project's plan objects as a live
desktop pane. A plan object is `.theta/plans/<plan-id>.md` — `<YYYY-MM-DD>-<slug>`,
written by the recorder skill's plan operations and mutable by anyone: a hand
edit is a new revision, the first 12 hex of the sha256 over the file's bytes.
Alongside each plan the pane renders the plan-review decisions recorded in the
project notebook (`.theta/notebook.jsonl`). This extension is read-only — it
adds no tools, changes nothing the model sees, and writes nothing. The files
stay the one store; the pane is a view of them.

Each plan carries a review badge. The rule is theta-agent's own readers', not
the cards validator's: the latest decision citing the plan at its CURRENT
revision decides. `Approved` — the gate passes the stop with no dialog.
`Refused` — the gate refuses it with no dialog. `Changed since review` (stale)
— decisions cite the plan, none at its current revision: the plan changed
after its last review. `Not reviewed` — no decision ever cited it. A decision
at another revision never governs, even a later one.

The pane fails closed with the gate: if the notebook carries lines that are not
JSON objects, the gate refuses the stop over a corrupt provenance ledger
before it reads an approval, so the pane asserts no review status at all —
every card shows `unknown` and an alert names the corrupt lines to repair.
Plans still render with their facts and history, and decision lines that cite
no plan on disk are counted in the header, never dropped or rendered.

The pane is not a decision surface. The plan-review gate's dialog is the one
place to approve or refuse a plan; there is no approve or refuse control here.
Plan text renders as plain text nodes, never as Markdown or HTML.

The schema is cited from theta-agent (`extensions/lib/plan-object.ts`,
`extensions/notebook-cards.ts`, `extensions/plan-review-gate.ts`, and the
recorder `skills/theta-notebook/scripts/notebook.py`), duplicated as types in
`contract.ts` because theta-desktop takes no dependency on theta-agent. The
shape may not fork (theta-agent ADR 0002).

## Build and register

From the repository root, after the normal dependency setup
(`@theta-desktop/extension-ui` is a private local workspace package):

```sh
pnpm --filter @theta-desktop/extension-ui build
node extensions/theta-plan/build.mjs
```

Add the absolute path to the existing `extensions` array in the target
project's `.pi/settings.json`, or `~/.pi/agent/settings.json` for user-wide
availability. For example:

```json
{
  "extensions": ["/absolute/path/to/theta-desktop/extensions/theta-plan/index.ts"]
}
```

This is Pi's normal local extension configuration. Do not register
`desktop.ts` or `dist/desktop.js` as Pi extensions.

## Checks

```sh
pnpm --dir extensions/theta-plan test
pnpm --dir extensions/theta-plan typecheck
node extensions/theta-plan/build.mjs --check
```

`test/plan-object.test.mts` covers the grammar and the revision recipe (pinned
to theta-agent's committed vector), `test/plans.test.mts` covers the pure
projection (verdict rule, fail-closed corruption, unresolved citations,
hold-back of an unterminated line), and `test/watcher.test.mts` covers the
live watch (creation follow, edit, decision append, delete, stop). All run
chord-free. The repository chains in the root `package.json`
(`typecheck:extension-examples`, `test:extension-examples`) include this
extension, so the repository checks cover it.
