# Conversations: send, stream, and stop

The primary product flow is to send a prompt, watch an assistant response grow, and finish or stop the run. A successful settings smoke is not a substitute for this flow.

## How to get to it (user POV)

- Sidebar New chat (or Cmd+N / Control+N) → enter a prompt → Start thread.
- Existing thread → composer → Send message (the primary proof uses the button).
- During a run, an empty composer shows Stop run. Stop also works while the run is still starting (driver test `packages/pi-sdk-driver/test/stop-before-run-start.test.mts` only; no Electron checkpoint). There is no running hint line under the composer. Instead, the last row of the transcript is a shimmering "Working for …" line (`data-testid="timeline-working"`, view-only, not saved) that ticks each second (plain "Working…" until the run start time is known; no shimmer under reduced motion) and goes away when the run completes or is stopped; the thread header also shows "Working for …".
- Click a tool header to expand/collapse its output (the header is disabled until the call has arguments or output). Images a tool returns show inside its expanded row (core `tool-output-images.spec.ts`). A tool an extension registered shows the extension's own label plus the call's main argument, e.g. "Look up ticket: T-42" (core `extension-tool-labels.spec.ts`).
- Enter is a separate send entry point; queued Enter and steering shortcuts are mapped in `follow-ups.md`.

## Driving it with Playwright

Preconditions: a built app, an explicitly selected working provider/model, and the real-auth environment described in the parent skill. Run `scripts/prove.sh` from the skill directory path shown there; conversation proof is the default.

- **Send:** the recipe clicks New chat, fills `getByLabel('New chat prompt')`, then clicks Start thread. Require a real sidebar session ID and Stop run. No session creation IPC or injected events are allowed.
- **Stream:** sample `.timeline-item--assistant .message__content` while the active row has `data-sidebar-indicator="running"`. Retain timestamped lengths in `stream-samples.json` and a partial screenshot. Looking for text in the entire transcript can falsely match the user's prompt; assertions must target assistant messages.
- **Complete:** require `ALPHA_DONE` in the assistant response and a cleared running indicator. Failed/auth-error states are failures, not completion.
- **Tool:** Bravo runs a short shell command in the scratch folder to write `verification-tool.txt`. Check `BRAVO_TOOL_OK` in both the file and the expanded `.timeline-tool__body`, then collapse the header.
- **Stop:** submit the prescribed 25-second shell command. Require a running tool plus the actual `verification-cancel-started.txt` marker; the marker printed in the command input alone is insufficient. Click Stop run, require idle within 10 seconds, Send message, and `Command aborted` in tool output. Require less than 20 seconds since the start observation and no `verification-cancel-completed.txt`; retain `stop-proof.json`. Do not depend on a model producing a requested number of sentences to keep the run open.

## Gotchas

- Uses real provider requests and can consume usage. Keep prompts and scratch tool commands bounded.
- Missing/expired authentication is BLOCKED; do not replace the run with mocked responses or silently pass a skip.
- A final answer alone does not prove streaming. Require observed growth while running.
- The initial scratch folder is a fixture; native folder selection is a separate proof.
- A run error with a huge unbroken token wraps inside the error banner and the failed-run row, and the banner scrolls past a capped height, so the composer stays on screen (core `timeline-overflow.spec.ts`; no `prove.sh` checkpoint).
- The typing/scroll overlap coverage (core `timeline-viewport.spec.ts`, with the recipe typing into a multiline draft during 4 px upward wheel steps, retaining `typing-scroll.json`) failed on `4b1b6847` with 115 px typing drift; never replace it with only an eventual-position assertion or a single large wheel step. This proves synthetic renderer input; native trackpad momentum still requires a manual check. The `test:perf:scroll` samples are diagnostic, not CI gates.
