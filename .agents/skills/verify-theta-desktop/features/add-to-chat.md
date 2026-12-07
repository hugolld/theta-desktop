# Add to Chat

Users select text in a transcript message, attach an optional comment, and send those notes with their next message.

## Sub-features

- `annotate-select`: select text inside one message and add it with the Add to Chat button or shortcut.
- `annotate-copy`: copy the selected text with the Copy button beside Add to Chat.
- `annotate-comment`: write, edit or remove the comment on an annotation.
- `annotate-send`: send the notes ahead of the typed message and see them on the sent message.

## Driving it with Playwright

Preconditions: isolated profile with a fixture thread that has assistant text. No provider is needed in core.

- **Core regression:** `pnpm --filter @theta-desktop/desktop run test:e2e:runner -- apps/desktop/tests/core/transcript-annotations.spec.ts`. It copies a selection with the Copy button and reads the Electron clipboard, adds selections with comments and sends them before the message, edits and removes them from markers and the chip, gives back the typed text and annotation when a send fails, checks that a multi-line drag running past the text still adds its lines, and keeps the Copy and Add to Chat buttons inside a narrow window when the selection ends at its right edge. It also checks that a drag past a streaming reply skips the Working line, and that the narrow sidebar drawer covers selection buttons left from before it opened. It launches with a seeded transcript that already holds an annotated message, which proves saved annotations read back as quotes; no spec sends and then relaunches.
- **Prompt shape:** unit `apps/desktop/tests/unit/annotation-prompt.spec.ts` checks the `<annotation><quote>…</quote><note>…</note></annotation>` blocks.
- No `prove.sh` lane selects transcript text, and there is no real-provider spec. A conversation pass says nothing about Add to Chat.

## Gotchas

- Selection uses the real DOM selection; drive it with mouse drags or a selection range, not by typing into the transcript.
- Unsent annotations live in memory only; quitting the app loses them.
