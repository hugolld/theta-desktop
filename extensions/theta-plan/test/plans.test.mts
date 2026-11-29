import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import type { PlanState } from "../contract.ts";
import { planRevisionOf } from "../plan-object.ts";
import { projectPlans } from "../plans.ts";

const VECTOR_NAME = "2026-11-18-af3-benchmark.md";
const VECTOR_PATH = `.theta/plans/${VECTOR_NAME}`;
/** The committed vector, digest c6f6084b0e5f. */
const vectorBytes = readFileSync(
  fileURLToPath(new URL("./fixtures/plan-vector.md", import.meta.url)),
);
/** The vector plus one line: the hand-edit case, a new revision. */
const amendedBytes = Buffer.concat([vectorBytes, Buffer.from("Amended after review.\n")]);
/** The committed decision that approves the vector, one complete line. */
const fixtureLedger = readFileSync(
  fileURLToPath(new URL("./fixtures/plan-decision.jsonl", import.meta.url)),
  "utf8",
);

const vector = () => ({ name: VECTOR_NAME, bytes: vectorBytes });
const amended = () => ({ name: VECTOR_NAME, bytes: amendedBytes });
const second = () => ({ name: "2026-11-19-second.md", bytes: Buffer.from("# Second plan\n") });

/** A `decision` entry as the recorder writes it; the citation fields ride in `fields`. */
const decisionLine = (fields: Record<string, unknown>) =>
  JSON.stringify({ type: "decision", date: "2026-11-18", text: "Weighs the plan", ...fields });

type Clean = Extract<PlanState, { kind: "ledger-clean" }>;
type Corrupt = Extract<PlanState, { kind: "ledger-corrupt" }>;

function clean(state: PlanState): Clean {
  assert.ok(state.kind === "ledger-clean", `expected ledger-clean, got ${state.kind}`);
  return state;
}

function corrupt(state: PlanState): Corrupt {
  assert.ok(state.kind === "ledger-corrupt", `expected ledger-corrupt, got ${state.kind}`);
  return state;
}

await test("the fixture decision approves the vector: approved, by dec-0001", () => {
  const state = clean(projectPlans([vector()], fixtureLedger));
  assert.equal(state.present, true);
  assert.equal(state.plans.length, 1);
  const [plan] = state.plans;
  assert.equal(plan.id, "2026-11-18-af3-benchmark");
  assert.equal(plan.path, VECTOR_PATH);
  assert.equal(plan.revision, "c6f6084b0e5f");
  assert.equal(plan.review.status, "approved");
  assert.equal(plan.review.by.id, "dec-0001");
  assert.equal(plan.review.by.planRevision, "c6f6084b0e5f");
  assert.equal(plan.review.by.rationale, "Digest matches the plan on disk");
  assert.deepEqual(
    plan.history.map((decision) => decision.id),
    ["dec-0001"],
  );
  assert.equal(state.skippedFiles, 0);
  assert.equal(state.unresolvedDecisions, 0);
});

await test("a decision at an earlier revision makes the plan stale, with that decision as last", () => {
  const [plan] = clean(projectPlans([amended()], fixtureLedger)).plans;
  assert.equal(plan.review.status, "stale");
  assert.equal(plan.review.last.id, "dec-0001");
  assert.equal(plan.history.length, 1);
});

/** Approved at r1, refused at r2: the hand-edit ledger both revision tests read. */
const flipLedger = [
  decisionLine({
    id: "dec-0001",
    planPath: VECTOR_PATH,
    planRevision: planRevisionOf(vectorBytes),
    decision: "approved",
  }),
  decisionLine({
    id: "dec-0002",
    planPath: VECTOR_PATH,
    planRevision: planRevisionOf(amendedBytes),
    decision: "refused",
    rationale: "Scope grew after approval",
  }),
].join("\n");

await test("approved at an old revision, then refused at the current one: the later refusal governs", () => {
  const state = clean(projectPlans([amended()], flipLedger));
  const [plan] = state.plans;
  assert.equal(plan.review.status, "refused");
  assert.equal(plan.review.by.id, "dec-0002");
  // History keeps both, journal order.
  assert.deepEqual(
    plan.history.map((decision) => [decision.id, decision.decision]),
    [
      ["dec-0001", "approved"],
      ["dec-0002", "refused"],
    ],
  );
  assert.equal(state.unresolvedDecisions, 0);
});

await test("approved at r1, refused at r2, bytes back to r1: the last decision citing the CURRENT revision wins", () => {
  const [plan] = clean(projectPlans([vector()], flipLedger)).plans;
  assert.equal(plan.review.status, "approved");
  assert.equal(plan.review.by.id, "dec-0001");
  assert.deepEqual(
    plan.history.map((decision) => decision.decision),
    ["approved", "refused"],
  );
});

await test("a decision whose rationale is not a string still governs, and carries no rationale", () => {
  const ledger =
    decisionLine({
      id: 42,
      planPath: VECTOR_PATH,
      planRevision: "c6f6084b0e5f",
      decision: "approved",
      rationale: 7,
    }) + "\n";
  const [plan] = clean(projectPlans([vector()], ledger)).plans;
  assert.equal(plan.review.status, "approved");
  // The entry grammar is the cards validator's business: a non-string id is empty, not fatal.
  assert.equal(plan.review.by.id, "");
  assert.equal("rationale" in plan.review.by, false);
});

await test("an empty rationale is not kept", () => {
  const ledger =
    decisionLine({
      id: "dec-0001",
      planPath: VECTOR_PATH,
      planRevision: "c6f6084b0e5f",
      decision: "approved",
      rationale: "",
    }) + "\n";
  const [plan] = clean(projectPlans([vector()], ledger)).plans;
  assert.equal(plan.review.status, "approved");
  assert.equal("rationale" in plan.review.by, false);
});

await test("a citation missing its verdict resolves to nothing: counted, the plan stays unreviewed", () => {
  const ledger =
    decisionLine({ id: "dec-0009", planPath: VECTOR_PATH, planRevision: "c6f6084b0e5f" }) + "\n";
  const state = clean(projectPlans([vector()], ledger));
  assert.equal(state.unresolvedDecisions, 1);
  const [plan] = state.plans;
  assert.equal(plan.review.status, "unreviewed");
  assert.deepEqual(plan.history, []);
});

await test("a decision citing a plan that is not on disk counts as unresolved", () => {
  const state = clean(projectPlans([], fixtureLedger));
  assert.equal(state.present, true);
  assert.deepEqual(state.plans, []);
  assert.equal(state.unresolvedDecisions, 1);
});

await test("an invalid-JSON line and a JSON-array line each make the ledger corrupt, at their 1-based numbers counting blanks", () => {
  // Line 1 blank, line 2 invalid JSON, line 3 blank, line 4 an array.
  const state = corrupt(projectPlans([vector()], "\n{not json}\n\n[1, 2]\n"));
  assert.deepEqual(state.corruptLines, [2, 4]);
  // Facts still render; no review is asserted and nothing unresolved is counted.
  assert.equal(state.plans.length, 1);
  assert.equal(state.plans[0].revision, "c6f6084b0e5f");
  assert.equal("review" in state.plans[0], false);
  assert.equal("unresolvedDecisions" in state, false);
});

await test("a null line is corrupt too, and history still fills in the corrupt state", () => {
  const state = corrupt(projectPlans([vector()], `${fixtureLedger}null\n`));
  assert.deepEqual(state.corruptLines, [2]);
  assert.deepEqual(
    state.plans[0].history.map((decision) => decision.id),
    ["dec-0001"],
  );
  assert.equal("review" in state.plans[0], false);
});

await test("an unterminated partial line is held back, and judged once its newline lands", () => {
  const partial = `${fixtureLedger}{"id": "dec-0002", "type": "dec`;
  const held = clean(projectPlans([vector()], partial));
  // Neither corrupt nor a decision: dec-0001 still governs.
  assert.equal(held.plans[0].review.status, "approved");
  assert.equal(held.plans[0].history.length, 1);
  const landed = corrupt(projectPlans([vector()], `${partial}\n`));
  assert.deepEqual(landed.corruptLines, [2]);
});

await test("a complete decision without its final newline is judged", () => {
  const line = decisionLine({
    id: "dec-0002",
    planPath: VECTOR_PATH,
    planRevision: "c6f6084b0e5f",
    decision: "refused",
  });
  const [plan] = clean(projectPlans([vector()], `${fixtureLedger}${line}`)).plans;
  assert.equal(plan.review.status, "refused");
  assert.equal(plan.review.by.id, "dec-0002");
});

await test("a non-grammar file name and an unreadable entry count in skippedFiles and never render", () => {
  const state = clean(
    projectPlans(
      [
        { name: "notes.txt", bytes: vectorBytes },
        { name: "2026-02-30-x.md", bytes: vectorBytes },
        { name: "2026-11-19-unreadable.md", bytes: null },
        vector(),
      ],
      null,
    ),
  );
  assert.deepEqual(
    state.plans.map((plan) => plan.id),
    ["2026-11-18-af3-benchmark"],
  );
  assert.equal(state.skippedFiles, 3);
});

await test("no directory: present false. An empty directory: present true, no plans", () => {
  const absent = clean(projectPlans(null, null));
  assert.equal(absent.present, false);
  assert.deepEqual(absent.plans, []);
  const empty = clean(projectPlans([], null));
  assert.equal(empty.present, true);
  assert.deepEqual(empty.plans, []);
});

await test("a missing notebook leaves every plan unreviewed", () => {
  const state = clean(projectPlans([vector(), second()], null));
  assert.deepEqual(
    state.plans.map((plan) => plan.review.status),
    ["unreviewed", "unreviewed"],
  );
  assert.equal(state.unresolvedDecisions, 0);
});

await test("plans sort by id whatever the listing order; blank ledger lines and plain decisions are ignored", () => {
  const ledger = [
    "",
    '{"id": "dec-0100", "type": "decision", "date": "2026-11-19", "text": "Pick the second plan"}',
    "   ",
    fixtureLedger.trimEnd(),
    "",
  ].join("\n");
  const state = clean(projectPlans([second(), vector()], ledger));
  assert.deepEqual(
    state.plans.map((plan) => plan.id),
    ["2026-11-18-af3-benchmark", "2026-11-19-second"],
  );
  assert.equal(state.plans[0].review.status, "approved");
  assert.equal(state.plans[1].review.status, "unreviewed");
  assert.equal(state.unresolvedDecisions, 0);
});

await test("a plain decision carrying only a rationale is a citation that resolves to nothing: counted", () => {
  // The cards validator's `cites` test: any of the four fields makes it a citation.
  const ledger = decisionLine({ id: "dec-0100", rationale: "Weighed without a plan" }) + "\n";
  const state = clean(projectPlans([vector()], ledger));
  assert.equal(state.unresolvedDecisions, 1);
  assert.equal(state.plans[0].review.status, "unreviewed");
});

await test("an entry of another type carrying a plan path is not a decision line: the notebook pane's business", () => {
  const ledger = JSON.stringify({
    id: "obs-0001",
    type: "observation",
    date: "2026-11-18",
    text: "Saw the plan",
    planPath: VECTOR_PATH,
  });
  const state = clean(projectPlans([vector()], `${ledger}\n`));
  assert.equal(state.unresolvedDecisions, 0);
  assert.equal(state.plans[0].review.status, "unreviewed");
});

await test("the same inputs twice give deep-equal states, and the listing order does not matter", () => {
  const directory = [second(), vector()];
  const a = projectPlans(directory, fixtureLedger);
  const b = projectPlans(directory, fixtureLedger);
  assert.deepEqual(a, b);
  // Fresh graphs, never one shared object.
  assert.notEqual(a, b);
  assert.deepEqual(projectPlans([...directory].reverse(), fixtureLedger), a);
});
