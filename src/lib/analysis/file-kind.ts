/**
 * What kind of file a path is, and what the import analysis knows about it.
 * Pure and dependency-free, so it is safe to use from client code. Categories
 * come only from file names and extensions; nothing is inferred about what a
 * file does.
 */
import { isAnalyzableSource, isDeclarationFile, isExcludedPath } from "./sources.ts";
import type { ImportAnalysis, SkipReason } from "./types.ts";

export type FileCategory =
  /** TypeScript source that the analysis parses. */
  | "source"
  /** Code in a language (or flavor) the analysis doesn't parse, e.g. .js, .py. */
  | "unsupported_source"
  /** TypeScript declaration file (.d.ts). */
  | "declaration"
  /** Inside build output or dependencies (node_modules, dist, …). */
  | "generated"
  | "documentation"
  | "config"
  | "style"
  | "data"
  | "asset"
  | "other";

const DOC_EXT_RE = /\.(?:md|mdx|markdown|rst|adoc|asciidoc|txt)$/i;
const DOC_NAME_RE = /^(?:readme|license|licence|changelog|changes|history|contributing|code_of_conduct|security|authors|contributors|notice|copying|support|governance|codeowners)(?:\..*)?$/i;

// Well-known config files by exact name (lower-cased).
const CONFIG_NAMES = new Set([
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "bun.lock",
  "bun.lockb",
  "deno.json",
  "deno.jsonc",
  "vercel.json",
  "netlify.toml",
  "turbo.json",
  "nx.json",
  "lerna.json",
  "renovate.json",
  "biome.json",
  "biome.jsonc",
  "components.json",
  "dockerfile",
  "makefile",
  "procfile",
  "cargo.toml",
  "go.mod",
  "go.sum",
  "pyproject.toml",
  "requirements.txt",
  "gemfile",
  "gemfile.lock",
]);
const CONFIG_RE = [
  /^(?:ts|js)config(?:\..+)?\.json$/i, // tsconfig.json, tsconfig.build.json
  /\.config\.[cm]?[jt]s$/i, // vite.config.ts, jest.config.js (TS ones are analyzed as source first)
  /\.config\.json$/i,
  /^\.[\w.-]*rc(?:\.[\w]+)?$/i, // .npmrc, .eslintrc.json, .prettierrc.yaml
  /^\.(?:editorconfig|gitignore|gitattributes|gitmodules|npmignore|prettierignore|eslintignore|dockerignore|nvmrc|node-version|env(?:\..+)?)$/i,
  /\.(?:ya?ml|toml|ini|cfg|conf|properties)$/i,
];

const UNSUPPORTED_SOURCE_RE =
  /\.(?:[cm]?jsx?|vue|svelte|astro|py|go|rs|java|kt|kts|scala|rb|php|cs|fs|swift|m|mm|c|cc|cpp|cxx|h|hh|hpp|dart|lua|ex|exs|erl|clj|hs|elm|zig|nim|r|jl|pl|sh|bash|zsh|fish|ps1|bat|sql|graphql|gql|proto|sol)$/i;
const STYLE_RE = /\.(?:css|scss|sass|less|styl|pcss)$/i;
const DATA_RE = /\.(?:json|jsonc|json5|csv|tsv|xml|lock|snap|map)$/i;
const ASSET_RE =
  /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|mp3|wav|ogg|mp4|webm|mov|woff2?|ttf|otf|eot|pdf|zip|gz|tgz|wasm)$/i;

function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Classify a file by its path alone. */
export function fileCategory(path: string): FileCategory {
  const name = baseName(path);
  const lower = name.toLowerCase();
  if (isExcludedPath(path)) return "generated";
  if (isAnalyzableSource(path)) return "source";
  if (isDeclarationFile(path)) return "declaration";
  if (path.startsWith(".github/") || CONFIG_NAMES.has(lower) || CONFIG_RE.some((re) => re.test(name))) return "config";
  if (DOC_NAME_RE.test(name) || DOC_EXT_RE.test(name) || /^(?:agents|claude)\.md$/i.test(name)) return "documentation";
  if (UNSUPPORTED_SOURCE_RE.test(name)) return "unsupported_source";
  if (STYLE_RE.test(name)) return "style";
  if (DATA_RE.test(name)) return "data";
  if (ASSET_RE.test(name)) return "asset";
  return "other";
}

const CATEGORY_LABELS: Record<FileCategory, string> = {
  source: "TypeScript source file",
  unsupported_source: "Source file",
  declaration: "Type declaration file",
  generated: "Build output or dependency",
  documentation: "Documentation file",
  config: "Configuration file",
  style: "Stylesheet",
  data: "Data file",
  asset: "Image, font or media file",
  other: "File",
};

/** A short, human-readable label, e.g. "Documentation file" or "JavaScript file". */
export function categoryLabel(path: string, category = fileCategory(path)): string {
  if (category === "unsupported_source") {
    const lang = languageName(path);
    return lang ? `${lang} file` : CATEGORY_LABELS.unsupported_source;
  }
  return CATEGORY_LABELS[category];
}

const LANGUAGES: Array<[RegExp, string]> = [
  [/\.[cm]?jsx?$/i, "JavaScript"],
  [/\.vue$/i, "Vue"],
  [/\.svelte$/i, "Svelte"],
  [/\.astro$/i, "Astro"],
  [/\.py$/i, "Python"],
  [/\.go$/i, "Go"],
  [/\.rs$/i, "Rust"],
  [/\.java$/i, "Java"],
  [/\.kts?$/i, "Kotlin"],
  [/\.rb$/i, "Ruby"],
  [/\.php$/i, "PHP"],
  [/\.cs$/i, "C#"],
  [/\.swift$/i, "Swift"],
  [/\.(?:c|h)$/i, "C"],
  [/\.(?:cc|cpp|cxx|hh|hpp)$/i, "C++"],
  [/\.(?:sh|bash|zsh|fish)$/i, "Shell script"],
  [/\.sql$/i, "SQL"],
];

function languageName(path: string): string | null {
  return LANGUAGES.find(([re]) => re.test(path))?.[1] ?? null;
}

/** What the import analysis knows about one file. */
export type FileStatus =
  /** Parsed: its imports are known. */
  | { kind: "analyzed" }
  /** An analyzable source that was skipped for a per-file reason. */
  | { kind: "skipped"; reason: SkipReason }
  /** An analyzable source left out because the repository exceeded the analysis limits. */
  | { kind: "over_limit" }
  /** Not a file the analysis parses (docs, config, JavaScript, …). Its importers are still known. */
  | { kind: "not_analyzable" }
  /** The repository has no TypeScript sources, so nothing was analyzed. */
  | { kind: "unsupported_repo" };

export function fileStatus(path: string, data: ImportAnalysis): FileStatus {
  if (data.status === "unsupported") return { kind: "unsupported_repo" };
  if (data.imports[path]) return { kind: "analyzed" };
  const reason = data.skipped[path];
  if (reason) return { kind: "skipped", reason };
  if (isAnalyzableSource(path)) return { kind: "over_limit" };
  return { kind: "not_analyzable" };
}
