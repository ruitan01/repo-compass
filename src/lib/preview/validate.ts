/**
 * Input validation and content checks for file previews. Pure and
 * dependency-free so it is unit tested; the server route relies on it.
 */
import { fileCategory } from "../analysis/file-kind.ts";
import { parseRepoInput } from "../github/parse.ts";
import type { RepoRef } from "../github/types.ts";

/** Largest file shown in the preview (bytes). Enforced on the tree size and while reading. */
export const PREVIEW_MAX_BYTES = 256 * 1024;
/** Longest accepted path (GitHub allows long paths, but nothing sensible is longer). */
export const MAX_PATH_LENGTH = 1024;

const SHA_RE = /^[0-9a-f]{40}$/i;
// Control characters (including NUL, CR, LF) never appear in real repository paths.
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

/**
 * A repository-relative file path: no leading or trailing slash, no empty,
 * "." or ".." segments, no backslashes or control characters. Membership in
 * the repository tree is checked separately on the server.
 */
export function isSafeRepoPath(path: string): boolean {
  if (!path || path.length > MAX_PATH_LENGTH) return false;
  if (CONTROL_RE.test(path) || path.includes("\\")) return false;
  return path.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..");
}

export type PreviewParams = { ok: true; repo: RepoRef; commit: string; path: string } | { ok: false; message: string };

/** Validate the preview route's query parameters. */
export function parsePreviewParams(params: URLSearchParams): PreviewParams {
  const repo = parseRepoInput(params.get("repo") ?? "");
  const commit = params.get("commit") ?? "";
  const path = params.get("path") ?? "";
  if (!repo) return { ok: false, message: "Provide a GitHub repository as owner/name." };
  if (!SHA_RE.test(commit)) return { ok: false, message: "Provide the 40-character commit SHA of the repository tree." };
  if (!isSafeRepoPath(path)) return { ok: false, message: "Provide a valid file path inside the repository." };
  return { ok: true, repo, commit: commit.toLowerCase(), path };
}

// Extensions that are binary even though fileCategory() doesn't call them assets.
const EXTRA_BINARY_RE =
  /\.(?:lockb|exe|dll|so|dylib|a|o|obj|class|jar|war|pyc|pyo|node|bin|dat|db|sqlite3?|7z|rar|bz2|xz|zst|tar|psd|ai|sketch|fig|xls[xm]?|docx?|pptx?|key|numbers|pages|mp4|m4a|flac|aac|avi|mkv)$/i;

/** Whether a path is a known binary format by its extension (images, fonts, archives, …). */
export function isBinaryPath(path: string): boolean {
  return fileCategory(path) === "asset" || EXTRA_BINARY_RE.test(path);
}

/** Bytes checked for NUL characters (like git's binary detection). */
const SNIFF_BYTES = 8000;

/**
 * Decode file bytes as UTF-8 text, or return null if they look binary: a NUL
 * byte near the start, or invalid UTF-8 anywhere. A UTF-8 BOM is dropped.
 */
export function decodeText(bytes: Uint8Array): string | null {
  const head = bytes.subarray(0, SNIFF_BYTES);
  if (head.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Read a byte stream, giving up (and cancelling the stream) as soon as more
 * than `maxBytes` arrive, so an oversized upstream response is never fully
 * downloaded or buffered.
 */
export async function readWithLimit(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; reason: "too_large" }> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return { ok: true, bytes };
}

/** Split text into lines for display (CRLF and CR line endings included). */
export function splitLines(text: string): string[] {
  const lines = text.split(/\r\n|\r|\n/);
  // A trailing newline doesn't start another line.
  if (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return lines;
}

/**
 * Tracks the latest request so responses for an earlier file or repository
 * are ignored, even if they arrive after a newer one.
 */
export function latestRequest() {
  let current = 0;
  return {
    /** Start a request; returns its token. */
    begin: () => ++current,
    /** Whether `token` is still the latest request. */
    isCurrent: (token: number) => token === current,
    /** Invalidate every outstanding request (e.g. when the preview closes). */
    cancel: () => {
      current++;
    },
  };
}
