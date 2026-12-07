import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// Exemption list (explicit, per the docs-drift guard contract).
//
// Cited repo-relative paths under these prefixes are never checked:
const exemptPathPrefixes = ["plans/", "node_modules/", ".artifacts/"];
//
// Absolute paths (/private/, /tmp/, /Users/...) are out of scope by
// construction: the bare-path matcher only fires on repo-relative shapes and
// requires the first segment to be an existing top-level repo entry.
//
// Out of scope by construction:
// - URLs (any "scheme://…"), markdown anchors ("#…"), and tilde ("~…")
//   user-home paths are not repo citations;
// - every other absolute path is out of scope: this guard validates
//   repo-relative prose only;
// - a bare path counts as a citation only when its first segment names an
//   existing top-level repo entry, so package specifiers
//   ("@theta-desktop/session-driver") and app-relative shorthand
//   ("tests/core/integrated-terminal.spec.ts") never match;
// - markdown code fences are exempt from the path check;
// - a candidate with a glob segment ("extension*.spec.ts") checks its
//   containing directory instead of the literal path.
// ---------------------------------------------------------------------------

const proseSkipDirectories = new Set(["node_modules", ".git", "dist", ".artifacts"]);
const testidSourceDirectories = ["apps/desktop/src", "apps/desktop/tests"];
const textExtensions = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".css",
  ".scss",
  ".html",
  ".json",
  ".md",
]);
const barePathPattern = /(?:[A-Za-z0-9_.@-]+\/)+[A-Za-z0-9_.@*-]*/g;
const testidPattern = /\bdata-testid\s*=\s*["']([^"']+)["']/g;

function walkFiles(root, directory, filter, files = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (proseSkipDirectories.has(entry.name)) continue;
      walkFiles(root, path.join(directory, entry.name), filter, files);
    } else if (entry.isFile() && filter(entry.name)) {
      files.push(path.join(directory, entry.name));
    }
  }
  return files;
}

/** All AGENTS.md files, every .agents/skills markdown file, and top-level docs/*.md. */
function collectProseFiles(root) {
  const agents = walkFiles(root, root, (name) => name === "AGENTS.md");
  const skillsDirectory = path.join(root, ".agents", "skills");
  const skills = existsSync(skillsDirectory)
    ? walkFiles(root, skillsDirectory, (name) => name.endsWith(".md"))
    : [];
  const docsDirectory = path.join(root, "docs");
  const docs = existsSync(docsDirectory)
    ? readdirSync(docsDirectory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
        .map((entry) => path.join(docsDirectory, entry.name))
    : [];
  return [...new Set([...agents, ...skills, ...docs].map((file) => path.resolve(file)))].sort();
}

/** Blank out fenced code blocks, preserving line positions. */
function stripFencedBlocks(content) {
  let insideFence = false;
  return content
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*(?:```|~~~)/.test(line)) {
        insideFence = !insideFence;
        return "";
      }
      return insideFence ? "" : line;
    })
    .join("\n");
}

function isUrlOrAnchor(target) {
  return /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#");
}

/** Strip prose punctuation a citation picked up from its sentence. */
function trimCandidate(candidate) {
  return candidate.replace(/[.,;:!?)\]>'"]+$/, "");
}

function isExemptCandidate(candidate) {
  const normalized = candidate.replace(/^\.\//, "");
  if (exemptPathPrefixes.some((prefix) => normalized.startsWith(prefix))) return true;
  if (normalized.startsWith("/")) return true; // absolutes: /private/ and /tmp/ above, rest out of scope
  return normalized.startsWith("~");
}

function skillBaseDirectory(root, proseFile) {
  const relative = path.relative(root, proseFile).split(path.sep).join("/");
  const match = /^\.agents\/skills\/([^/]+)\//.exec(relative);
  return match ? path.join(root, ".agents", "skills", match[1]) : undefined;
}

/**
 * Check one prose file. Links resolve against the file's directory first
 * (standard markdown) then the repo root and the owning skill's directory.
 * Bare paths must start with an existing top-level repo entry and resolve
 * against the repo root, the file's directory, or the owning skill directory.
 */
function checkProseFile(root, proseFile, topLevelNames, sourceContents, failures, stats) {
  const relativeFile = path.relative(root, proseFile).split(path.sep).join("/");
  const content = stripFencedBlocks(readFileSync(proseFile, "utf8"));
  const lines = content.split("\n");
  const proseDirectory = path.dirname(proseFile);
  const bases = [root, proseDirectory, skillBaseDirectory(root, proseFile)].filter(Boolean);

  const resolveExisting = (candidate) =>
    bases.some((base) => existsSync(path.resolve(base, candidate)));

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const where = `${relativeFile}:${lineNumber}`;

    const linkMatches = [...line.matchAll(/\[[^\]]*\]\(([^()]*)\)/g)];
    for (const linkMatch of linkMatches) {
      const raw = linkMatch[1].trim();
      if (!raw) continue;
      const target = raw.startsWith("<") ? raw.slice(1, raw.indexOf(">")) : raw.split(/\s+/)[0];
      if (!target || isUrlOrAnchor(target) || isExemptCandidate(target)) continue;
      stats.citations += 1;
      if (!resolveExisting(target)) {
        failures.push(`${where}: linked path does not exist: ${target}`);
      }
    }

    // A link's target is already checked above; skip it as a bare path too.
    const linkSpans = linkMatches.map((match) => [match.index, match.index + match[0].length]);
    const inLink = (index) => linkSpans.some(([start, end]) => index >= start && index < end);
    for (const pathMatch of line.matchAll(barePathPattern)) {
      if (inLink(pathMatch.index)) continue;
      let candidate = trimCandidate(pathMatch[0]);
      if (!candidate || isExemptCandidate(candidate)) continue;
      const [firstSegment] = candidate.split("/");
      if (!topLevelNames.has(firstSegment)) continue;
      stats.citations += 1;
      if (candidate.includes("*")) {
        // A glob citation proves the directory it lives in, not the literal name.
        candidate = candidate.slice(0, candidate.lastIndexOf("/") + 1);
      }
      if (!resolveExisting(candidate)) {
        failures.push(`${where}: cited path does not exist: ${candidate}`);
      }
    }

    if (relativeFile.startsWith(".agents/skills/")) {
      for (const testidMatch of line.matchAll(testidPattern)) {
        const testid = testidMatch[1];
        stats.testids += 1;
        if (!sourceContents.includes(testid)) {
          failures.push(
            `${where}: quoted data-testid "${testid}" does not appear in ${testidSourceDirectories.join(" or ")}`,
          );
        }
      }
    }
  });
}

/** Combined text of the renderer source and desktop test trees, for testid lookups. */
function collectSourceContents(root) {
  let contents = "";
  for (const directory of testidSourceDirectories) {
    const full = path.join(root, directory);
    if (!existsSync(full)) continue;
    for (const file of walkFiles(root, full, (name) => textExtensions.has(path.extname(name)))) {
      contents += `\n${readFileSync(file, "utf8")}`;
    }
  }
  return contents;
}

export function checkDocsDrift(root) {
  const proseFiles = collectProseFiles(root);
  if (!proseFiles.length) throw new Error("Docs drift check found no prose files.");
  const topLevelNames = new Set(readdirSync(root));
  const sourceContents = collectSourceContents(root);
  const failures = [];
  const stats = { citations: 0, testids: 0 };
  for (const proseFile of proseFiles) {
    checkProseFile(root, proseFile, topLevelNames, sourceContents, failures, stats);
  }
  return { failures, proseFiles: proseFiles.length, ...stats };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const result = checkDocsDrift(root);
  if (result.failures.length) {
    console.error(result.failures.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(
      `Docs drift passed (${result.proseFiles} prose files, ${result.citations} cited paths, ${result.testids} quoted testids).`,
    );
  }
}
