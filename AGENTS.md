# Repo Guidelines

These rules apply for the full session.

## Workflow

- Define success criteria before coding; if unclear, stop and clarify.
- For non-trivial work, plan verification before editing: name the affected user flow, observable result, failure cases, and existing commands that prove them. Start with the checked-in [desktop verification skill](.agents/skills/verify-theta-desktop/SKILL.md) for desktop flows and [baseline checks](docs/ci-baseline.md) for repository checks.
- Do not create or switch to new branches to start work unless the user explicitly asks; respect the current branch or worktree as intentional.
- Commit in small focused checkpoints; don’t batch unrelated changes.
- Before closing non-trivial implementation work, review the diff for unnecessary abstractions, duplicate paths, unsafe escapes, and obsolete code; simplify within scope and rerun affected checks.

## Product

- This repo is building Theta, an Agentic Research Environment (ARE). It is a desktop workbench for scientists on the `pi` agent. Preserve that product direction.
- The ARE's first domain is biomedicine, with Medicinal Chemistry / CADD, Bioinformatics, and Big Data for Medicine / Clinics as the planned top subdomains. No domain tooling exists yet, so the domain scope is roadmap, not shipped capability.
- Desktop work is not done until it is verified on the real Electron surface, not only by unit tests.
- Transcript/timeline behavior, session correctness, and Codex-style UX are product features, not polish.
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
- `scripts/check-names.mjs` fails `pnpm check` when an upstream merge brings an old brand
  name back: any `pi-gui`, `piApp`, `PiDesktop`, `PI_APP_`, or `PI_GUI_` outside the keep
  names, or `app.setName("pi")` and `<title>pi</title>` anywhere. The exemptions are
  `LICENSE`, `NOTICE.md`, `docs/`, `apps/website/`, `examples/`, `plans/`, the rename and
  install-copy tooling, and README's fork note. [NOTICE.md](./NOTICE.md) lists the keep
  names.
