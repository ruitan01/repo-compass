/**
 * What to tell the user about a selected file, and where they could go next.
 * Shared by the graph and the side panel so both always say the same thing.
 * Every statement is derived from the analysis data or the file's name; no
 * file roles are guessed.
 */
import { categoryLabel, fileCategory, fileStatus, type FileCategory, type FileStatus } from "./file-kind.ts";
import { resolvePackageEntry, type ResolvedEntry } from "./package-entries.ts";
import { isAnalyzableSource, isTestPath } from "./sources.ts";
import type { ImportAnalysis } from "./types.ts";

export interface FileGuidance {
  /**
   * - "dependencies": analyzed or imported, with something to show in the graph
   * - "isolated": analyzed, but no repository imports in either direction
   * - "not_analyzed": the file's own imports aren't known (docs, config, JS, skipped, …)
   */
  kind: "dependencies" | "isolated" | "not_analyzed";
  category: FileCategory;
  /** e.g. "Documentation file", "JavaScript file". */
  label: string;
  status: FileStatus;
  /** Distinct repository files this file imports. */
  internalImports: number;
  /** Analyzed files that import this file. */
  importers: number;
  /** Whether the graph has any neighbors to draw. */
  hasGraph: boolean;
  /** Short heading, e.g. "No dependencies detected". Empty for "dependencies". */
  title: string;
  /** One or two plain sentences explaining the state. Empty for "dependencies". */
  message: string;
}

const TS_EXTENSIONS = ".ts, .tsx, .mts, .cts";

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

function kb(bytes: number): string {
  return `${Math.round(bytes / 1024)} KB`;
}

export function describeFile(path: string, data: ImportAnalysis): FileGuidance {
  const status = fileStatus(path, data);
  const category = fileCategory(path);
  const label = categoryLabel(path, category);
  const internalImports = new Set((data.imports[path] ?? []).flatMap((r) => (r.resolved ? [r.resolved] : []))).size;
  const importers = data.importedBy[path]?.length ?? 0;
  const hasGraph = internalImports > 0 || importers > 0;
  const partial = data.stats.overLimit > 0 || data.treeTruncated;
  const base = { category, label, status, internalImports, importers, hasGraph };

  const importersSentence =
    importers > 0
      ? `Incoming imports were detected from ${plural(importers, "analyzed file")}.`
      : `No incoming imports were detected in the analyzed files${partial ? ", and some files weren't analyzed" : ""}.`;

  if (status.kind === "analyzed") {
    if (hasGraph) return { ...base, kind: "dependencies", title: "", message: "" };
    return {
      ...base,
      kind: "isolated",
      title: "No dependencies detected",
      message:
        "Repo Compass analyzed this file but detected no imports of other repository files, and no incoming imports in the analyzed files." +
        (partial ? " Some files weren't analyzed, so an importer could be missing." : ""),
    };
  }

  let title = label;
  let reason: string;
  switch (status.kind) {
    case "unsupported_repo":
      return {
        ...base,
        kind: "not_analyzed",
        title: label,
        message:
          (data.treeTruncated
            ? "No TypeScript source files were found in the part of this repository's file tree that GitHub returned, so Repo Compass can't map its dependencies."
            : "This repository has no TypeScript source files, so Repo Compass can't map its dependencies.") +
          " You can still browse the files and preview them.",
      };
    case "skipped":
      title = status.reason === "too_large" ? "Not analyzed: file too large" : "Not analyzed: download failed";
      reason =
        status.reason === "too_large"
          ? `Files larger than ${kb(data.limits.maxFileBytes)} are skipped, so this file's imports weren't read.`
          : "GitHub didn't return this file during the analysis, so its imports weren't read.";
      break;
    case "over_limit":
      title = "Not analyzed: analysis limit reached";
      reason = `This repository has more than ${data.limits.maxFiles.toLocaleString()} TypeScript files, and this one wasn't reached. Root src/ and lib/ folders are analyzed first.`;
      break;
    case "not_analyzable":
      reason = CATEGORY_REASONS[category];
      break;
  }
  return { ...base, kind: "not_analyzed", title, message: `${reason} ${importersSentence}` };
}

const GENERIC_REASON = "Repo Compass reads imports from TypeScript files only, so this file's own imports aren't tracked.";

const CATEGORY_REASONS: Record<FileCategory, string> = {
  source: GENERIC_REASON,
  documentation: "Documentation isn't code, so Repo Compass doesn't track imports for it.",
  config: "Config files set up tools like the package manager, compiler or linter. Repo Compass only reads imports in TypeScript files.",
  unsupported_source: `Repo Compass reads imports from TypeScript files (${TS_EXTENSIONS}) only, so the imports in this file weren't analyzed.`,
  declaration: "Type declaration (.d.ts) files only describe types, so Repo Compass doesn't analyze their imports.",
  generated: "Files in build output and dependency folders (node_modules, dist, build, .next, coverage) are skipped.",
  style: GENERIC_REASON,
  data: GENERIC_REASON,
  asset: GENERIC_REASON,
  other: GENERIC_REASON,
};

// ---------------------------------------------------------------------------
// Suggestions

export interface Suggestion {
  path: string;
  /** Why it's suggested, from the data only, e.g. "Same folder · imported by 4". */
  reason: string;
}

export interface Suggestions {
  /** Analyzed TypeScript files closest to the selected file in the folder tree. */
  nearby: Suggestion[];
  /** The README and the most-imported files: general starting points. */
  start: Suggestion[];
}

const README_RE = /^readme(?:\.(?:md|mdx|markdown|rst|txt))?$/i;

function dirOf(path: string): string[] {
  const parts = path.split("/");
  parts.pop();
  return parts;
}

/** Steps between two folders in the tree (up from one to the common ancestor, then down). */
function folderDistance(a: string[], b: string[]): number {
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common++;
  return a.length - common + (b.length - common);
}

/**
 * Files worth opening next from `path`. `filePaths` is every file in the
 * repository tree (used to find the README).
 */
export function suggestNextFiles(
  path: string,
  data: ImportAnalysis,
  filePaths: readonly string[],
  limits = { nearby: 4, start: 3 },
): Suggestions {
  const degree = (p: string) => ({
    importers: data.importedBy[p]?.length ?? 0,
    imports: new Set((data.imports[p] ?? []).flatMap((r) => (r.resolved ? [r.resolved] : []))).size,
  });
  const describe = (p: string, prefix?: string) => {
    const d = degree(p);
    const parts = [prefix];
    if (d.importers > 0) parts.push(`imported by ${d.importers}`);
    if (d.imports > 0) parts.push(`imports ${d.imports}`);
    const text = parts.filter(Boolean).join(" · ") || "no repository imports detected";
    return text[0].toUpperCase() + text.slice(1);
  };

  // Nearby: analyzed files ranked by folder distance, then by how connected
  // they are. Files with no repository imports either way would be another
  // dead end, so they're only used when nothing else is available; tests
  // likewise, unless the selected file is a test.
  const here = dirOf(path);
  const candidates = Object.keys(data.imports)
    .filter((p) => p !== path)
    .map((p) => {
      const d = degree(p);
      return { p, dist: folderDistance(here, dirOf(p)), links: d.importers + d.imports, test: isTestPath(p) };
    });
  const preferred = candidates.filter((c) => c.links > 0 && (isTestPath(path) || !c.test));
  const ranked = (preferred.length > 0 ? preferred : candidates)
    .sort((a, b) => a.dist - b.dist || b.links - a.links || a.p.localeCompare(b.p))
    .slice(0, limits.nearby);
  const nearby = ranked.map(({ p, dist }) =>
    ({ path: p, reason: describe(p, dist === 0 && here.length > 0 ? "same folder" : undefined) }),
  );

  // General starting points, minus the selected file and nearby suggestions.
  const start = recommendStartingPoints(data, filePaths, {
    limit: limits.start,
    exclude: new Set([path, ...nearby.map((s) => s.path)]),
  });
  return { nearby, start };
}

// ---------------------------------------------------------------------------
// Where to start

export interface StartingPoint extends Suggestion {
  kind: "readme" | "entry" | "hub";
}

/** Entry points recommended at most (packages with many exports would crowd out the rest). */
const MAX_ENTRY_POINTS = 2;
/** A "highly connected" file is imported by at least this many analyzed files. */
const MIN_HUB_IMPORTERS = 2;

/**
 * A short, curated reading list for a repository: the root README, verified
 * package.json entry points, then the most-imported non-test TypeScript
 * sources. Every file exists in `filePaths`, appears once, and has a factual
 * reason. Works without analysis data (unsupported repositories) too.
 */
export function recommendStartingPoints(
  data: ImportAnalysis,
  filePaths: readonly string[],
  { limit = 5, exclude = new Set<string>() }: { limit?: number; exclude?: ReadonlySet<string> } = {},
): StartingPoint[] {
  const files = new Set(filePaths);
  const seen = new Set(exclude);
  const out: StartingPoint[] = [];
  const push = (path: string, reason: string, kind: StartingPoint["kind"]) => {
    if (out.length >= limit || seen.has(path)) return false;
    seen.add(path);
    out.push({ path, reason, kind });
    return true;
  };

  const readme = filePaths.find((p) => !p.includes("/") && README_RE.test(p));
  if (readme) push(readme, "The repository's README", "readme");

  let entries = 0;
  for (const entry of data.packageEntries ?? []) {
    if (entries >= MAX_ENTRY_POINTS) break;
    const resolved = resolvePackageEntry(entry, files);
    if (!resolved || isTestPath(resolved.path)) continue;
    // Node's implied index.js only applies to that exact file.
    if (resolved.implied && resolved.path !== "index.js") continue;
    if (push(resolved.path, entryReason(resolved), "entry")) entries++;
  }

  const hubs = Object.entries(data.importedBy)
    .filter(([p, by]) => by.length >= MIN_HUB_IMPORTERS && isAnalyzableSource(p) && !isTestPath(p))
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  for (const [p, by] of hubs) {
    if (out.length >= limit) break;
    push(p, `Imported by ${plural(by.length, "analyzed file")}`, "hub");
  }
  return out;
}

function entryReason(e: ResolvedEntry): string {
  if (e.implied) return `Default entry: package.json has no "main", so Node.js loads index.js`;
  const target = e.target.replace(/^\.\//, "");
  if (e.path === target) return `Listed as "${e.field}" in package.json`;
  return `Source of "${e.field}" (${target}) in package.json`;
}
