import { watch, type Dirent, type FSWatcher } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import type { PlanState } from "./contract.ts";
import { PLANS_DIR, projectPlans, type PlanFileInput } from "./plans.ts";
import { isPlanPath } from "./plan-object.ts";

/**
 * Watches the project's plan objects and their review ledger, read-only and
 * live. Each tick reads EVERYTHING — every entry under `.theta/plans/`, then
 * `.theta/notebook.jsonl` — and publishes one state derived from that tick's
 * reads alone. Never a plan revision from one tick beside decisions from
 * another: plan files are mutable (a hand edit is a new revision), so there is
 * no offset to accumulate the way the notebook pane does.
 *
 * Three watches, each followed forward through creation, deletion and
 * re-creation: `.theta/plans` for any event when it exists; `.theta` for the
 * notebook, and for `plans` itself appearing or going, whenever `.theta`
 * exists; and the project directory for `.theta` appearing when it does not.
 * Each tick re-arms the watches against what exists now BEFORE it reads, so a
 * change that lands between a read and the arming of a watch is never missed,
 * and a deleted directory's dead watcher is never left behind.
 *
 * Missing files and directories are normal empty states. Other read errors go
 * to `onWatchError`. Only a changed state publishes: the canonical key is the
 * JSON of the deterministic projection. Every published state is a fresh
 * object graph, so earlier states stay frozen.
 */

const DEBOUNCE_MS = 300;

function emptyState(): PlanState {
  return {
    kind: "ledger-clean",
    present: false,
    plans: [],
    skippedFiles: 0,
    unresolvedDecisions: 0,
  };
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

export class PlanWatcher {
  private thetaPath: string | null = null;
  private plansPath: string | null = null;
  private notebookPath: string | null = null;
  private cwdWatcher: FSWatcher | null = null;
  private thetaWatcher: FSWatcher | null = null;
  private plansWatcher: FSWatcher | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private state: PlanState = emptyState();
  private lastKey: string | null = null;
  /** Ticks run one at a time, in order, so an older read never publishes after a newer one. */
  private queue: Promise<void> = Promise.resolve();
  private readonly cwd: string;
  private readonly onChange: (state: PlanState) => void;
  private readonly onWatchError: (error: unknown) => void;

  constructor(
    cwd: string,
    onChange: (state: PlanState) => void,
    onWatchError: (error: unknown) => void = () => {},
  ) {
    this.cwd = cwd;
    this.onChange = onChange;
    this.onWatchError = onWatchError;
  }

  snapshot(): PlanState {
    return this.state;
  }

  async start(): Promise<void> {
    this.thetaPath = path.join(this.cwd, ".theta");
    this.plansPath = path.join(this.thetaPath, "plans");
    this.notebookPath = path.join(this.thetaPath, "notebook.jsonl");
    await this.reread();
  }

  stop(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.cwdWatcher?.close();
    this.thetaWatcher?.close();
    this.plansWatcher?.close();
    this.cwdWatcher = null;
    this.thetaWatcher = null;
    this.plansWatcher = null;
  }

  private scheduleReread(): void {
    if (this.closed || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.reread().catch(() => {});
    }, DEBOUNCE_MS);
  }

  private reread(): Promise<void> {
    const tick = this.queue.then(() => this.tick());
    // The queue goes on even when a tick reports an error.
    this.queue = tick.catch(() => {});
    return tick;
  }

  private async tick(): Promise<void> {
    if (this.closed || !this.plansPath || !this.notebookPath) return;
    // Arm first, read second: a change landing between the reads and the
    // (re)arming of a watch would otherwise sit unseen until some later
    // event. Arming before the reads closes that gap — everything after this
    // point is reported and schedules another tick.
    await this.syncWatchers();
    let directory: PlanFileInput[] | null;
    let ledgerText: string | null;
    try {
      directory = await this.readPlans(this.plansPath);
      ledgerText = await this.readLedger(this.notebookPath);
    } catch (error) {
      this.onWatchError(error);
      return;
    }
    this.publish(projectPlans(directory, ledgerText));
  }

  /** Every entry with its bytes; null when `.theta/plans/` does not exist. */
  private async readPlans(plansPath: string): Promise<PlanFileInput[] | null> {
    let entries: Dirent[];
    try {
      entries = await readdir(plansPath, { withFileTypes: true });
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
    return Promise.all(
      entries.map(async (entry): Promise<PlanFileInput> => {
        // Only a regular file whose name is a grammatical plan path is read;
        // anything else is listed with no bytes and counts as skipped, so a
        // large stray file never costs its bytes on every tick.
        if (!entry.isFile() || !isPlanPath(PLANS_DIR + entry.name))
          return { name: entry.name, bytes: null };
        try {
          return { name: entry.name, bytes: await readFile(path.join(plansPath, entry.name)) };
        } catch {
          return { name: entry.name, bytes: null };
        }
      }),
    );
  }

  /** The ledger's text; null when the notebook does not exist. */
  private async readLedger(notebookPath: string): Promise<string | null> {
    try {
      return await readFile(notebookPath, "utf8");
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  private publish(state: PlanState): void {
    if (this.closed) return;
    const key = JSON.stringify(state);
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.state = state;
    this.onChange(state);
  }

  /** Re-arms the three watches against what exists now; runs before every read. */
  private async syncWatchers(): Promise<void> {
    if (this.closed || !this.thetaPath || !this.plansPath) return;
    let thetaExists = false;
    let plansExists = false;
    try {
      thetaExists = (await stat(this.thetaPath)).isDirectory();
      plansExists = thetaExists && (await stat(this.plansPath)).isDirectory();
    } catch (error) {
      if (!isMissing(error)) this.onWatchError(error);
    }
    if (this.closed) return;
    if (thetaExists) {
      this.cwdWatcher?.close();
      this.cwdWatcher = null;
      if (!this.thetaWatcher) this.watchTheta();
      if (plansExists) {
        if (!this.plansWatcher) this.watchPlans();
      } else {
        this.plansWatcher?.close();
        this.plansWatcher = null;
      }
      return;
    }
    this.thetaWatcher?.close();
    this.thetaWatcher = null;
    this.plansWatcher?.close();
    this.plansWatcher = null;
    if (!this.cwdWatcher) this.watchProjectDir();
  }

  private watchProjectDir(): void {
    if (this.closed || this.cwdWatcher) return;
    try {
      // `.theta` may not exist yet; the project directory reports its arrival.
      this.cwdWatcher = watch(this.cwd, { persistent: false }, (_event, fileName) => {
        if (fileName === ".theta" || fileName === null) this.scheduleReread();
      });
      this.cwdWatcher.on("error", (error) => this.onWatchError(error));
    } catch (error) {
      this.cwdWatcher = null;
      this.onWatchError(error);
    }
  }

  private watchTheta(): void {
    if (this.closed || this.thetaWatcher || !this.thetaPath) return;
    try {
      this.thetaWatcher = watch(this.thetaPath, { persistent: false }, (_event, fileName) => {
        // The notebook, and `plans` itself appearing or going.
        if (fileName === null || fileName === "notebook.jsonl" || fileName === "plans")
          this.scheduleReread();
      });
      this.thetaWatcher.on("error", (error) => this.onWatchError(error));
    } catch (error) {
      this.thetaWatcher = null;
      this.onWatchError(error);
    }
  }

  private watchPlans(): void {
    if (this.closed || this.plansWatcher || !this.plansPath) return;
    try {
      // Any event: plans are mutable, and a rename or a delete is a new state.
      this.plansWatcher = watch(this.plansPath, { persistent: false }, () => this.scheduleReread());
      this.plansWatcher.on("error", (error) => this.onWatchError(error));
    } catch (error) {
      this.plansWatcher = null;
      this.onWatchError(error);
    }
  }
}
