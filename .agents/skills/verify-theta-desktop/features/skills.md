# Skills

Users browse workspace skills, inspect a skill, and insert its command into the conversation composer.

## Sub-features

- `skills-browse`: discover a workspace skill and inspect its detail.
- `skills-try`: insert its slash command through Try.
- `skills-alias`: find a skill using its name or full command.

## Driving it with Playwright

Preconditions: isolated workspace containing the Demo Skill/Plan Loop fixtures created by the spec; an existing fixture thread.

- **Visible maintenance:** `.agents/skills/verify-theta-desktop/scripts/prove.sh --maintenance` opens Skills, requires Demo Skill, clicks Try, and checks composer `/skill:demo-skill `. It then fills `/plan`, `/plan-loop`, and `/skill:plan-loop` and requires `slash-menu` to contain Plan Loop. It seeds those skill files in a scratch Git workspace; it does not execute the skill through a provider.
- **Core regression:** `pnpm --filter @theta-desktop/desktop run test:e2e:runner -- apps/desktop/tests/core/skills-settings.spec.ts`.
- **Proof:** capture the selected skill, Try action, resulting composer value, and each alias menu. Settings-toggle coverage is mapped separately.

Extensions (the Extensions tab and its Theta tools switches, the sidebar Customizations button, the extension dock, dialogs, view panel, notify toast and transcript messages) have no feature file and no `prove.sh` lane; only `apps/desktop/tests/core/extension*.spec.ts` covers them.

## Gotchas

- Inserting a command does not prove executing the skill through a provider.
- Settings > General > "Skill slash commands" (switch label `Enable skill slash commands`) can intentionally hide skill slash commands. Check it before interpreting a missing menu as a discovery failure.
