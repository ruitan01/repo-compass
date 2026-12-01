/**
 * Entry points declared in a repository's root package.json, and how they
 * map to files that actually exist. Pure and client-safe; the server only
 * downloads package.json and passes its text to `readPackageEntries`.
 */
import { isAnalyzableSource } from "./sources.ts";
import type { PackageEntry } from "./types.ts";

/** Entry fields in the order they're recommended. */
const FIELDS = ["exports", "main", "module", "bin", "types", "typings"] as const;
/** At most this many raw entries are kept (packages with many subpath exports). */
const MAX_ENTRIES = 12;

/**
 * Extract entry targets from package.json text. Invalid JSON yields []. When
 * there is no "main" and no "exports", Node falls back to index.js, which is
 * reported as `{ field: "main", target: "index.js", implied: true }`.
 */
export function readPackageEntries(text: string): PackageEntry[] {
  let pkg: unknown;
  try {
    pkg = JSON.parse(text);
  } catch {
    return [];
  }
  if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) return [];
  const json = pkg as Record<string, unknown>;

  const out: PackageEntry[] = [];
  const add = (field: string, target: unknown) => {
    // JSON targets (e.g. "./package.json": "./package.json") aren't code entry points.
    if (typeof target === "string" && target.trim() && !/\.json$/i.test(target) && out.length < MAX_ENTRIES) {
      if (!out.some((e) => e.target === target)) out.push({ field, target });
    }
  };
  for (const field of FIELDS) {
    const value = json[field];
    if (field === "exports") collectExports(value, (t) => add("exports", t));
    else if (field === "bin" && value && typeof value === "object") Object.values(value).forEach((t) => add("bin", t));
    else add(field, value);
  }
  if (json.main === undefined && json.exports === undefined) out.push({ field: "main", target: "index.js", implied: true });
  return out;
}

/**
 * The "." export first (its "import"/"default" conditions before others),
 * then subpath exports, depth-first. Only plain string targets are kept.
 */
function collectExports(value: unknown, add: (target: string) => void) {
  if (typeof value === "string") return add(value);
  if (Array.isArray(value)) return value.forEach((v) => collectExports(v, add));
  if (!value || typeof value !== "object") return;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj);
  const isSubpathMap = keys.some((k) => k.startsWith("."));
  const ordered = isSubpathMap
    ? [".", ...keys.filter((k) => k !== ".")]
    : ["source", "import", "default", "require", ...keys.filter((k) => !["source", "import", "default", "require", "types"].includes(k))];
  for (const k of ordered) if (k in obj && !k.includes("*")) collectExports(obj[k], add);
}

export interface ResolvedEntry {
  /** The repository file to recommend. */
  path: string;
  field: string;
  /** The target as written in package.json, e.g. "./dist/index.js". */
  target: string;
  /** True when `path` is the TypeScript source of a build output target. */
  fromBuild: boolean;
  implied: boolean;
}

const BUILD_DIR_RE = /^(?:dist|distribution|build|lib|out|esm|cjs|es|umd)\//;
/** Where the TypeScript source of build output usually lives. */
const SOURCE_DIRS = ["src", "source", "lib"];
const JS_EXT_RE = /\.(?:d\.)?[cm]?[jt]sx?$/;
const SOURCE_EXTS = [".ts", ".tsx", ".mts", ".cts"];

/**
 * Map a package.json target to an existing repository file. Tries, in order:
 * the exact file, a TypeScript file with the same name, and the TypeScript
 * source of a build output file (dist/index.js → src/index.ts). Returns null
 * if none exists, so nonexistent files are never recommended.
 */
export function resolvePackageEntry(entry: PackageEntry, files: ReadonlySet<string>): ResolvedEntry | null {
  const target = entry.target.replace(/^\.\//, "").replace(/\/$/, "");
  if (!target || target.startsWith("../") || target.includes("*")) return null;
  const result = (path: string, fromBuild: boolean): ResolvedEntry => ({
    path,
    field: entry.field,
    target: entry.target,
    fromBuild,
    implied: entry.implied ?? false,
  });

  // Prefer the TypeScript source over a compiled or declaration file.
  const stem = target.replace(JS_EXT_RE, "");
  const sourceStems = BUILD_DIR_RE.test(target)
    ? [...SOURCE_DIRS.map((dir) => target.replace(BUILD_DIR_RE, `${dir}/`).replace(JS_EXT_RE, "")), stem]
    : [stem];
  for (const s of sourceStems) {
    for (const candidate of [...SOURCE_EXTS.map((ext) => s + ext), ...SOURCE_EXTS.map((ext) => `${s}/index${ext}`)]) {
      if (files.has(candidate) && isAnalyzableSource(candidate)) return result(candidate, candidate !== target && BUILD_DIR_RE.test(target));
    }
  }
  if (files.has(target)) return result(target, false);
  return null;
}
