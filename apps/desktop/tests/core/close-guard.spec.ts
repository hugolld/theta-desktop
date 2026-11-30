import { expect, test } from "@playwright/test";
import { parseProcessGroupListing, type LeftoverProcess } from "../helpers/close-guard";

const ENRICHED_COLUMNS = ["pid", "ppid", "pgid", "stat", "etime", "wchan", "command"];
const FALLBACK_COLUMNS = ["pid", "ppid", "pgid", "stat", "etime", "command"];

// The orphan zygote seen on ubuntu-26.04 when the force-crash step leaves a
// Chromium child holding the app's output pipes after a clean main exit.
const orphanZygote: LeftoverProcess = {
  pid: 6471,
  ppid: 6383,
  pgid: 6383,
  stat: "SLl",
  etime: "36:02",
  wchan: "pipe_wait",
  command:
    "/home/runner/work/theta-desktop/theta-desktop/node_modules/electron/dist/electron --type=zygote --no-sandbox",
};

test("parseProcessGroupListing keeps only the requested group from an enriched Linux listing", () => {
  const stdout = [
    "    6471    6383   6383 SLl     36:02    pipe_wait /home/runner/work/theta-desktop/theta-desktop/node_modules/electron/dist/electron --type=zygote --no-sandbox",
    "    6488    6471   6383 SNl     36:02          - /home/runner/work/theta-desktop/theta-desktop/node_modules/electron/dist/electron --type=zygote --no-sandbox",
    "      99       1     99 Ss      00:01      do_exit /usr/libexec/logd",
    "   7654",
  ].join("\n");
  const leftovers = parseProcessGroupListing(stdout, 6383, ENRICHED_COLUMNS);
  expect(leftovers).toHaveLength(2);
  expect(leftovers[0]).toEqual(orphanZygote);
  expect(leftovers[1]).toEqual({
    pid: 6488,
    ppid: 6471,
    pgid: 6383,
    stat: "SNl",
    etime: "36:02",
    wchan: "-",
    command:
      "/home/runner/work/theta-desktop/theta-desktop/node_modules/electron/dist/electron --type=zygote --no-sandbox",
  });
});

test("parseProcessGroupListing maps a fallback row without the wchan column", () => {
  const stdout =
    "  6471  6383  6383 SLl     36:02 /home/runner/work/theta-desktop/theta-desktop/node_modules/electron/dist/electron --type=zygote --no-sandbox";
  expect(parseProcessGroupListing(stdout, 6383, FALLBACK_COLUMNS)).toEqual([
    { ...orphanZygote, wchan: "-" },
  ]);
});
