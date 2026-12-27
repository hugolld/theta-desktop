# Repo Guidelines

These rules apply for the full session.

## Status — Frozen (C0)

- Product development on the Codex-style workbench (`theta-desktop`) is **frozen**. Do not add new workbench panes, terminal/diff/worktree chrome, routing UI, or packaging/release work here.
- This repository remains in place for reference and selective chassis extraction. Do not delete existing code; keep [LICENSE](./LICENSE), [LICENSE-THETA.md](./LICENSE-THETA.md), and [NOTICE.md](./NOTICE.md) intact.
- User-facing development moves to the new MIT-licensed generic personal research companion desktop app in `hugolld/theta` (macOS first, loading `theta-agent` as a `pi` package with no npm dependency).
- Any code extracted from this repository into MIT-licensed `hugolld/theta` must respect the two-tier licensing boundary in [NOTICE.md](./NOTICE.md) (upstream code is MIT; Theta-authored files and edits are PolyForm NC unless cleanly rewritten under MIT or explicitly relicensed by the owner).

## Workflow

- Define success criteria before coding; if unclear, stop and clarify.
- For non-trivial work, plan verification before editing: name the affected user flow, observable result, failure cases, and existing commands that prove them. Start with the checked-in [desktop verification skill](.agents/skills/verify-theta-desktop/SKILL.md) for desktop flows and [baseline checks](docs/ci-baseline.md) for repository checks.
- Repository checks: run `pnpm check`; per-step detail lives in package.json scripts.
- Show a representative violation that fails for every new guard rule.
- Do not create or switch to new branches to start work unless the user explicitly asks; respect the current branch or worktree as intentional.
- Commit in small focused checkpoints; don’t batch unrelated changes.
- Before closing non-trivial implementation work, review the diff for unnecessary abstractions, duplicate paths, unsafe escapes, and obsolete code; simplify within scope and rerun affected checks.

## Product (Frozen — Reference Only)

- This repo was building Theta as a Codex-style Agentic Research Environment (ARE) desktop workbench for scientists on the `pi` agent. That product direction is frozen here (see **Status — Frozen (C0)** above); user-facing development continues in `hugolld/theta` as a generic personal research companion.
- The ARE's first domain was biomedicine, with Medicinal Chemistry / CADD, Bioinformatics, and Big Data for Medicine / Clinics as the planned top subdomains. No domain tooling shipped here.
- If maintenance or extraction verification runs against this repo, desktop work is still verified on the real Electron surface, not only by unit tests.
- Transcript/timeline behavior, session correctness, and Codex-style UX remain the reference baseline for this frozen tree.
- Prefer clean reimplementation over patching around local complexity.

## Safety

- Never delete user session history, cached transcripts, screenshots, or temp artifacts without approval.
- Treat files you didn’t edit as read-only when multiple agents may be working.
- Ask before destructive commands or history rewrites.

## Structure

- Prefer path-scoped guidance in nested `AGENTS.md` files over growing this file.
- Follow the ownership and migration guidance in [docs/architecture.md](docs/architecture.md); target folders are not evidence that a migration is complete.
- Keep the desktop renderer/main/preload boundary tight; avoid broad Node exposure to the renderer.
- Keep `pi-sdk-driver` thin over `pi-mono`; don’t fork or reimplement `pi` runtime behavior unless necessary.

## Source Of Truth

- Root `AGENTS.md` is the repo instruction source of truth.
- Root `CLAUDE.md` should remain a symlink to `AGENTS.md`.

## Names

- The product brand is Theta (`theta-desktop`); the pi coding agent keeps every name it owns.
- Never rename: the `pi` agent and its paths (`pi`, `@earendil-works/pi-coding-agent`,
  `~/.pi/agent`, `PI_CODING_AGENT_DIR`), `pi-sdk-driver`, the `@theta-desktop/*` package scope,
  and the `refs/pi-gui/snapshots/` refs in user repositories. See
  [NOTICE.md](./NOTICE.md).
- User-facing UI copy says "Theta" where it means the assistant (for example "Ask Theta to…"). Keep `pi` in paths, CLI commands, package names, and identifiers.
- `scripts/check-names.mjs` fails `pnpm check` on a reintroduced old brand name; [NOTICE.md](./NOTICE.md) lists the keep names and exemptions.
