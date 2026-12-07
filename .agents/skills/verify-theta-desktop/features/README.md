# Theta verification map

Choose proof by product importance and affected behavior. Core conversation coverage comes first; opening peripheral screens is not sufficient proof of this app.

## Baseline preconditions

Build the current checkout. Use a visible, focused Electron process with test mode unset and an isolated profile/workspace. Real-provider proof requires an explicit auth source, provider, and model. Missing authentication is a blocker. Run the doctor before driving and serialize foreground input/build ownership.

## Driving conventions

The parent skill documents the default `scripts/prove.sh` conversation command, `--maintenance` for the remaining mapped surfaces, and the separate `--smoke` UI check. Drive mutations through buttons, keyboard, and composer input; use DOM/state reads only for observation. No session-creation IPC, synthetic assistant events, or seeded transcripts in conversation or maintenance proof. The scratch workspace and initial model configuration are setup fixtures, not UI proof of those setup paths.

## Proof and skip reporting

Record exact feature/entry point, command, result and evidence directory. `completed` in progress/result JSON means a checkpoint was reached; inspect `assertionFailures` as well. Soft draft assertions retain failures while allowing later paths to run; any such failure makes the whole test fail. A map is coverage intent, not a list of passed tests. Each run's result/progress files state the checkpoints actually exercised. A failed or skipped core flow cannot be replaced by a passing settings check. Distinguish navigation to a surface from functional proof on it. Preserve evidence through cleanup.

## Features, in priority order

Each feature file owns its executable coverage (which `prove.sh` lane or core spec proves it).

| Priority   | Feature                                         |
| ---------- | ----------------------------------------------- |
| Core       | [Conversations](conversations.md)               |
| Core       | [Thread continuity](thread-continuity.md)       |
| Next       | [Queued follow-ups and steering](follow-ups.md) |
| Next       | [Folders and threads](navigation.md)            |
| Next       | [Archive and restore](archive.md)               |
| Supporting | [Settings](settings.md)                         |
| Supporting | [Skills](skills.md)                             |
| Supporting | [Scheduled tasks](scheduled-tasks.md)           |
| Supporting | [Worktrees](worktrees.md)                       |
| Supporting | [Review panel](review.md)                       |
| Supporting | [Add to Chat](add-to-chat.md)                   |
| Supporting | [Browser mode](browser-mode.md)                 |

Packaged-app launch, native dialogs/clipboard, model/account onboarding, attachments, file browsing and terminal interaction, and broader extension behavior require separate mapped journeys as those features are changed. Do not claim full-app coverage from this initial map.

These user-facing surfaces have no feature file and no `prove.sh` checkpoint yet; a lane passing says nothing about them:

- Open in editor split button beside the sidebar toggle, `apps/desktop/src/features/threads/open-in-editor-button.tsx`; core `open-in-editor.spec.ts`. Main detects installed editors per host, so the spec asserts the menu shape and the IPC rejection path rather than a fixed editor list.
- Side panel tabs on Control+1–9 (macOS) or Alt+1–9 elsewhere, `apps/desktop/src/features/workbench/side-panel-tab-hints.ts`; core `side-panel-tab-shortcuts.spec.ts`.
- New side panel tab on Cmd/Ctrl+T, which opens the tool picker (a centered grid of cards: Files, Review, Terminal, then extension views; two columns at the narrowest width; inside the terminal the shortcut opens a new shell instead), `apps/desktop/src/features/workbench/workbench.tsx`; core `workbench-tabs.spec.ts`. The Expand side panel button (`workbench-expand`) lets the panel fill the main area and hides the thread until Restore, another thread, or hiding the panel.
- Messages an agent in another project sends to a thread ("From project <name>" on the user bubble and the queued row), `apps/desktop/contracts/thread-message.ts`; core `cross-project-thread-messages.spec.ts` checks the bubble only.
- Context ring beside the model picker, `apps/desktop/src/features/conversation/context-meter.tsx`.
- Changes card after a turn that edited files, `apps/desktop/src/features/conversation/turn-changes-card.tsx`; core `turn-changes-card.spec.ts`.
- Extension notify toast above the composer and extension messages in the transcript, `apps/desktop/src/features/extensions/extension-notices.tsx` and `apps/desktop/src/features/conversation/timeline-item.tsx`; core `extension-notices.spec.ts`, `extension-custom-messages.spec.ts`.
- Theme presets built from seed colours, Settings > Appearance; core `settings-appearance.spec.ts`.
- Browse branches (session tree), `apps/desktop/src/features/conversation/tree-modal.tsx`; core `tree-command.spec.ts`.
- Extension cards in the transcript and their buttons, `apps/desktop/src/features/conversation/extension-card.tsx`; core `extension-cards.spec.ts`, `extension-card-actions.spec.ts`.
- Pinned extension cards above the composer (Expand/Collapse, Hide), `apps/desktop/src/features/extensions/pinned-cards.tsx`; core `extension-pinned-cards.spec.ts`.
- Extension views opening links and threads, `apps/desktop/electron/extensions/extension-view-actions.ts`; core `extension-view-links.spec.ts`. The GitHub, Usage and Trace examples under `examples/desktop-extensions/` have core `extension-github-view`, `extension-usage-view` and `extension-trace-view` specs.
- Extension flags chosen per thread on New chat, `apps/desktop/src/features/threads/extension-flags-selector.tsx`; core `extension-flags.spec.ts`.
- Changing model or thinking level from the composer footer keeps the typed prompt and attachments; picking from `/model` or `/thinking` clears only the command text and keeps attachments, `apps/desktop/electron/conversation/app-store-composer.ts` and `apps/desktop/src/features/conversation/hooks/use-slash-menu.tsx`; core `model-change-keeps-draft.spec.ts` (footer pickers and `/model`; `/thinking` not driven).
- Side panel width handle ("Side panel width"), `apps/desktop/src/features/workbench/workbench-resize-handle.tsx`; core `workbench-tabs.spec.ts`.
- Find in thread on Cmd/Ctrl+F (also in Cmd-K), `apps/desktop/src/app/use-desktop-commands.ts`; core `timeline-viewport.spec.ts` (shortcut open/close and match highlight; the Cmd-K entry is not driven).

## Latest observed proof (2026-11-22)

Churn-scoped pass on main `6a592a7b` (macOS local session). Product source since the 2026-10-28 source pass changed only by the dev-only mock bridge (`apps/desktop/src/mock/`, commit `6a592a7b`) and a DEV-gated install in `main.tsx`, so the 11 existing feature coverages stand. A [Browser mode](browser-mode.md) feature file was added; its live pass in `.artifacts/verify-theta-desktop/run-browser-20261122/` covered boot, two scripted streaming turns with state/transcript checks, a thread switch to a pinned-adjacent fixture session, and the `?piMock=0` opt-out shell; doctor clean (UA not Electron, `ping()` = `mock-bridge`, console clean). No real-provider proof in this pass: the conversation lane needs `THETA_APP_REAL_AUTH=1` with valid credentials, and missing or rejected credentials stop the run at its own precheck, before anything launches. The Electron window from the same dev launch was health-checked by launch only; fixture-backed core specs (`test:e2e:runner`) remain its regression lane, and the desktop unit suite passed 424/424 on this checkout the same day. Older proof logs live in git history.

Evidence directories are under `.artifacts/verify-theta-desktop/`. These are point-in-time observations of the checkout used; re-run after moving the skill to another branch.
