import assert from "node:assert/strict";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import type { PlanState } from "../contract.ts";
import { planRevisionOf } from "../plan-object.ts";
import { PlanWatcher } from "../watcher.ts";

const PLAN_ID = "2026-11-18-af3-benchmark";
const PLAN_NAME = `${PLAN_ID}.md`;
const PLAN_PATH = `.theta/plans/${PLAN_NAME}`;
const PLAN_TEXT = "# AF3 benchmark plan\n\nFold the five lysozyme variants with AlphaFold3.\n";
const AMENDMENT = "Amended after review.\n";

/** The recorder's own append: one JSON line plus its newline. */
const decision = (id: string, verdict: "approved" | "refused", revision: string) =>
  `${JSON.stringify({
    id,
    type: "decision",
    date: "2026-11-18",
    text: `Weighs ${PLAN_NAME}`,
    planPath: PLAN_PATH,
    planRevision: revision,
    decision: verdict,
  })}\n`;

/** The revision recipe is pinned by plan-object.test.mts; the tests derive theirs. */
const revisionOf = (text: string) => planRevisionOf(Buffer.from(text, "utf8"));

function makeProject(): string {
  return mkdtempSync(path.join(tmpdir(), "theta-plan-watch-"));
}

const plansDir = (project: string) => path.join(project, ".theta", "plans");
const planFile = (project: string) => path.join(plansDir(project), PLAN_NAME);
const notebook = (project: string) => path.join(project, ".theta", "notebook.jsonl");

type Clean = Extract<PlanState, { kind: "ledger-clean" }>;

function clean(state: PlanState): Clean {
  assert.ok(state.kind === "ledger-clean", `expected ledger-clean, got ${state.kind}`);
  return state;
}

/** Waits past the debounce and a watcher-event beat, then returns the latest snapshot. */
async function settle(watcher: PlanWatcher, ms = 600): Promise<PlanState> {
  await new Promise((resolve) => setTimeout(resolve, ms));
  return watcher.snapshot();
}

/** Seeds one unreviewed plan and starts the watcher; the plan text is the vector's shape. */
async function startWithPlan(project: string, states: PlanState[]) {
  mkdirSync(plansDir(project), { recursive: true });
  writeFileSync(planFile(project), PLAN_TEXT, "utf8");
  const watcher = new PlanWatcher(project, (state) => states.push(state));
  await watcher.start();
  // Let the watches arm and any startup event settle before the test counts.
  await settle(watcher, 200);
  return watcher;
}

let project: string;

beforeEach(() => {
  project = makeProject();
});

afterEach(() => {
  rmSync(project, { recursive: true, force: true });
});

await test("no .theta yet: the empty state publishes once; creating .theta/plans with a plan is followed", async () => {
  const states: PlanState[] = [];
  const watcher = new PlanWatcher(project, (state) => states.push(state));
  await watcher.start();
  const empty = clean(await settle(watcher));
  assert.equal(empty.present, false);
  assert.deepEqual(empty.plans, []);
  assert.equal(states.length, 1, `the empty state must publish once (got ${states.length})`);

  mkdirSync(plansDir(project), { recursive: true });
  writeFileSync(planFile(project), PLAN_TEXT, "utf8");
  const followed = clean(await settle(watcher));
  assert.equal(followed.present, true);
  assert.deepEqual(
    followed.plans.map((plan) => [plan.id, plan.revision, plan.review.status]),
    [[PLAN_ID, revisionOf(PLAN_TEXT), "unreviewed"]],
  );
  // The creation itself must fire: the pane's live update hangs on it.
  assert.ok(
    states.some((state) => state.present && state.plans.length === 1),
    `no publish carried the created plan (got ${states.map((s) => s.plans.length)})`,
  );
  watcher.stop();
});

await test("editing a plan changes its revision and notifies exactly once", async () => {
  const states: PlanState[] = [];
  const watcher = await startWithPlan(project, states);
  const before = states.length;
  appendFileSync(planFile(project), AMENDMENT, "utf8");
  const edited = clean(await settle(watcher));
  assert.equal(
    states.length,
    before + 1,
    `expected exactly one publish for the edit (got ${states.length - before})`,
  );
  assert.equal(edited.plans[0].revision, revisionOf(PLAN_TEXT + AMENDMENT));
  assert.notEqual(edited.plans[0].revision, revisionOf(PLAN_TEXT));
  watcher.stop();
});

await test("appending a decision flips the review and notifies", async () => {
  mkdirSync(plansDir(project), { recursive: true });
  writeFileSync(planFile(project), PLAN_TEXT, "utf8");
  writeFileSync(notebook(project), decision("dec-0001", "approved", revisionOf(PLAN_TEXT)), "utf8");
  const states: PlanState[] = [];
  const watcher = new PlanWatcher(project, (state) => states.push(state));
  await watcher.start();
  await settle(watcher, 200);
  const approved = clean(watcher.snapshot());
  assert.equal(approved.plans[0].review.status, "approved");

  const before = states.length;
  appendFileSync(notebook(project), decision("dec-0002", "refused", revisionOf(PLAN_TEXT)));
  const refused = clean(await settle(watcher));
  assert.equal(
    states.length,
    before + 1,
    `expected exactly one publish for the append (got ${states.length - before})`,
  );
  assert.equal(refused.plans[0].review.status, "refused");
  assert.equal(refused.plans[0].review.by.id, "dec-0002");
  assert.deepEqual(
    refused.plans[0].history.map((entry) => entry.id),
    ["dec-0001", "dec-0002"],
  );
  watcher.stop();
});

await test("deleting a plan removes it; a decision that cited it then counts unresolved", async () => {
  mkdirSync(plansDir(project), { recursive: true });
  writeFileSync(planFile(project), PLAN_TEXT, "utf8");
  writeFileSync(notebook(project), decision("dec-0001", "approved", revisionOf(PLAN_TEXT)), "utf8");
  const states: PlanState[] = [];
  const watcher = new PlanWatcher(project, (state) => states.push(state));
  await watcher.start();
  await settle(watcher, 200);

  const before = states.length;
  unlinkSync(planFile(project));
  const gone = clean(await settle(watcher));
  assert.equal(states.length, before + 1);
  assert.equal(gone.present, true);
  assert.deepEqual(gone.plans, []);
  assert.equal(gone.unresolvedDecisions, 1);
  watcher.stop();
});

await test("an untouched re-read publishes nothing", async () => {
  mkdirSync(plansDir(project), { recursive: true });
  writeFileSync(planFile(project), PLAN_TEXT, "utf8");
  writeFileSync(notebook(project), decision("dec-0001", "approved", revisionOf(PLAN_TEXT)), "utf8");
  const states: PlanState[] = [];
  const watcher = new PlanWatcher(project, (state) => states.push(state));
  await watcher.start();
  await settle(watcher, 200);
  const before = states.length;

  // A blank line is a real write the watcher must see, and the projection ignores it.
  const ledger = readFileSync(notebook(project), "utf8");
  writeFileSync(notebook(project), `${ledger}\n`, "utf8");
  assert.equal(clean(await settle(watcher)).unresolvedDecisions, 0);
  assert.equal(
    states.length,
    before,
    `an unchanged state published ${states.length - before} times`,
  );
  watcher.stop();
});

await test("a published state stays frozen after a later change", async () => {
  const states: PlanState[] = [];
  const watcher = await startWithPlan(project, states);
  const published = states.at(-1)!;
  const revision = clean(published).plans[0].revision;
  assert.equal(revision, revisionOf(PLAN_TEXT));

  appendFileSync(planFile(project), AMENDMENT, "utf8");
  const edited = clean(await settle(watcher));
  assert.notEqual(edited.plans[0].revision, revision);
  // The earlier publish is a snapshot: the later edit must not reach into it.
  assert.equal(clean(published).plans[0].revision, revision);
  assert.equal(clean(published).plans[0].text, PLAN_TEXT);
  watcher.stop();
});

await test("stop ends the watch: later edits publish nothing", async () => {
  mkdirSync(plansDir(project), { recursive: true });
  writeFileSync(planFile(project), PLAN_TEXT, "utf8");
  writeFileSync(notebook(project), decision("dec-0001", "approved", revisionOf(PLAN_TEXT)), "utf8");
  const states: PlanState[] = [];
  const watcher = new PlanWatcher(project, (state) => states.push(state));
  await watcher.start();
  await settle(watcher, 200);
  watcher.stop();
  const count = states.length;
  const snapshot = watcher.snapshot();

  appendFileSync(planFile(project), AMENDMENT, "utf8");
  appendFileSync(notebook(project), decision("dec-0002", "refused", "deadbeef0000"));
  await settle(watcher);
  assert.equal(states.length, count);
  assert.equal(watcher.snapshot(), snapshot);
});
