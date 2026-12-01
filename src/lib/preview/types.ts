/** Shared types for file previews. Safe to import from client code. */
import type { GitHubErrorCode } from "../github/types.ts";

export type FilePreview =
  /** Plain UTF-8 text, to be rendered as escaped text only. */
  | { status: "ok"; path: string; size: number; text: string }
  /** Larger than PREVIEW_MAX_BYTES (by the tree size or while reading). */
  | { status: "too_large"; path: string; size: number; limit: number }
  /** An image, font, archive or other non-text file. */
  | { status: "binary"; path: string; size: number };

export type FilePreviewResponse =
  | { ok: true; data: FilePreview }
  | { ok: false; error: { code: GitHubErrorCode; message: string } };
