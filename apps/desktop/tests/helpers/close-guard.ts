import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface LeftoverProcess {
  readonly pid: number;
  readonly ppid: number;
  readonly pgid: number;
  readonly stat: string;
  readonly etime: string;
  readonly wchan: string;
  readonly command: string;
}

// ps -A -o with a trailing = on every column prints one header-free row per process.
const PS_FORMATS = [
  {
    format: "pid=,ppid=,pgid=,stat=,etime=,wchan:20=,command=",
    columns: ["pid", "ppid", "pgid", "stat", "etime", "wchan", "command"],
  },
  // macOS ps has no wchan keyword, so retry without it.
  {
    format: "pid=,ppid=,pgid=,stat=,etime=,command=",
    columns: ["pid", "ppid", "pgid", "stat", "etime", "command"],
  },
] as const;

export function parseProcessGroupListing(
  stdout: string,
  groupId: number,
  columns: readonly string[],
): LeftoverProcess[] {
  const pgidIndex = columns.indexOf("pgid");
  const commandIndex = columns.length - 1;
  const leftovers: LeftoverProcess[] = [];
  for (const row of stdout.split("\n")) {
    const tokens = row.trim().split(/\s+/);
    if (tokens.length < columns.length || tokens[pgidIndex] !== String(groupId)) continue;
    const token = (column: string): string => {
      const index = columns.indexOf(column);
      return index === -1 ? "-" : (tokens[index] ?? "");
    };
    leftovers.push({
      pid: Number(token("pid")),
      ppid: Number(token("ppid")),
      pgid: Number(token("pgid")),
      stat: token("stat"),
      etime: token("etime"),
      wchan: token("wchan"),
      command: tokens.slice(commandIndex).join(" "),
    });
  }
  return leftovers;
}

export type ProcessGroupListing =
  | { readonly status: "listed"; readonly leftovers: readonly LeftoverProcess[] }
  | { readonly status: "unavailable"; readonly reason: string };

export async function listProcessGroup(groupId: number | undefined): Promise<ProcessGroupListing> {
  if (groupId === undefined || process.platform === "win32") {
    return { status: "unavailable", reason: "not listed on this platform" };
  }
  let lastFailure: string | undefined;
  for (const { format, columns } of PS_FORMATS) {
    try {
      const { stdout } = await execFileAsync("ps", ["-A", "-o", format], { timeout: 5_000 });
      return { status: "listed", leftovers: parseProcessGroupListing(stdout, groupId, columns) };
    } catch (error) {
      lastFailure = String(error);
    }
  }
  return { status: "unavailable", reason: `ps failed: ${lastFailure}` };
}

export async function waitForProcessGroupExit(
  groupId: number,
  timeoutMs = 3_000,
): Promise<boolean | null> {
  if (process.platform === "win32") return null;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      process.kill(-groupId, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException | undefined)?.code === "ESRCH") return true;
      // Any other error (EPERM) still means group members exist; keep polling.
    }
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

export type CloseTimeoutDecision =
  | { readonly action: "reap"; readonly leftovers: readonly LeftoverProcess[] }
  | { readonly action: "throw"; readonly reason: string };

export function classifyCloseTimeout(input: {
  exitCode: number | null;
  signalCode: NodeJS.Signals | null;
  tolerateOrphanChildren: boolean;
  listing: ProcessGroupListing;
}): CloseTimeoutDecision {
  const { exitCode, signalCode, tolerateOrphanChildren, listing } = input;
  const throwDecision = (reason: string): CloseTimeoutDecision => ({ action: "throw", reason });
  if (exitCode === null && signalCode === null) {
    return throwDecision("the main process is still running");
  }
  if (signalCode !== null) {
    return throwDecision(`the main process died to a signal (${signalCode})`);
  }
  if (exitCode !== 0) {
    return throwDecision(`the main process exited with code ${exitCode}`);
  }
  if (listing.status === "unavailable") {
    return throwDecision(`the leftover listing failed (${listing.reason})`);
  }
  if (listing.leftovers.length === 0) {
    return throwDecision("no leftover process holds its pipes, so the hang is elsewhere");
  }
  if (!tolerateOrphanChildren) {
    return throwDecision("orphan tolerance is not enabled for this close");
  }
  return { action: "reap", leftovers: listing.leftovers };
}

export function confirmReap(
  decision: CloseTimeoutDecision,
  reaped: boolean | null,
  reapMs: number,
): CloseTimeoutDecision {
  if (decision.action === "throw" || reaped === true) return decision;
  return {
    action: "throw",
    reason: `the group was not confirmed gone ${reapMs} ms after SIGKILL`,
  };
}
