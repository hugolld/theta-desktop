import type {
  DecisionVerdict,
  PlanDecision,
  PlanRecord,
  PlanReview,
  PlanState,
} from "./contract.ts";
import { isPlanPath, PLAN_REVISION_RE, planRevisionOf } from "./plan-object.ts";

/**
 * The plan projection: pure, no I/O. The watcher hands it one tick's reads
 * (the `.theta/plans/` entries and the notebook text) and it derives the
 * whole state from those alone. Same inputs give deep-equal outputs, whatever
 * order the directory listing arrived in: plans sort by id and history keeps
 * journal order.
 *
 * The verdict follows theta-agent's two readers, not the cards validator. The
 * plan-review gate's `durable-approval` check (`extensions/plan-review-gate.ts`)
 * and the recorder's `--plan-decision` (`skills/theta-notebook/scripts/
 * notebook.py`) both count a line as a plan-review decision iff it is a
 * `decision` entry citing a grammatical plan path, a 12-hex revision and a
 * verdict; the latest such line at the plan's CURRENT revision decides. Nothing
 * else about the line is tested here: the entry grammar (ids, dates, the
 * rationale's shape) is the cards validator's business.
 */

export interface PlanFileInput {
  name: string;
  /** Null when the entry was listed but is not a readable regular file. */
  bytes: Uint8Array | null;
}

/** `directory` is null when `.theta/plans/` does not exist; `ledgerText` is null when the notebook does not exist. */
export function projectPlans(
  directory: readonly PlanFileInput[] | null,
  ledgerText: string | null,
): PlanState {
  const plans: PlanRecord[] = [];
  let skippedFiles = 0;
  for (const entry of directory ?? []) {
    const path = PLANS_DIR + entry.name;
    // The same bar the plan operations hold, applied to the file's full
    // recorded path: anything else under `.theta/plans/` is not a plan.
    if (entry.bytes === null || !isPlanPath(path)) {
      skippedFiles += 1;
      continue;
    }
    plans.push({
      id: entry.name.slice(0, -".md".length),
      path,
      revision: planRevisionOf(entry.bytes),
      text: utf8.decode(entry.bytes),
      history: [],
    });
  }
  plans.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const ledger = readLedger(ledgerText);
  const byPath = new Map(plans.map((plan) => [plan.path, plan]));
  let unresolved = ledger.unresolved;
  for (const decision of ledger.decisions) {
    const plan = byPath.get(decision.planPath);
    if (plan) plan.history.push(decision);
    else unresolved += 1;
  }

  // Fail closed: the gate refuses the stop over a corrupt ledger before it
  // reads an approval, so no review is asserted here either. The plans' facts
  // and history still render.
  if (ledger.corruptLines.length > 0) {
    return {
      kind: "ledger-corrupt",
      present: directory !== null,
      plans,
      skippedFiles,
      corruptLines: ledger.corruptLines,
    };
  }
  return {
    kind: "ledger-clean",
    present: directory !== null,
    plans: plans.map((plan) => ({ ...plan, review: reviewOf(plan) })),
    skippedFiles,
    unresolvedDecisions: unresolved,
  };
}

export const PLANS_DIR = ".theta/plans/";
const utf8 = new TextDecoder();

/** The four fields that make a decision entry cite a plan — the cards validator's own `cites` test. */
const CITATION_FIELDS = ["planPath", "planRevision", "decision", "rationale"] as const;

interface LedgerRead {
  /** Every plan-review decision, journal order. */
  decisions: PlanDecision[];
  /** Decision lines that carry a citation but fail the readers' predicate. */
  unresolved: number;
  /** 1-based numbers of the complete non-blank lines that are not JSON objects. */
  corruptLines: number[];
}

/** The readers' predicate (rule 1), applied to one parsed entry. */
function toPlanDecision(record: Record<string, unknown>): PlanDecision | null {
  if (record.type !== "decision") return null;
  if (typeof record.planPath !== "string" || !isPlanPath(record.planPath)) return null;
  if (typeof record.planRevision !== "string" || !PLAN_REVISION_RE.test(record.planRevision))
    return null;
  if (record.decision !== "approved" && record.decision !== "refused") return null;
  const rationale =
    typeof record.rationale === "string" && record.rationale !== "" ? record.rationale : undefined;
  return {
    id: typeof record.id === "string" ? record.id : "",
    date: typeof record.date === "string" ? record.date : "",
    text: typeof record.text === "string" ? record.text : "",
    planPath: record.planPath,
    planRevision: record.planRevision,
    decision: record.decision as DecisionVerdict,
    ...(rationale === undefined ? {} : { rationale }),
  };
}

type ParsedLine = Record<string, unknown> | "corrupt";

/** Rule 3: a line that fails `JSON.parse` or is not a JSON object (null and arrays included) is corrupt. */
function parseLine(line: string): ParsedLine {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return "corrupt";
  }
  return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : "corrupt";
}

function readLedger(text: string | null): LedgerRead {
  // No notebook leaves no decision to find: a fresh empty read, like any other.
  if (text === null) return { decisions: [], unresolved: 0, corruptLines: [] };
  const lines = text.split("\n");
  // The element after the last newline: "" when the ledger ends with a newline.
  const tail = lines.pop() ?? "";
  const judged: { line: string; number: number }[] = [];
  for (let index = 0; index < lines.length; index++) {
    judged.push({ line: lines[index], number: index + 1 });
  }
  // Rule 4: an unterminated tail is held back — neither corrupt nor a
  // decision — unless it already parses as a JSON object, which means the
  // line is complete and merely lacks its final newline.
  if (tail.trim() !== "" && parseLine(tail) !== "corrupt") {
    judged.push({ line: tail, number: lines.length + 1 });
  }

  const read: LedgerRead = { decisions: [], unresolved: 0, corruptLines: [] };
  for (const { line, number } of judged) {
    // Blank lines ride along: the recorder and the gate skip them too, and
    // the line numbers stay the file's.
    if (line.trim() === "") continue;
    const parsed = parseLine(line);
    if (parsed === "corrupt") {
      read.corruptLines.push(number);
      continue;
    }
    const decision = toPlanDecision(parsed);
    if (decision) {
      read.decisions.push(decision);
    } else if (
      parsed.type === "decision" &&
      CITATION_FIELDS.some((field) => parsed[field] !== undefined)
    ) {
      // Rule 5: a citation that resolves to nothing is counted, never dropped.
      read.unresolved += 1;
    }
    // A plain decision is the notebook pane's business: ignored here.
  }
  return read;
}

/** The readers' rule for one plan: the LAST decision citing its current revision decides. */
function reviewOf(plan: PlanRecord): PlanReview {
  let governing: PlanDecision | undefined;
  let last: PlanDecision | undefined;
  for (const decision of plan.history) {
    last = decision;
    if (decision.planRevision === plan.revision) governing = decision;
  }
  if (governing) return { status: governing.decision, by: governing };
  if (last) return { status: "stale", last };
  return { status: "unreviewed" };
}
