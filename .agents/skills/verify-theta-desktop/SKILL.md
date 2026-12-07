---
name: verify-theta-desktop
description: "Verify Theta's core conversation flows through visible Electron UI with a real provider: sending, streaming, thread switching, tools, stop, drafts and restart. Use for desktop user-flow verification; includes a separate settings smoke and a prioritized feature map."
---

# Verify Theta

Read [features/README.md](features/README.md) before choosing coverage. Conversation behavior is the primary proof. A passing settings/navigation smoke does not establish that the app can send or stream a message. Use the existing `apps/desktop/tests/helpers/electron-app.ts` launcher; the skill supplies UI recipes and evidence capture, not a second app implementation.

## Launch

Run from the repository root with dependencies installed (Node >=22.19.0 <26, pnpm 10.25.0; setup is `pnpm install --frozen-lockfile`). The default command is the real-provider conversation proof:

```sh
THETA_APP_REAL_AUTH=1 \
THETA_APP_REAL_AUTH_SOURCE_DIR="$HOME/.pi/agent" \
THETA_GUI_PROVIDER=openai-codex \
THETA_GUI_MODEL=gpt-5.6-luna \
.agents/skills/verify-theta-desktop/scripts/prove.sh
```

Use a provider/model actually configured for this user; those example values are not a guarantee of usable authentication. The explicit environment opts into real requests and usage. Missing configuration exits 2 before build; invalid credentials fail the run. Never silently skip core proof or substitute fake auth. Custom endpoints that require `models.json` are not supported by this initial recipe; use a configured built-in provider or extend the credential/config setup deliberately.

`--maintenance` drives the remaining mapped surfaces with the same real-auth environment, and `--smoke` is the secondary no-provider settings/navigation check; the feature map and feature files own their recipes, and neither substitutes for the default send/stream proof.

In a Claude cloud session, the repository's SessionStart hook (`scripts/cloud/session-start.sh`) has already written `~/.pi/agent/auth.json` from the environment's `PI_AUTH_JSON_B64` variable, started Xvfb on `DISPLAY=:99`, and exported the real-auth variables above. Run `pnpm install --frozen-lockfile`, then `prove.sh` with no prefix. The environment must use `scripts/cloud/setup.sh` as its setup script and allow `chatgpt.com` and `auth.openai.com`. If the hook reports that auth is missing, or the provider rejects the credential, stop and ask the user for a fresh `PI_AUTH_JSON_B64`. Never print the auth file.

Each recipe builds first, shows and focuses Electron with `THETA_APP_TEST_MODE` removed, and retains a unique `.artifacts/verify-theta-desktop/run-XXXXXX/`. Build failure blocks launch; do not reuse stale output. On this host the full Xcode selection can block `git`/`swiftc` on its license. An already working Command Line Tools installation can be selected per invocation with `DEVELOPER_DIR=/Library/Developer/CommandLineTools`; verify `xcrun --find swiftc` under that environment first. Do not accept licenses or change global developer settings for the user.

Each run uses a scratch workspace and isolated profile. The conversation proof copies only the selected provider credentials into a mode-0700 private temporary directory outside the evidence tree, with a mode-0600 auth file. It creates a minimal model configuration there once and reuses it across restart. It does not modify the source profile. Do not publish the private directory or credentials. Separate profiles prevent history collision, but build output and foreground input are shared: serialize runs and do not drive the user's installed app.

## Doctor

On each launch, focus the owned app and run the recipe's read-only identity checks: app path resolves to this checkout's `apps/desktop`, userData equals this run's profile, native window visible and focused, test mode absent, main-process test hooks absent. Doctor JSON records actual paths and PID. Successful sending validates usable authentication; a configured provider name alone does not. If launch fails or auth is rejected, capture the error and stop that attempt. A map entry and a build are not runtime proof.

## Scope

The default `conversation.spec.ts` drives [conversations](features/conversations.md) and [thread continuity](features/thread-continuity.md); [queued follow-ups](features/follow-ups.md), [worktrees](features/worktrees.md), and the remaining mapped surfaces have their own recipes in the feature files and `--maintenance`. Do not imply they passed with the default proof.

Playwright sends input to the real renderer; it does not move the desktop pointer. Native pickers, clipboard, permissions and OS switching need a native/Computer Use journey. The launcher uses the development Electron binary with freshly built app code, not a packaged installation. The model configuration and scratch workspace are launch fixtures; they do not prove account onboarding or native folder opening. For product changes, use `apps/desktop/tests/AGENTS.md` and the current package scripts to choose additional regression lanes. Existing core/live specs may contain IPC fixtures or injected events; inspect them before treating them as real conversation proof.

## Browser mode (dev-only, never a substitute)

In dev builds a plain browser tab on `http://localhost:5173` runs the real interface against the fixture-backed mock bridge (`apps/desktop/src/mock/`); see [features/browser-mode.md](features/browser-mode.md). Use it for UI iteration — layout, styling, spacing, visuals — where loading Electron for every change is wasteful, including agent browser tools (for example Cursor's browser with Annotate). It uses no provider, creates no session files, and stubs review, extension views, terminal, and file contents. A green browser-mode run proves rendering and interaction only; product changes still gate on the Electron lanes above.

## Evidence

The helper prints the evidence directory. Conversation runs retain doctor JSON, screenshots and ARIA at each checkpoint, timestamped assistant streaming samples, scroll frame intervals, synthetic composer input/pre-close values, action traces, tool output file, Stop timing and cancellation evidence in `stop-proof.json`, build/run logs, exit code, progress/result JSON, and cleanup records. These recipes do not request Playwright Electron `recordVideo`. For a UI change verified in a Claude cloud session, record the whole display with the `record-screen` skill: start it just before `prove.sh` and stop it after, then attach the MP4 to the result. `prove.sh` does not record video itself. Inspect assistant-only content so a prompt containing the expected answer cannot make the test pass. Streaming requires observed growth during a run; a completed answer alone is insufficient. Persistence requires a second process using the same profile. Tool proof needs both visible output and the file side effect.

Open the actual `conversation.zip` or `restart.zip` from the printed directory with `pnpm exec playwright show-trace`. The settings smoke instead uses `change.zip` and `restart.zip`. Maintenance uses `surfaces.zip` and `follow-ups.zip`. Inspect screenshots and traces as well as assertions. Keep credentials outside artifacts shared with reviewers; trace source includes test code and prompts, so use synthetic prompts only.

This is not a dry-run: conversation mode contacts the configured provider, consumes usage, creates session files, and runs the specified scratch-workspace tool command. Report exact completed checkpoints and any failure. Never present a partial/blocked run as a full pass.

## Cleanup

Both recipes close only their owned Electron applications in `finally`, including assertion/trace failures, and record the PIDs in `cleanup.json`. Confirm those processes exited and the proof artifacts still exist. For launch failure, inspect Playwright's teardown/error; terminate only a verified owned PID if stranded, never by process name.

Root `AGENTS.md` prohibits deleting temporary artifacts without approval. Retain scratch state and the private profile; do not put that private credential-bearing directory into shared evidence. Request explicit cleanup authorization before deleting retained private state. Process teardown still completes on every attempted run.

## Helpers

- `scripts/prove.sh [--conversation|--smoke|--maintenance]`: executable CLI; default is conversation. Builds, allocates artifacts, runs the chosen recipe, preserves exit status, checks retained proof. `--maintenance` requires the same real-auth environment as conversation.
- `scripts/conversation.spec.ts`: default real-provider user journey.
- `scripts/maintenance.spec.ts`: visible sweep of skills Try, pin while running, Show more Today, worktree plus Git, and queued follow-ups.
- `scripts/proof.spec.ts`: secondary no-provider UI smoke.
- `scripts/playwright.config.ts`: inherits repo defaults, selects these recipes, disables retries.

Use `$maintain-verification-skill` to keep the map and live recipes aligned with the app.
