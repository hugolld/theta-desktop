import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { isCalendarDate, isPlanPath, isPlanSlug, planRevisionOf } from "../plan-object.ts";

const vector = readFileSync(fileURLToPath(new URL("./fixtures/plan-vector.md", import.meta.url)));

await test("the vector pin: plan-vector.md digests to the revision its committed decision cites", () => {
  // The literal is theta-agent's fixture decision's, not a value computed here.
  assert.equal(planRevisionOf(vector), "c6f6084b0e5f");
});

await test("the recipe is the first 12 hex of sha256 over the raw bytes", () => {
  // FIPS 180-2's own vector: sha256("abc") = ba7816bf8f01cfea...
  assert.equal(planRevisionOf(new TextEncoder().encode("abc")), "ba7816bf8f01");
});

await test("grammar: a recorded plan path needs a calendar date and a lowercase kebab slug", () => {
  assert.equal(isPlanPath(".theta/plans/2026-11-18-af3-benchmark.md"), true);
  // Not a calendar date: 2026-02-30 rolls over instead of refusing.
  assert.equal(isCalendarDate("2026-02-30"), false);
  assert.equal(isPlanPath(".theta/plans/2026-02-30-x.md"), false);
  // The slug cap is 48.
  assert.equal(isPlanSlug("a".repeat(48)), true);
  assert.equal(isPlanSlug("a".repeat(49)), false);
  assert.equal(isPlanPath(`.theta/plans/2026-11-18-${"a".repeat(49)}.md`), false);
  assert.equal(isPlanPath(".theta/plans/2026-11-18-AF3-Benchmark.md"), false);
  // A trailing newline never rides along.
  assert.equal(isPlanSlug("af3-benchmark\n"), false);
  assert.equal(isPlanPath(".theta/plans/2026-11-18-af3-benchmark\n.md"), false);
  assert.equal(isPlanPath(".theta/plans/2026-11-18-af3-benchmark.md\n"), false);
});
