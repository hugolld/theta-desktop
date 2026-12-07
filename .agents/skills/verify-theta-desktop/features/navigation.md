# Folders and threads

Users switch folders and conversations in the sidebar and recover the selected thread and unfinished draft after reopening the app.

## Sub-features

- `navigation-sidebar`: select threads across folders.
- `navigation-recency`: Time/Projects grouping, date buckets with Show more, recency order, shortcut badges — owned by core `sidebar-recency.spec.ts` (fold state across restart by `sidebar-folder-collapse.spec.ts`).
- `navigation-restart`: preserve selected folder, thread, and composer draft.
- `navigation-new-thread`: open the new-thread composer.
- `navigation-pinning`: pin/unpin, reorder pinned threads, and preserve pin state across restart.
- `navigation-pinning-running`: pin/unpin immediately while a composer prompt is still running.
- `navigation-child-threads`: a thread an agent started from another thread nests under its parent's row, with an `Expand children of <title>` / `Collapse children of <title>` toggle. A child stays a top-level row when it is pinned or archived, or its parent is archived. Children of a pinned parent follow it into Pinned.
- `navigation-drawer`: at 760px wide or less the sidebar becomes a drawer over the content; Escape (after any open menu or rename), the backdrop, or anything that changes what the main area shows (choosing a thread, New chat, ⌘1…⌘9, the switcher or palette) closes it.

## How to get to it (user POV)

- Select a folder/thread in the sidebar.
- Send in a thread and confirm it moves to the top of Today. Opening the same thread must leave its bucket unchanged. ⌘1 stays the first pinned thread, or the first visible row when nothing is pinned. Empty date buckets stay hidden.
- Hover a thread and click Pin; click its Unpin icon in the Pinned section.
- Click New chat in the sidebar or press Cmd+N (Control+N elsewhere; File > New Chat on macOS; the Windows menu bar is not verified, but Control+N works there. Linux shows no menu bar, because the app draws its own title bar with minimise, maximise and close buttons, but the shortcut still works). A folder row also has a "+" (`New chat in <folder>`) that opens New chat for that folder; project rows show under Projects grouping, or under Time only for a folder with no threads. A fast double Enter starts only one thread. Shift+Cmd+O still works as an alias. Shift+Cmd+N opens a new window instead.
- Open the one thread-actions menu from the header Thread actions button or by right-clicking a row; Cmd-K lists the same actions. It offers Rename thread (Shift+Cmd+R, inline), Pin thread/Unpin thread, Archive thread (Shift+Cmd+A; an archived thread shows Restore thread instead of Pin and Archive), Mark as read (only when the thread has unseen updates), Add/Edit scheduled task, Copy session ID.
- Cmd-K opens the command palette (Recents, Chats, Projects, Actions); Cmd-P opens the file palette; Ctrl-Tab opens the Recent threads switcher; Cmd+B toggles the sidebar. Drag the sidebar edge ("Sidebar width" separator, also arrow keys) to resize it; the width persists and double-click resets it.
- Open a project through the sidebar Open project button or Cmd+O on macOS (OS folder picker; no Control+O elsewhere); this is a separate native entry.

## Driving it with Playwright

Preconditions: isolated profile and two fixture folders for sidebar switching.

Each surface's owning spec lives under `apps/desktop/tests/core/` — `navigation`, `composer-controls`, `sidebar-ordering`, `stop-running-prompt`, `sidebar-recency`, `thread-menu`, `thread-switcher`, `command-palette`, `sidebar-toggle`, `sidebar-layout`, `sidebar-folder-collapse`, `thread-hierarchy-archive`, `sidebar-drawer`, `window-controls` — run via `test:e2e:runner`. `--maintenance` adds the live-provider New chat path (Show more Today) and pin/unpin while a run is going. The real native folder dialog is `pnpm --filter @theta-desktop/desktop run test:prod:open-folder-real`.

- **Proof:** record the selected row, topbar title, draft before shutdown and after relaunch, with action traces. Cover sidebar and keyboard entries separately when claiming both.

## Gotchas

- `createNamedThread` uses IPC; this existing spec proves selection/draft behavior, not user-driven thread creation or provider execution.
- The recency spec also seeds sessions through IPC and older `catalogs.json` / `lastInteractedAt` timestamps; it proves list shape and shortcuts, not New chat.
- Injected transcript deltas establish renderer behavior only; real run proof belongs in live.
- Testing unpin only while idle or after restart misses action-queue blocking. Require the pin change before the active prompt completes. For live-provider confirmation, exercise the same controls during a real running follow-up and check that the run continues; the default conversation recipe does not currently include this checkpoint.
- Core `initialWorkspaces` is fixture setup, not native-picker proof.
- `thread-hierarchy-archive.spec.ts` seeds the parent links; no spec drives a real agent starting a child, and none archives a parent from the sidebar.
- The `prove.sh` lanes use a wide window, so they never see the narrow drawer.
