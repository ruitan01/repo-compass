/**
 * Client-side search and filters for the file tree. Pure, so it is unit
 * tested; it only narrows what the tree shows and never touches the import
 * analysis or the graph.
 */
import { isAnalyzableSource, isTestPath } from "./analysis/sources.ts";
import type { FileNode } from "./file-tree.ts";
import type { TreeEntry } from "./github/types.ts";

export interface FileFilter {
  /** Free text; every whitespace-separated term must appear in the file's path (case-insensitive). */
  query: string;
  /** Only TypeScript sources that the import analysis reads. */
  tsOnly: boolean;
  /** Hide test files, mocks, fixtures, stories and benchmarks. */
  hideTests: boolean;
}

export const NO_FILTER: FileFilter = { query: "", tsOnly: false, hideTests: false };

/** Above this many matches, folders aren't expanded automatically (rendering every row would be slow). */
export const MAX_AUTO_EXPAND_MATCHES = 400;

export function isFilterActive(f: FileFilter): boolean {
  return searchTerms(f.query).length > 0 || f.tsOnly || f.hideTests;
}

/** Lower-cased search terms; empty for a blank query. */
export function searchTerms(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/** Whether one file passes the search and filters. Terms match anywhere in the full path, so names match too. */
export function matchesFilter(path: string, terms: readonly string[], f: Pick<FileFilter, "tsOnly" | "hideTests">): boolean {
  if (f.tsOnly && !isAnalyzableSource(path)) return false;
  if (f.hideTests && isTestPath(path)) return false;
  if (terms.length === 0) return true;
  const lower = path.toLowerCase();
  return terms.every((t) => lower.includes(t));
}

export interface FilterResult {
  /** Matching files and submodules (folders are rebuilt from their paths). */
  entries: TreeEntry[];
  /** Set of matching paths, for "is the selected file visible?". */
  paths: ReadonlySet<string>;
  /** Matching files (submodules aren't counted, like the repository's file count). */
  matched: number;
  /** All files in the repository. */
  total: number;
  /**
   * Folders to open so every match is visible: only for a text search, and
   * only when there are at most MAX_AUTO_EXPAND_MATCHES matches.
   */
  expand: string[];
  /** True when a text search matched too many files to expand automatically. */
  tooManyToExpand: boolean;
}

export function filterEntries(entries: readonly TreeEntry[], f: FileFilter): FilterResult {
  const terms = searchTerms(f.query);
  const out: TreeEntry[] = [];
  const paths = new Set<string>();
  let matched = 0;
  let total = 0;
  for (const e of entries) {
    if (e.type === "dir") continue;
    if (e.type === "file") total++;
    // Filters describe source files; submodules only show up for a plain text search.
    if (e.type === "submodule" && (f.tsOnly || f.hideTests)) continue;
    if (!matchesFilter(e.path, terms, f)) continue;
    out.push(e);
    paths.add(e.path);
    if (e.type === "file") matched++;
  }

  const tooManyToExpand = terms.length > 0 && out.length > MAX_AUTO_EXPAND_MATCHES;
  const expand = new Set<string>();
  if (terms.length > 0 && !tooManyToExpand) {
    for (const e of out) for (const dir of ancestors(e.path)) expand.add(dir);
  }
  return { entries: out, paths, matched, total, expand: [...expand], tooManyToExpand };
}

/**
 * The already-sorted full tree, keeping only files in `keep` and the folders
 * that contain them. Much faster than rebuilding and re-sorting the tree from
 * the matches on every keystroke, and unchanged subtrees keep their identity.
 */
export function pruneTree(nodes: readonly FileNode[], keep: ReadonlySet<string>): FileNode[] {
  const out: FileNode[] = [];
  for (const n of nodes) {
    if (n.type === "dir") {
      const children = n.children ? pruneTree(n.children, keep) : [];
      if (children.length === 0) continue;
      const same = children.length === n.children!.length && children.every((c, i) => c === n.children![i]);
      out.push(same ? n : { ...n, children });
    } else if (keep.has(n.path)) {
      out.push(n);
    }
  }
  return out;
}

/** "a/b/c.ts" → ["a", "a/b"]. */
export function ancestors(path: string): string[] {
  const out: string[] = [];
  for (let i = path.indexOf("/"); i !== -1; i = path.indexOf("/", i + 1)) out.push(path.slice(0, i));
  return out;
}

/** Split a file name into plain and highlighted parts for the search terms. */
export function highlightParts(name: string, terms: readonly string[]): Array<{ text: string; match: boolean }> {
  if (terms.length === 0) return [{ text: name, match: false }];
  const lower = name.toLowerCase();
  const marked = new Array<boolean>(name.length).fill(false);
  for (const t of terms) {
    for (let i = lower.indexOf(t); i !== -1; i = lower.indexOf(t, i + t.length)) marked.fill(true, i, i + t.length);
  }
  const parts: Array<{ text: string; match: boolean }> = [];
  for (let i = 0; i < name.length; i++) {
    const last = parts.at(-1);
    if (last && last.match === marked[i]) last.text += name[i];
    else parts.push({ text: name[i], match: marked[i] });
  }
  return parts;
}
