import { expect, test } from "@playwright/test";
import {
  classifyCloseTimeout,
  confirmReap,
  parseProcessGroupListing,
  type LeftoverProcess,
} from "../helpers/close-guard";

const ENRICHED_COLUMNS = ["pid", "ppid", "pgid", "stat", "etime", "wchan", "command"];
const FALLBACK_COLUMNS = ["pid", "ppid", "pgid", "stat", "etime", "command"];

// The leftover row from CI run 46365365751 (ubuntu-26.04): a Chromium zygote left
// by the force-crash step, holding the app's output pipes after a clean main exit.
const orphanZygote: LeftoverProcess = {
  pid: 6554,
  ppid: 1,
  pgid: 6468,
  stat: "Il",
  etime: "00:31",
  wchan: "do_exit",
  command:
    "/home/runner/work/theta-desktop/theta-desktop/node_modules/electron/dist/electron --type=zygote --no-sandbox",
};

test("classifyCloseTimeout throws while the main process runs, whatever the leftovers say", () => {
  expect(
    classifyCloseTimeout({
      exitCode: null,
      signalCode: null,
      tolerateOrphanChildren: true,
      listing: { status: "listed", leftovers: [orphanZygote] },
    }),
  ).toEqual({ action: "throw", reason: "the main process is still running" });
});

test("classifyCloseTimeout throws when the main process died to a signal", () => {
  expect(
    classifyCloseTimeout({
      exitCode: null,
      signalCode: "SIGKILL",
      tolerateOrphanChildren: true,
      listing: { status: "listed", leftovers: [orphanZygote] },
    }),
  ).toEqual({ action: "throw", reason: "the main process died to a signal (SIGKILL)" });
});

test("classifyCloseTimeout throws when the main process exited nonzero", () => {
  expect(
    classifyCloseTimeout({
      exitCode: 1,
      signalCode: null,
      tolerateOrphanChildren: true,
      listing: { status: "listed", leftovers: [orphanZygote] },
    }),
  ).toEqual({ action: "throw", reason: "the main process exited with code 1" });
});

test("classifyCloseTimeout throws when the leftover listing is unavailable", () => {
  expect(
    classifyCloseTimeout({
      exitCode: 0,
      signalCode: null,
      tolerateOrphanChildren: true,
      listing: { status: "unavailable", reason: "ps failed: boom" },
    }),
  ).toEqual({ action: "throw", reason: "the leftover listing failed (ps failed: boom)" });
});

test("classifyCloseTimeout throws when no leftover process holds the pipes", () => {
  expect(
    classifyCloseTimeout({
      exitCode: 0,
      signalCode: null,
      tolerateOrphanChildren: true,
      listing: { status: "listed", leftovers: [] },
    }),
  ).toEqual({
    action: "throw",
    reason: "no leftover process holds its pipes, so the hang is elsewhere",
  });
});

test("classifyCloseTimeout throws for exit 0 orphans without the opt-in", () => {
  expect(
    classifyCloseTimeout({
      exitCode: 0,
      signalCode: null,
      tolerateOrphanChildren: false,
      listing: { status: "listed", leftovers: [orphanZygote] },
    }),
  ).toEqual({ action: "throw", reason: "orphan tolerance is not enabled for this close" });
});

test("classifyCloseTimeout chooses the reap path for exit 0 orphans under the opt-in", () => {
  expect(
    classifyCloseTimeout({
      exitCode: 0,
      signalCode: null,
      tolerateOrphanChildren: true,
      listing: { status: "listed", leftovers: [orphanZygote, orphanZygote] },
    }),
  ).toEqual({ action: "reap", leftovers: [orphanZygote, orphanZygote] });
});

test("parseProcessGroupListing keeps only the requested group from an enriched Linux listing", () => {
  const stdout = [
    "  6554      1  6468 Il     00:31     do_exit /home/runner/work/theta-desktop/theta-desktop/node_modules/electron/dist/electron --type=zygote --no-sandbox",
    "  6555   6554  6468 Zl     00:31          - /home/runner/work/theta-desktop/theta-desktop/node_modules/electron/dist/electron --type=zygote --no-sandbox",
    "      99       1     99 Ss      00:01      do_exit /usr/libexec/logd",
    "   7654",
  ].join("\n");
  const leftovers = parseProcessGroupListing(stdout, 6468, ENRICHED_COLUMNS);
  expect(leftovers).toHaveLength(2);
  expect(leftovers[0]).toEqual(orphanZygote);
  expect(leftovers[1]).toEqual({
    pid: 6555,
    ppid: 6554,
    pgid: 6468,
    stat: "Zl",
    etime: "00:31",
    wchan: "-",
    command:
      "/home/runner/work/theta-desktop/theta-desktop/node_modules/electron/dist/electron --type=zygote --no-sandbox",
  });
});

test("parseProcessGroupListing maps a fallback row without the wchan column", () => {
  const stdout =
    "  6554      1  6468 Il     00:31 /home/runner/work/theta-desktop/theta-desktop/node_modules/electron/dist/electron --type=zygote --no-sandbox";
  expect(parseProcessGroupListing(stdout, 6468, FALLBACK_COLUMNS)).toEqual([
    { ...orphanZygote, wchan: "-" },
  ]);
});

test("confirmReap keeps the decision once the group is confirmed gone", () => {
  const reap = classifyCloseTimeout({
    exitCode: 0,
    signalCode: null,
    tolerateOrphanChildren: true,
    listing: { status: "listed", leftovers: [orphanZygote] },
  });
  expect(confirmReap(reap, true, 452)).toEqual(reap);
});

test("confirmReap throws when the group outlives the SIGKILL", () => {
  const reap = classifyCloseTimeout({
    exitCode: 0,
    signalCode: null,
    tolerateOrphanChildren: true,
    listing: { status: "listed", leftovers: [orphanZygote] },
  });
  expect(confirmReap(reap, false, 3000)).toEqual({
    action: "throw",
    reason: "the group was not confirmed gone 3000 ms after SIGKILL",
  });
});

test("confirmReap throws when the reap was not checked", () => {
  const reap = classifyCloseTimeout({
    exitCode: 0,
    signalCode: null,
    tolerateOrphanChildren: true,
    listing: { status: "listed", leftovers: [orphanZygote] },
  });
  expect(confirmReap(reap, null, 0)).toEqual({
    action: "throw",
    reason: "the group was not confirmed gone 0 ms after SIGKILL",
  });
});

test("confirmReap never overrides a throw decision", () => {
  const rejected = classifyCloseTimeout({
    exitCode: 1,
    signalCode: null,
    tolerateOrphanChildren: true,
    listing: { status: "listed", leftovers: [orphanZygote] },
  });
  expect(confirmReap(rejected, true, 452)).toEqual(rejected);
});
