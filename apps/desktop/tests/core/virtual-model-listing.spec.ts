import { mkdir, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  createNamedThread,
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";

// D0 live proof: an extension-registered virtual model (theta/auto) must be
// listed in the composer picker and Settings, and must route a real session
// run to the scripted physical model it returns from route().
//
// L1, L2, L3 and L4 assert. L5, L6 and L7 are record-only: this PR owns the
// listing fix, not the record contract those observations feed.
const VIRTUAL_PROVIDER = "theta";
const VIRTUAL_MODEL = "auto";
const SCRIPTED_PHYSICAL_MODEL = "scripted";
const SCRIPTED_ANSWER = "Noted.";
const BETA_PROVIDER = "beta";
const BETA_MODEL = "auto";
const BETA_PHYSICAL_MODEL = "beta-scripted";

const REPO_ROOT = resolve(__dirname, "../../../..");
const OUT = join(
  REPO_ROOT,
  ".artifacts/model-routing-chain/D0/live-evidence",
  new Date().toISOString().replace(/[:.]/g, "-"),
);

/** A scripted provider whose streamSimple never touches the network, plus a virtual model routed to it. */
function virtualModelExtension(providerId: string, physicalModelId: string, virtualName: string) {
  return String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default function virtualModelExtension(pi) {
  pi.registerProvider("${providerId}", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "${providerId}-scripted",
    models: [{
      id: "${physicalModelId}",
      name: "Scripted ${providerId}",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model) {
      const message = {
        role: "assistant",
        content: [{ type: "text", text: "${SCRIPTED_ANSWER}" }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 10, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 11,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop",
        timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      void (async () => {
        await wait(100);
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "text_delta", contentIndex: 0, delta: "${SCRIPTED_ANSWER}", partial: message });
        stream.push({ type: "done", reason: message.stopReason, message });
      })();
      return stream;
    },
  });
  pi.registerVirtualModel({
    provider: "${providerId}",
    id: "auto",
    name: ${JSON.stringify(virtualName)},
    thinkingLevels: ["low", "high"],
    route(request, ctx) {
      return {
        model: ctx.modelRegistry.find("${providerId}", "${physicalModelId}"),
        thinkingLevel: "low",
      };
    },
  });
}
`;
}

/** Open Settings → Models, search every model, and return the matching rows. */
async function searchAllModels(window: Page, query: string) {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "Models", exact: true }).click();
  await expect(window.locator(".view-header__title")).toHaveText("Models");

  await window.getByLabel("Search models").fill(query);
  return window.getByTestId("settings-model-list").locator(".model-row");
}

async function closeSettings(window: Page) {
  await window.keyboard.press("Escape");
  await expect(window.getByTestId("settings-surface")).toHaveCount(0);
}

async function evidenceRecorder(label: string) {
  await mkdir(OUT, { recursive: true });
  const records: Record<string, unknown>[] = [];
  return {
    record(step: string, facts: Record<string, unknown>) {
      const entry = { step, at: new Date().toISOString(), ...facts };
      records.push(entry);
      console.log(`VMODEL ${step} ${JSON.stringify(facts)}`);
    },
    shot(window: Page, name: string) {
      const file = join(OUT, name);
      return window
        .screenshot({ path: file })
        .then(() => file)
        .catch(() => "<screenshot failed>");
    },
    async flush() {
      await writeFile(
        join(OUT, `transcript-${label}.json`),
        JSON.stringify(records, null, 2),
        "utf8",
      );
    },
  };
}

test("an extension virtual model is listed, selectable, routable, and workspace-scoped", async () => {
  test.setTimeout(240_000);
  const evidence = await evidenceRecorder("listing-routing-scope");

  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const alphaPath = await makeWorkspace("virtual-model-alpha");
  const betaPath = await makeWorkspace("virtual-model-beta");
  await seedAgentDir(agentDir, { enabledModels: [] });
  await writeProjectExtension(
    alphaPath,
    "virtual-model.ts",
    virtualModelExtension(VIRTUAL_PROVIDER, SCRIPTED_PHYSICAL_MODEL, "Auto"),
  );
  await writeProjectExtension(
    betaPath,
    "virtual-model.ts",
    virtualModelExtension(BETA_PROVIDER, BETA_PHYSICAL_MODEL, "Beta Auto"),
  );

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [alphaPath, betaPath],
    scrubProviderEnv: true,
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, alphaPath);
    await waitForWorkspaceByPath(window, betaPath);
    await createNamedThread(window, "Alpha thread", { workspaceName: basename(alphaPath) });

    // L1. The composer picker lists the virtual model; selecting it updates the badge.
    const badge = window.locator(".composer__bar .model-selector__badge").first();
    await expect(badge).toBeVisible();
    await badge.click();
    const dropdown = window.locator(".composer__bar .model-selector__dropdown").first();
    await expect(dropdown).toBeVisible();
    await expect(
      dropdown.locator(".model-selector__group-title", { hasText: VIRTUAL_PROVIDER }),
    ).toBeVisible();
    const virtualOption = dropdown.getByRole("button", { name: /Auto/ }).first();
    await expect(virtualOption).toBeVisible();
    const optionLabel = (await virtualOption.textContent())?.replace(/\s+/g, " ").trim() ?? "";
    evidence.record("L1-picker-row", {
      status: "PASS",
      optionLabel,
      groupTitle: VIRTUAL_PROVIDER,
      screenshot: await evidence.shot(window, "01-picker.png"),
    });
    await virtualOption.click();
    await expect(dropdown).toHaveCount(0);
    await expect(badge).toHaveText(`${VIRTUAL_PROVIDER}:${VIRTUAL_MODEL}`);
    evidence.record("L1-badge-after-click", {
      status: "PASS",
      badge: await badge.textContent(),
    });

    // L5 (record only). The thinking control's option list for theta:auto.
    const thinkingBadge = window.locator(".composer__bar .model-selector__badge").nth(1);
    try {
      await expect(thinkingBadge).toBeVisible();
      await thinkingBadge.click();
      const thinkingDropdown = window.locator(".composer__bar .model-selector__dropdown").first();
      await expect(thinkingDropdown).toBeVisible();
      const thinkingOptions = await thinkingDropdown
        .locator(".model-selector__item")
        .allTextContents();
      evidence.record("L5-thinking-options", {
        status: "RECORDED",
        selectedModel: `${VIRTUAL_PROVIDER}:${VIRTUAL_MODEL}`,
        options: thinkingOptions.map((text) => text.replace(/\s+/g, " ").trim()),
        decider:
          "fixed THINKING_OPTIONS list in apps/desktop/src/features/conversation/composer-commands.ts, rendered by ModelSelector's thinking dropdown; the model's thinkingLevels are not read",
        screenshot: await evidence.shot(window, "02-thinking.png"),
      });
      await window.keyboard.press("Escape");
    } catch (error) {
      evidence.record("L5-thinking-options", { status: "RECORDED", error: String(error) });
    }

    // L7a (record only). Context meter before the first reply.
    try {
      const meter = window.locator(".context-meter");
      const meterCount = await meter.count();
      evidence.record("L7-context-meter-before-reply", {
        status: "RECORDED",
        present: meterCount > 0,
        note: "virtual model declares no contextWindow, so pi reports 0 until a physical model answers",
      });
    } catch (error) {
      evidence.record("L7-context-meter-before-reply", {
        status: "RECORDED",
        error: String(error),
      });
    }

    // L2. With theta:auto selected, a prompt routes to the scripted physical model.
    const composer = window.getByTestId("composer");
    await composer.fill("Say the scripted line");
    await composer.press("Enter");
    await expect(window.locator(".timeline-item--assistant .message__content").last()).toHaveText(
      SCRIPTED_ANSWER,
      { timeout: 60_000 },
    );
    evidence.record("L2-routed-answer", {
      status: "PASS",
      answer: SCRIPTED_ANSWER,
      screenshot: await evidence.shot(window, "03-routed-answer.png"),
    });

    // L7b (record only). Context meter after the routed reply.
    try {
      const ring = window.locator(".context-meter__ring");
      await expect(ring).toBeVisible({ timeout: 15_000 });
      const ariaLabel = await ring.getAttribute("aria-label");
      await ring.hover();
      const headline = await window.locator(".context-meter__headline").textContent();
      evidence.record("L7-context-meter-after-reply", {
        status: "RECORDED",
        ariaLabel,
        headline,
        screenshot: await evidence.shot(window, "04-context-meter.png"),
      });
      await window.keyboard.press("Escape");
    } catch (error) {
      evidence.record("L7-context-meter-after-reply", { status: "RECORDED", error: String(error) });
    }

    // L3. Settings, Models section, lists theta/auto. The provider's physical
    // scripted model is listed beside it, so filter to the virtual row.
    const rows = await searchAllModels(window, VIRTUAL_PROVIDER);
    const virtualRows = rows.filter({ hasText: `${VIRTUAL_PROVIDER}/${VIRTUAL_MODEL}` });
    await expect(virtualRows).toHaveCount(1);
    await expect(virtualRows).toContainText("Auto");
    evidence.record("L3-settings-row", {
      status: "PASS",
      row: (await virtualRows.first().textContent())?.replace(/\s+/g, " ").trim(),
      totalThetaRows: await rows.count(),
      screenshot: await evidence.shot(window, "05-settings-models.png"),
    });
    await closeSettings(window);

    // L4. The virtual model stays in the workspace that registers it.
    await createNamedThread(window, "Beta thread", { workspaceName: basename(betaPath) });
    const betaRows = await searchAllModels(window, VIRTUAL_PROVIDER);
    await expect(betaRows).toHaveCount(0);
    const betaOwnRows = await searchAllModels(window, BETA_PROVIDER);
    const betaVirtualRows = betaOwnRows.filter({ hasText: `${BETA_PROVIDER}/${BETA_MODEL}` });
    await expect(betaVirtualRows).toHaveCount(1);
    await expect(betaVirtualRows).toContainText("Beta Auto");
    evidence.record("L4-beta-workspace", {
      status: "PASS",
      thetaRowsInBeta: 0,
      betaRowsInBeta: await betaOwnRows.count(),
      screenshot: await evidence.shot(window, "06-beta-scoped.png"),
    });
    await closeSettings(window);

    // L4 continued. Back to alpha: opening beta must not have leaked anything in or out.
    await createNamedThread(window, "Alpha thread two", { workspaceName: basename(alphaPath) });
    const alphaRowsAgain = await searchAllModels(window, VIRTUAL_PROVIDER);
    await expect(
      alphaRowsAgain.filter({ hasText: `${VIRTUAL_PROVIDER}/${VIRTUAL_MODEL}` }),
    ).toHaveCount(1);
    const thetaRowsInAlpha = await alphaRowsAgain.count();
    const alphaForeignRows = await searchAllModels(window, BETA_PROVIDER);
    await expect(alphaForeignRows).toHaveCount(0);
    evidence.record("L4-alpha-workspace", {
      status: "PASS",
      thetaRowsInAlpha,
      betaRowsInAlpha: await alphaForeignRows.count(),
    });
    await closeSettings(window);
  } finally {
    await harness.close();
    await evidence.flush();
  }
});

test("L6 record-only: a saved theta:auto default is accepted or falls back", async () => {
  test.setTimeout(180_000);
  const evidence = await evidenceRecorder("saved-default");

  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("virtual-model-default");
  await seedAgentDir(agentDir, { withDefaultModel: false, enabledModels: [] });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: VIRTUAL_PROVIDER,
      defaultModel: VIRTUAL_MODEL,
      defaultThinkingLevel: "medium",
      enabledModels: [],
    }),
  );
  await writeProjectExtension(
    workspacePath,
    "virtual-model.ts",
    virtualModelExtension(VIRTUAL_PROVIDER, SCRIPTED_PHYSICAL_MODEL, "Auto"),
  );

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Default thread", { workspaceName: basename(workspacePath) });
    const badge = window.locator(".composer__bar .model-selector__badge").first();
    await expect(badge).toBeVisible();
    const badgeText = (await badge.textContent())?.trim() ?? "";
    evidence.record("L6-saved-default", {
      status: "RECORDED",
      savedDefault: `${VIRTUAL_PROVIDER}:${VIRTUAL_MODEL}`,
      badgeText,
      accepted: badgeText === `${VIRTUAL_PROVIDER}:${VIRTUAL_MODEL}`,
      screenshot: await evidence.shot(window, "07-default-badge.png"),
    });
  } finally {
    await harness.close();
    await evidence.flush();
  }
});
