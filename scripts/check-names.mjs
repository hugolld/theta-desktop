import { execFile } from "node:child_process";
import { readFile, readlink, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");

// Old brand identifiers. After the keep names below are removed from a file, any
// occurrence of one of these fails `pnpm check`. An upstream merge that brings a
// renamed identifier back must fail here instead of silently renaming the product
// again. Names of the pi agent itself never match; see NOTICE.md for the full rule.
const BANNED_STRINGS = [
  'app.setName("pi")',
  "<title>pi</title>",
  "pi-gui",
  "piApp",
  "PiDesktop",
  "PI_APP_",
  "PI_GUI_",
];

// Names that stay pi by decision: the pi agent's own names, stored values it reads,
// and upstream attribution. A file is checked with every occurrence of these removed,
// so a sanctioned name never trips the banned strings above.
const KEEP_NAMES = [
  "@earendil-works/pi-coding-agent",
  "PI_CODING_AGENT_DIR",
  "$pi-gui-computer-use-smoke",
  "minghinmatthewlam/pi-gui/issues/",
  "minghinmatthewlam/pi-gui/pull/",
  '"minghinmatthewlam/pi-gui"',
  "</pi-gui-file-attachments>",
  "<pi-gui-file-attachments>",
  "PI_GUI_LEASE_SURFACE",
  'surface: "pi-gui"',
  "refs/pi-gui/",
  "pi-gui.com",
  "pi-gui.json",
  "pi-gui.card",
  "pi-gui.pin",
  "pi-gui-desktop-views",
  "pi-gui-transcript-identity",
  "pi-gui-turn-capture",
  "pi-gui-thread-orchestration",
  "pi-gui-scheduled-tasks",
  "pi-gui-plan-limits",
  "pi-sdk-driver",
  '"pi-gui"',
];

// Historical records and upstream's own surfaces keep their old names on purpose.
// AGENTS.md and CLAUDE.md quote the banned strings in their names rule. The guard's
// own source and test, the rename lever's, and the two install-copy verifiers carry
// the strings by definition — rule data and absence assertions live in their sources.
const SKIPPED_PREFIXES = ["docs/", "plans/", "apps/website/", "examples/"];
const SKIPPED_FILES = new Set([
  "LICENSE",
  "LICENSE-THETA.md",
  "NOTICE.md",
  "pnpm-lock.yaml",
  "AGENTS.md",
  "CLAUDE.md",
  "scripts/check-names.mjs",
  "scripts/check-names.test.mjs",
  "scripts/rename-pi-names.mjs",
  "scripts/rename-pi-names.test.mjs",
  "scripts/verify-install-copy.mjs",
  "scripts/verify-homebrew-flow.mjs",
]);

// README's leading blockquote is the fork note: it names upstream on purpose. The
// rest of the README is checked like every other file.
export function stripForkNote(content) {
  const lines = content.split("\n");
  let index = 0;
  if (lines[0]?.startsWith("# ")) {
    index = 1;
  }
  while (index < lines.length && lines[index].trim() === "") {
    index += 1;
  }
  if (!lines[index]?.startsWith(">")) {
    return content;
  }
  let end = index;
  while (end < lines.length && lines[end].startsWith(">")) {
    end += 1;
  }
  return [...lines.slice(0, index), ...lines.slice(end)].join("\n");
}

/** Removes every keep-name occurrence, longest first so a longer name wins. */
export function stripKeepNames(content) {
  let next = content;
  for (const keep of [...KEEP_NAMES].sort((left, right) => right.length - left.length)) {
    next = next.split(keep).join("");
  }
  return next;
}

function isSkipped(relativePath) {
  return (
    SKIPPED_FILES.has(relativePath) ||
    SKIPPED_PREFIXES.some((prefix) => relativePath.startsWith(prefix))
  );
}

// The two identifiers a rename must never erase, and where they live: upstream's
// package stays a declared dependency of the workspace, and the thin driver keeps
// its name in its workspace package.json. See NOTICE.md.
const PROTECTED_DEPENDENCY = "@earendil-works/pi-coding-agent";
const PROTECTED_PACKAGE_NAME = "pi-sdk-driver";

/**
 * Assertions about the workspace's own structure, in the same spirit as the banned
 * strings above: a rename or restructure that erases a protected name must fail
 * `pnpm check` instead of passing silently.
 */
export async function collectWorkspaceIssues(rootDir = repoRoot) {
  const issues = [];
  // AGENTS.md is the repo instruction source of truth; root CLAUDE.md must stay a
  // symlink onto it so both entry names always read the same rules.
  try {
    const link = await readlink(path.join(rootDir, "CLAUDE.md"));
    const resolved = await realpath(path.resolve(rootDir, link));
    const agentsReal = await realpath(path.join(rootDir, "AGENTS.md"));
    if (resolved !== agentsReal) {
      issues.push(`CLAUDE.md is a symlink to ${link}, which does not resolve to AGENTS.md`);
    }
  } catch {
    issues.push("CLAUDE.md must be a symlink resolving to AGENTS.md");
  }
  const { stdout } = await execFileAsync("git", ["ls-files"], {
    cwd: rootDir,
    maxBuffer: 64 * 1024 * 1024,
  });
  const packageJsonFiles = stdout
    .split("\n")
    .filter((file) => file === "package.json" || file.endsWith("/package.json"));
  let protectedDependencyDeclared = false;
  let protectedPackageNameKept = false;
  for (const relativePath of packageJsonFiles) {
    let content;
    try {
      content = await readFile(path.join(rootDir, relativePath), "utf8");
    } catch {
      // Removed between listing and reading; nothing to check.
      continue;
    }
    let manifest;
    try {
      manifest = JSON.parse(content);
    } catch {
      continue;
    }
    const dependencyNames = Object.keys({
      ...manifest.dependencies,
      ...manifest.devDependencies,
      ...manifest.peerDependencies,
      ...manifest.optionalDependencies,
    });
    if (dependencyNames.includes(PROTECTED_DEPENDENCY)) {
      protectedDependencyDeclared = true;
    }
    if (typeof manifest.name === "string" && manifest.name.includes(PROTECTED_PACKAGE_NAME)) {
      protectedPackageNameKept = true;
    }
  }
  if (!protectedDependencyDeclared) {
    issues.push(`no package.json declares the protected dependency "${PROTECTED_DEPENDENCY}"`);
  }
  if (!protectedPackageNameKept) {
    issues.push(
      `no package.json name field keeps the protected identifier "${PROTECTED_PACKAGE_NAME}"`,
    );
  }
  return issues;
}

export async function collectViolations(rootDir = repoRoot) {
  const { stdout } = await execFileAsync("git", ["ls-files"], {
    cwd: rootDir,
    maxBuffer: 64 * 1024 * 1024,
  });
  const files = stdout.split("\n").filter(Boolean);
  const violations = [];
  for (const relativePath of files) {
    if (isSkipped(relativePath)) {
      continue;
    }
    let content;
    try {
      content = await readFile(path.join(rootDir, relativePath), "utf8");
    } catch {
      // Removed between listing and reading, or not valid text; nothing to check.
      continue;
    }
    if (relativePath === "README.md") {
      content = stripForkNote(content);
    }
    const stripped = stripKeepNames(content);
    for (const banned of BANNED_STRINGS) {
      if (stripped.includes(banned)) {
        violations.push({ file: relativePath, banned });
      }
    }
  }
  return violations;
}

function usage() {
  const rootIndex = process.argv.indexOf("--root");
  if (rootIndex !== -1) {
    return process.argv[rootIndex + 1];
  }
  return repoRoot;
}

async function main() {
  const root = usage();
  const violations = await collectViolations(root);
  // The workspace self-checks only make sense at the real repo: --root feeds the
  // guard's fixture trees (see check-names.test.mjs), which have no workspace layout.
  const workspaceIssues = process.argv.includes("--root") ? [] : await collectWorkspaceIssues(root);
  if (violations.length === 0 && workspaceIssues.length === 0) {
    console.log("No upstream brand names in tracked files.");
    return;
  }
  const details = [];
  if (violations.length > 0) {
    details.push("Upstream brand names found in tracked files:");
    for (const { file, banned } of violations) {
      details.push(`  ${file}: contains "${banned}"`);
    }
  }
  if (workspaceIssues.length > 0) {
    details.push("Protected workspace names drifted:");
    for (const issue of workspaceIssues) {
      details.push(`  ${issue}`);
    }
  }
  console.error(details.join("\n"));
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
