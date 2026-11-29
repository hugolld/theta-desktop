import { defineService, type ReplicatedState } from "@earendil-works/chord";

/**
 * The plan object's schema is theta-agent's (MIT): spec #200's chain.
 * `extensions/lib/plan-object.ts` holds the citation grammar and the revision
 * digest, `extensions/notebook-cards.ts` the plan-citing decision entry
 * (spec #202), and two readers hold the rule that decides a plan's review
 * (spec #203): the plan-review gate's `durable-approval` check in
 * `extensions/plan-review-gate.ts` and the recorder's `--plan-decision` in
 * `skills/theta-notebook/scripts/notebook.py`. The types here are a deliberate
 * duplicate for the pane: theta-desktop takes no dependency on theta-agent, and
 * the shape may not fork (theta-agent ADR 0002's "do not invent a parallel
 * schema").
 */

/**
 * The two verdicts a plan-review decision records. Both are provenance: an
 * approval and a refusal cite the plan the same way.
 */
export const DECISION_VERDICTS = ["approved", "refused"] as const;

export type DecisionVerdict = (typeof DECISION_VERDICTS)[number];

/**
 * One plan-review decision as the recorder writes it: a `decision` entry citing
 * the plan it weighs. A decision counts by the rule both readers hold: its
 * path, its revision and its verdict. The entry's id, date, text and rationale
 * are the cards validator's business, so they render when they are strings and
 * are empty when the recorded line carries none.
 */
export interface PlanDecision {
  id: string;
  date: string;
  text: string;
  /** The plan's recorded path: `.theta/plans/<plan-id>.md`. */
  planPath: string;
  /** The revision the decision weighed: the plan file's digest at decision time. */
  planRevision: string;
  decision: DecisionVerdict;
  rationale?: string;
}

/**
 * Where a plan stands with the plan-review gate, by the readers' rule: the
 * latest decision citing the plan at its CURRENT revision decides. An approval
 * there passes the stop with no dialog and a refusal refuses it with no dialog.
 * No decision at the current revision means the stop asks.
 */
export type PlanReview =
  | { status: "approved"; by: PlanDecision }
  | { status: "refused"; by: PlanDecision }
  /** Decisions cite the plan, none at its current revision: the plan changed after its last review. */
  | { status: "stale"; last: PlanDecision }
  /** No decision ever cited the plan. */
  | { status: "unreviewed" };

/** A plan object as the pane reads it from disk: the file's facts, before any verdict. */
export interface PlanRecord {
  /** The plan id: `<YYYY-MM-DD>-<slug>`, the file's stem. */
  id: string;
  /** The recorded path: the form every plan operation reports. */
  path: string;
  /** The current revision: the first 12 hex of the sha256 over the file's bytes. */
  revision: string;
  /** The plan's Markdown source, decoded as UTF-8. */
  text: string;
  /** Every decision citing this plan, journal order. */
  history: PlanDecision[];
}

/**
 * What the pane renders. The ledger's integrity decides whether any review is
 * asserted: the gate refuses the stop over a corrupt ledger before it reads an
 * approval, so a corrupt state carries no review at all. "Corrupt ledger plus
 * an approved badge" cannot be constructed.
 */
export type PlanState =
  | {
      kind: "ledger-clean";
      /** False when no `.theta/plans/` directory exists in this project. */
      present: boolean;
      /** Sorted by plan id. */
      plans: (PlanRecord & { review: PlanReview })[];
      /** Entries under `.theta/plans/` outside the plan-id grammar or unreadable; never rendered as plans, always counted. */
      skippedFiles: number;
      /** Plan-citing decision lines that resolve to no plan on disk; never rendered, always counted. */
      unresolvedDecisions: number;
    }
  | {
      kind: "ledger-corrupt";
      present: boolean;
      plans: PlanRecord[];
      skippedFiles: number;
      /** 1-based line numbers of the non-blank ledger lines that are not JSON objects. */
      corruptLines: number[];
    };

export interface PlanService {
  state: ReplicatedState<PlanState>;
}

export const Plans = defineService<PlanService>("theta.plan.v1");
