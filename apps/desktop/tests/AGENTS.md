# Desktop Test Guidelines

Apply these rules under `apps/desktop/tests/`.

- Use the lane scripts in `apps/desktop/package.json` before inventing ad hoc Playwright commands.
- Pick the smallest lane that matches the changed surface; `apps/desktop/package.json` owns the lane definitions.
- `native` specs are foreground-only and focus-sensitive. A stubbed picker result proves only application handling and belongs in Core; do not claim it proves OS picker selection.
- For `native`, prefer the targeted native spec by default. Expand to `test:e2e:native` only when the change touches shared native helpers, multiple native specs, or lane-wide native behavior.
- Keep `tests/production` behind dedicated scripts or direct `test:e2e:runner` invocations; do not place those specs under `tests/core` or `tests/native`.
- Prefer repo lanes over manual Computer Use. If the local Codex skill `$pi-gui-computer-use-smoke` is installed, use it only for release-readiness sweeps on the real installed app or for focus-hostile native surfaces where Playwright is the wrong proof shape.
- The reasoning is the same as the global agent philosophy: optimize for tools plus clear success criteria, not ad hoc manual steps. Playwright remains the deterministic regression signal; Computer Use is an opt-in complement for believable real-surface proof.
- Prefer shared helpers in `tests/helpers/electron-app.ts`; extend them instead of adding a second harness or new IPC glue.
- Simulate user behavior through Playwright first. Do not add IPC/state shortcuts for visible behavior unless the product surface does not exist yet; if you need one, document the gap in the spec.
- `pasteTinyPng()` proves the renderer paste handler and is suitable for background/core coverage.
- `pasteTinyPngViaClipboard()` proves real Electron clipboard paste and belongs in foreground/native coverage.
- Native failures can be environmental. Before treating a native failure as a product regression, rerun with a clean foreground window and no competing keyboard or mouse input.
- Report which evidence actually ran: fixture-backed Electron, deterministic runtime integration, real-provider conversation, native OS, or packaged artifact. For visible conversation proof without injected events, use the checked-in [verify-theta-desktop skill](../../../.agents/skills/verify-theta-desktop/SKILL.md); its settings smoke is not conversation proof.
- Real-auth `live` specs must opt in explicitly via `THETA_APP_REAL_AUTH=1` plus `THETA_APP_REAL_AUTH_SOURCE_DIR=/absolute/path/to/agent`; raw spec discovery may skip without these, but an explicitly requested live lane must fail preflight rather than report an all-skipped success.

## Flaky tests

- A flake is a bug in the test or the product. Never retry, skip, quarantine or raise a timeout to get green: find the race, fix it, and say what it was.
- Wait on the app's real state, not on what happens to be visible. Content that paints before an async step settles (an extension frame before it reports ready, a row before a pin round-trip moves it) is not readiness. When no observable state exists, expose one on the surface (for example `data-state` on `extension-view-panel`) and wait on it with a shared helper.
- Before clicking inside the transcript right after a thread switch, side-panel toggle or resize, call `waitForTimelineLayout`. Timeline rows move once measured, and a click whose press and release straddle that move is silently lost, so Playwright's own stability check is not enough.
- Do not race product calls against wall-clock deadlines. Assert the behavior (a call returned while its work is still pending) against a fixture that makes the alternative impossible.
- If a flaky test checks nothing a user would notice, propose rewriting or removing it rather than keeping it green.
