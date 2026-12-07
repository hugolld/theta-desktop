import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent } from "@theta-desktop/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

type StreamFunction = AgentSessionRuntime["session"]["agent"]["streamFunction"];

/**
 * While set, model calls wait for it, so two sessions can hold their runs at
 * the model boundary at the same time and the test can prove their events and
 * state stay separate while both are in flight.
 */
let modelGate: Promise<void> | undefined;

const streamFunction: StreamFunction = (model) => {
  const stream = createAssistantMessageEventStream();
  const message: AssistantMessage = {
    role: "assistant",
    content: [{ type: "text", text: "ANSWER" }],
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: {
      input: 1,
      output: 1,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 2,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    stopReason: "stop",
    timestamp: Date.now(),
  };
  (modelGate ?? Promise.resolve())
    .then(() =>
      setTimeout(() => {
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "done", reason: "stop", message });
      }, 10),
    )
    .catch(() => undefined);
  return stream;
};

async function setUp(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "theta-concurrent-sessions-"));
  const agentDir = join(root, "agent");
  const cwd = join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(cwd);
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  });
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("This test must never use the network");
  });
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: [], compaction: { enabled: false }, cacheWarming: "off" }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "concurrency-test": {
          baseUrl: "http://127.0.0.1:9/never-contact",
          apiKey: "LOCAL_TEST_CANARY",
          api: "openai-completions",
          models: [{ id: "scripted", input: ["text"], contextWindow: 128000, maxTokens: 4096 }],
        },
      },
    }),
  );

  const runtimes: AgentSessionRuntime[] = [];
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (runtimeOptions) => {
      const runtime = await createAgentSessionRuntimeWithNpmFallback({
        ...runtimeOptions,
        tools: [],
        resourceLoaderOptions: {
          ...runtimeOptions?.resourceLoaderOptions,
          extensionFactories: runtimeOptions?.resourceLoaderOptions?.extensionFactories ?? [],
        },
      });
      runtime.session.agent.streamFunction = streamFunction;
      runtimes.push(runtime);
      return runtime;
    },
  });

  const initialModel = { provider: "concurrency-test", modelId: "scripted" };
  // Two parallel threads in the SAME workspace: the sharpest isolation case,
  // since workspace-level supervisor state is shared but every session-scoped
  // record, event queue, and listener set must not be.
  const snapshotA = await driver.createSession(
    { workspaceId: "iso-workspace", path: cwd },
    {
      initialModel,
    },
  );
  const snapshotB = await driver.createSession(
    { workspaceId: "iso-workspace", path: cwd },
    {
      initialModel,
    },
  );
  const refA = snapshotA.ref;
  const refB = snapshotB.ref;
  assert.notEqual(refA.sessionId, refB.sessionId, "the two sessions must be distinct pi sessions");

  const eventsA: SessionDriverEvent[] = [];
  const eventsB: SessionDriverEvent[] = [];
  const unsubscribeA = driver.subscribe(refA, (event) => {
    eventsA.push(event);
  });
  const unsubscribeB = driver.subscribe(refB, (event) => {
    eventsB.push(event);
  });
  t.after(async () => {
    unsubscribeA();
    unsubscribeB();
    await driver.closeSession(refA);
    await driver.closeSession(refB);
  });

  const count = (events: SessionDriverEvent[], type: SessionDriverEvent["type"]) =>
    events.filter((event) => event.type === type).length;
  async function waitFor(
    events: SessionDriverEvent[],
    type: SessionDriverEvent["type"],
    runs: number,
  ) {
    const deadline = Date.now() + 5_000;
    while (count(events, type) < runs && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    // Let anything still in flight land before the assertions read the lists.
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  return { driver, refA, refB, eventsA, eventsB, runtimes, count, waitFor };
}

await test("two concurrent sessions keep their events and state on their own listeners", async (t) => {
  const app = await setUp(t);
  const markerA = "ALPHA-ONLY-IN-SESSION-A";
  const markerB = "BETA-ONLY-IN-SESSION-B";

  // Hold both runs at the model boundary so the two sessions are provably in
  // flight at the same time, then release them together.
  let releaseModel!: () => void;
  modelGate = new Promise<void>((resolve) => {
    releaseModel = resolve;
  });
  t.after(() => {
    modelGate = undefined;
  });

  const sendA = app.driver.sendUserMessage(app.refA, { text: markerA });
  const sendB = app.driver.sendUserMessage(app.refB, { text: markerB });
  const deadline = Date.now() + 5_000;
  while (
    (!app.runtimes[0]?.session.isStreaming || !app.runtimes[1]?.session.isStreaming) &&
    Date.now() < deadline
  ) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.ok(
    app.runtimes[0]?.session.isStreaming && app.runtimes[1]?.session.isStreaming,
    "both sessions must stream at the same time",
  );
  releaseModel();
  await Promise.all([sendA, sendB]);

  await app.waitFor(app.eventsA, "runCompleted", 1);
  await app.waitFor(app.eventsB, "runCompleted", 1);

  // Every event each listener received belongs to its own session.
  for (const event of app.eventsA) {
    assert.equal(
      event.sessionRef.sessionId,
      app.refA.sessionId,
      "session A's listener received a foreign event",
    );
  }
  for (const event of app.eventsB) {
    assert.equal(
      event.sessionRef.sessionId,
      app.refB.sessionId,
      "session B's listener received a foreign event",
    );
  }

  // Both runs completed and neither failed; each listener saw its own run.
  assert.equal(app.count(app.eventsA, "runCompleted"), 1);
  assert.equal(app.count(app.eventsB, "runCompleted"), 1);
  assert.equal(app.count(app.eventsA, "runFailed"), 0);
  assert.equal(app.count(app.eventsB, "runFailed"), 0);

  // No marker crosses between sessions through the event stream, snapshots,
  // or transcripts.
  assert.ok(!JSON.stringify(app.eventsA).includes(markerB), "session A events saw B's marker");
  assert.ok(!JSON.stringify(app.eventsB).includes(markerA), "session B events saw A's marker");
  const transcriptA = JSON.stringify(await app.driver.getTranscript(app.refA));
  const transcriptB = JSON.stringify(await app.driver.getTranscript(app.refB));
  assert.ok(transcriptA.includes(markerA), "session A transcript lost its own prompt");
  assert.ok(!transcriptA.includes(markerB), "session A transcript contains B's prompt");
  assert.ok(transcriptB.includes(markerB), "session B transcript lost its own prompt");
  assert.ok(!transcriptB.includes(markerA), "session B transcript contains A's prompt");

  // Each session settles on its own snapshot state, not a shared one. The
  // foreign-marker checks above already cover preview bleed, because the
  // sessionUpdated snapshots carry each session's preview.
  for (const [events, ref] of [
    [app.eventsA, app.refA],
    [app.eventsB, app.refB],
  ] as const) {
    const updates = events.filter(
      (event) => event.type === "sessionUpdated" && event.snapshot.ref.sessionId === ref.sessionId,
    );
    const last = updates.at(-1);
    assert.ok(last && last.type === "sessionUpdated", "session received its own updates");
    assert.equal(last.snapshot.status, "idle");
    assert.deepEqual(last.snapshot.queuedMessages ?? [], []);
  }
});
