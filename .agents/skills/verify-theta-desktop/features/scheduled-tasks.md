# Scheduled tasks

Users create local on-device schedules from the Automations sidebar, a thread menu, or an agent tool, then see a labeled user bubble when a due task fires.

## Sub-features

- `scheduled-list`: open Automations, create a manual task, filter Active, persist after restart.
- `scheduled-interview`: Create with Theta prefills the interview draft and does not send.
- `scheduled-fire`: a due task sends its instruction and labels **Sent by scheduled task**.
- `scheduled-tool`: `create_scheduled_task` / `list_scheduled_tasks` / `update_scheduled_task` mutate the same records. Customizations > Extensions > Theta tools has an "Enable Scheduled tasks" switch; off, the agent has no scheduled-task tools. No spec turns it off.
- `scheduled-chip`: a thread bound to a task that is not completed shows `scheduled-task-chip` with an Open button; only its visibility is covered, in `scheduled-tasks.spec.ts`.

## Coverage boundaries

- Run: `THETA_APP_TEST_LANE=core THETA_APP_REAL_AUTH=0 pnpm --filter @theta-desktop/desktop run test:e2e:runner -- apps/desktop/tests/core/scheduled-tasks.spec.ts apps/desktop/tests/core/scheduled-task-runtime-tools.spec.ts`. No `prove.sh` lane drives scheduled tasks.
- Core coverage is credential-free; do not fake `auth.json` / `~/.pi`. It is fixture-backed Electron proof, not real-provider interview execution; a live tool-call interview belongs only behind `THETA_APP_REAL_AUTH=1`.
- The core spec calls `list_scheduled_tasks` during a fired run; the unit spec covers list and Pause mid-run. Delete mid-run is not covered.
- No Electron spec calls `update_scheduled_task`; unit `apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts` covers it (schedule merges and claim-before-delivery), via (from the repo root) `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts`. The test hook bypasses the Theta tools switch.

## Gotchas

- Tasks run only while Theta is open on this device.
- Fire of `new-thread` must not steal the selected session.
- Pause, Delete and agent tools must not hang while a fired run is in progress.
- Fire must not clear composer drafts, attachments, or queued follow-up edits.
- Corrupt `scheduled-tasks.json` must not block the rest of the app.
