# CI baseline

`pnpm check` is the repository baseline: formatting, lint, architecture guards,
workspace typechecks, and the baseline test lane. Its exact step composition
lives in the root `package.json` scripts; job topology and CI-only lanes live in
`.github/workflows/ci.yml`. Desktop test lanes and verification walkthroughs
live in [apps/desktop/README.md](../apps/desktop/README.md).
