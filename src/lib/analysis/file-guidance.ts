/**
 * What to tell the user about a selected file, and where they could go next.
 * Shared by the graph and the side panel so both always say the same thing.
 * Every statement is derived from the analysis data or the file's name; no
 * file roles are guessed.
 */
import { categoryLabel, fileCategory, fileStatus, type FileCategory, type FileStatus } from "./file-kind.ts";
import { isTestPath } from "./sources.ts";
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
      ? `${plural(importers, "TypeScript file")} ${importers === 1 ? "imports" : "import"} it.`
      : partial
        ? "No analyzed TypeScript file imports it, though some files weren't analyzed."
        : "No TypeScript file in this repository imports it, so the graph is empty.";

  if (status.kind === "analyzed") {
    if (hasGraph) return { ...base, kind: "dependencies", title: "", message: "" };
    return {
      ...base,
      kind: "isolated",
      title: "No dependencies detected",
      message:
        "Repo Compass analyzed this file: it doesn't import other files from this repository, and no analyzed file imports it." +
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
          "This repository has no TypeScript source files, so Repo Compass can't map its dependencies. You can still browse the files and read them on GitHub.",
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

const GENERIC_REASON = "Repo Compass reads imports from TypeScript files only, so this file has no imports of its own here.";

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
    const text = parts.filter(Boolean).join(" · ") || "no repository imports";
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

  // Starting points: the root README, then the most-imported non-test files.
  const start: Suggestion[] = [];
  const seen = new Set([path, ...nearby.map((s) => s.path)]);
  const readme = filePaths.find((p) => !p.includes("/") && README_RE.test(p));
  if (readme && !seen.has(readme)) {
    start.push({ path: readme, reason: "The repository's README" });
    seen.add(readme);
  }
  const popular = Object.entries(data.importedBy)
    .filter(([p, by]) => by.length > 0 && !seen.has(p) && !isTestPath(p))
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  for (const [p, by] of popular) {
    if (start.length >= limits.start) break;
    start.push({ path: p, reason: `Imported by ${plural(by.length, "file")}` });
  }
  return { nearby, start };
}
