import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { appendFile, mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test, type FrameLocator, type Page } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";
import { expectExtensionViewReady } from "../helpers/desktop-extension-fixture";

const PROVIDER_ID = "plan-test";
const MODEL_ID = "scripted";

const extensionDirectory = resolve(__dirname, "../../../../extensions/theta-plan");

async function openPlans(window: Page): Promise<FrameLocator> {
  const workbench = window.getByTestId("workbench");
  if (!(await workbench.isVisible())) await window.getByTestId("toggle-side-panel").click();
  const chooser = window.getByTestId("workbench-chooser");
  if (!(await chooser.isVisible())) await window.getByTestId("workbench-add-tab").click();
  await chooser.getByRole("button", { name: "Plans", exact: true }).click();
  const frame = window.frameLocator('[data-testid="extension-view-frame"]');
  await expect(frame.getByRole("heading", { name: "Plans", exact: true })).toBeVisible();
  await expectExtensionViewReady(window);
  return frame;
}

// The pane needs a running session (its watcher starts on session_start), not model
// output: the scripted provider only answers so the thread starts hermetically.
const scriptedProvider = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default function scriptedProvider(pi) {
  pi.registerProvider("${PROVIDER_ID}", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "${PROVIDER_ID}",
    models: [{
      id: "${MODEL_ID}",
      name: "Scripted plans",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 200000,
      maxTokens: 4096,
    }],
    streamSimple(model) {
      const message = {
        role: "assistant",
        content: [{ type: "text", text: "Noted." }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 10,
          output: 1,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 11,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop",
        timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      void (async () => {
        await wait(100);
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "text_delta", contentIndex: 0, delta: "Noted.", partial: message });
        stream.push({ type: "done", reason: message.stopReason, message });
      })();
      return stream;
    },
  });
}
`;

const PLAN_A_ID = "2026-11-18-af3-benchmark";
const PLAN_A_NAME = `${PLAN_A_ID}.md`;
const PLAN_A_PATH = `.theta/plans/${PLAN_A_NAME}`;
const PLAN_B_ID = "2026-11-19-second-object";
const PLAN_B_NAME = `${PLAN_B_ID}.md`;
const PLAN_B_PATH = `.theta/plans/${PLAN_B_NAME}`;
const PLAN_B_TEXT = "# Second plan\n\nWatch a second plan move through review.\n";

/** The committed vector, copied byte-identical from theta-agent; its decision approves it. */
const planVectorBytes = readFileSync(
  resolve(__dirname, "../../../../extensions/theta-plan/test/fixtures/plan-vector.md"),
);

/** Every expected revision is computed here, never hardcoded: first 12 hex of sha256. */
const revisionOf = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex").slice(0, 12);
const planARevision = revisionOf(planVectorBytes);
const planBRevision = revisionOf(Buffer.from(PLAN_B_TEXT, "utf8"));

const decisionLine = (
  id: string,
  planPath: string,
  revision: string,
  decision: "approved" | "refused",
  rationale?: string,
) =>
  `${JSON.stringify({
    id,
    type: "decision",
    date: "2026-11-18",
    text: `Weighs ${planPath}`,
    planPath,
    planRevision: revision,
    decision,
    rationale,
  })}\n`;

async function launchWithPlans(options: { readonly seed: boolean }) {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspace = await makeWorkspace("plan-pane");
  if (options.seed) {
    await mkdir(join(workspace, ".theta", "plans"), { recursive: true });
    await writeFile(join(workspace, ".theta", "plans", PLAN_A_NAME), planVectorBytes);
    await writeFile(join(workspace, ".theta", "plans", PLAN_B_NAME), PLAN_B_TEXT, "utf8");
    await writeFile(
      join(workspace, ".theta", "plans", "notes.txt"),
      "Not a plan object.\n",
      "utf8",
    );
    await writeFile(
      join(workspace, ".theta", "notebook.jsonl"),
      decisionLine(
        "dec-0001",
        PLAN_A_PATH,
        planARevision,
        "approved",
        "Digest matches the plan on disk",
      ),
      "utf8",
    );
  }
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: PROVIDER_ID,
      defaultModel: MODEL_ID,
      enabledModels: [`${PROVIDER_ID}/${MODEL_ID}`],
      packages: [],
      extensions: [join(extensionDirectory, "index.ts")],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  await writeProjectExtension(workspace, "scripted-provider.ts", scriptedProvider);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspace],
    scrubProviderEnv: true,
    testMode: "background",
  });
  return { harness, workspace };
}

test("the Plans pane renders plan objects, their revisions and plan-review decisions, and follows edits live", async () => {
  test.setTimeout(90_000);
  const { harness, workspace } = await launchWithPlans({ seed: true });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspace);
    await window
      .getByRole("complementary")
      .getByRole("button", { name: "New thread", exact: true })
      .click();
    await window.getByLabel("New thread prompt", { exact: true }).fill("Start the plan review");
    await window.getByRole("button", { name: "Start thread", exact: true }).click();
    await expect(window.locator(".chat-header__title")).toBeVisible();
    await expect(window.locator(".timeline-item--assistant .message__content").last()).toHaveText(
      "Noted.",
    );

    const frame = await openPlans(window);
    const cards = frame.getByTestId("plan-card");
    const planA = cards.filter({ hasText: PLAN_A_ID });
    const planB = cards.filter({ hasText: PLAN_B_ID });

    // Seeded: the vector plan (approved at its computed revision), an unreviewed
    // second plan, and one non-plan file that only counts.
    await expect(frame.getByTestId("plan-status")).toHaveText("2 plans · 1 file not shown");
    await expect(cards).toHaveCount(2);
    await expect(planA).toHaveAttribute("data-id", PLAN_A_ID);
    await expect(planA).toHaveAttribute("data-revision", planARevision);
    await expect(planA).toHaveAttribute("data-status", "approved");
    await expect(planA.getByTestId("plan-review")).toHaveAttribute("data-s", "approved");
    await expect(planA.getByTestId("plan-review")).toHaveText("Approved");
    await expect(planA.locator(".plan-revision code")).toHaveText(planARevision);
    await expect(planA.getByTestId("plan-decision")).toHaveCount(1);
    await expect(planA.getByTestId("plan-decision")).toHaveText(
      new RegExp(`^dec-0001 · approved · at ${planARevision} · current revision`),
    );
    await expect(planA.locator(".plan-rationale")).toHaveText("Digest matches the plan on disk");
    await expect(planB).toHaveAttribute("data-id", PLAN_B_ID);
    await expect(planB).toHaveAttribute("data-revision", planBRevision);
    await expect(planB).toHaveAttribute("data-status", "unreviewed");
    await expect(planB.getByTestId("plan-review")).toHaveText("Not reviewed");

    // Open the plan's text; the source renders as plain text.
    await planA.locator("details.plan-text summary").click();
    await expect(planA.locator("pre.plan-body")).toContainText(
      "Fold the five lysozyme variants with AlphaFold3",
    );

    // A recorder append flips the second plan live.
    await appendFile(
      join(workspace, ".theta", "notebook.jsonl"),
      decisionLine("dec-0002", PLAN_B_PATH, planBRevision, "approved"),
    );
    await expect(planB).toHaveAttribute("data-status", "approved");
    await expect(planB.getByTestId("plan-review")).toHaveText("Approved");
    await expect(planB.getByTestId("plan-decision")).toHaveCount(1);
    await expect(planB.getByTestId("plan-decision")).toContainText("current revision");

    // A hand edit is a new revision: the approval no longer governs, and the
    // open disclosure survives the rebuild with the amended source.
    const amendedRevision = revisionOf(
      Buffer.concat([planVectorBytes, Buffer.from("Amended after review.\n", "utf8")]),
    );
    await appendFile(join(workspace, ".theta", "plans", PLAN_A_NAME), "Amended after review.\n");
    await expect(planA).toHaveAttribute("data-status", "stale");
    await expect(planA).toHaveAttribute("data-revision", amendedRevision);
    await expect(planA.getByTestId("plan-review")).toHaveText("Changed since review");
    await expect(planA.getByTestId("plan-decision")).toContainText("earlier revision");
    await expect(planA.locator("details.plan-text")).toHaveAttribute("open", "");
    await expect(planA.locator("pre.plan-body")).toContainText("Amended after review.");

    // A refusal at the new revision governs: the later decision wins.
    await appendFile(
      join(workspace, ".theta", "notebook.jsonl"),
      decisionLine("dec-0003", PLAN_A_PATH, amendedRevision, "refused"),
    );
    await expect(planA).toHaveAttribute("data-status", "refused");
    await expect(planA.getByTestId("plan-review")).toHaveText("Refused");
    await expect(planA.getByTestId("plan-decision")).toHaveCount(2);
    await expect(planA.getByTestId("plan-decision").last()).toHaveAttribute(
      "data-verdict",
      "refused",
    );
    await expect(planA.getByTestId("plan-decision").last()).toContainText("current revision");
    await expect(planA.getByTestId("plan-decision").first()).toContainText("earlier revision");
  } finally {
    await harness.close();
  }
});

test("the Plans pane shows an empty state, follows the plans directory's creation, and calls out a corrupt ledger", async () => {
  test.setTimeout(90_000);
  const { harness, workspace } = await launchWithPlans({ seed: false });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspace);
    await window
      .getByRole("complementary")
      .getByRole("button", { name: "New thread", exact: true })
      .click();
    await window.getByLabel("New thread prompt", { exact: true }).fill("Start the plan review");
    await window.getByRole("button", { name: "Start thread", exact: true }).click();
    await expect(window.locator(".chat-header__title")).toBeVisible();

    const frame = await openPlans(window);
    const empty = frame.getByTestId("plan-empty");
    await expect(empty).toContainText("No plans in this project yet.");

    // Creating the plans directory while the pane is open is followed live.
    await mkdir(join(workspace, ".theta", "plans"), { recursive: true });
    await writeFile(join(workspace, ".theta", "plans", PLAN_A_NAME), planVectorBytes);
    const card = frame.getByTestId("plan-card");
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute("data-revision", planARevision);
    await expect(card).toHaveAttribute("data-status", "unreviewed");
    await expect(card.getByTestId("plan-review")).toHaveText("Not reviewed");
    await expect(empty).toHaveCount(0);
    await expect(frame.getByTestId("plan-status")).toHaveText("1 plan");

    // A corrupt ledger fails closed with the gate: the alert names the line and
    // no review status is asserted anywhere in the frame.
    await appendFile(join(workspace, ".theta", "notebook.jsonl"), "{not json\n", "utf8");
    const alert = frame.getByTestId("plan-ledger-alert");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("line that is not a JSON object (line 1)");
    await expect(alert).toContainText("Repair .theta/notebook.jsonl.");
    await expect(card).toHaveAttribute("data-status", "unknown");
    await expect(frame.getByTestId("plan-review")).toHaveCount(0);

    // Deleting the plan leaves the directory's empty state, alert still up.
    await rm(join(workspace, ".theta", "plans", PLAN_A_NAME));
    await expect(card).toHaveCount(0);
    await expect(empty).toContainText("No plans written yet.");
    await expect(alert).toBeVisible();
  } finally {
    await harness.close();
  }
});
