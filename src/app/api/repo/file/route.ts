import { GitHubError } from "@/lib/github";
import { getFilePreview } from "@/lib/preview/preview";
import type { FilePreviewResponse } from "@/lib/preview/types";
import { parsePreviewParams } from "@/lib/preview/validate";

/**
 * GET /api/repo/file?repo=<owner/name>&commit=<40-char sha>&path=<file path>
 * Read-only preview of one text file in a public repository, pinned to the
 * commit the workspace shows. The path must exist in that commit's tree.
 */
export async function GET(request: Request) {
  const parsed = parsePreviewParams(new URL(request.url).searchParams);
  if (!parsed.ok) return json({ ok: false, error: { code: "invalid_input", message: parsed.message } }, 400);

  try {
    const data = await getFilePreview(parsed.repo, parsed.commit, parsed.path);
    // Commit-addressed public content never changes; let the browser keep it
    // (but not shared caches, in case a repository later becomes private).
    return json({ ok: true, data }, 200, "private, max-age=3600, immutable");
  } catch (err) {
    if (err instanceof GitHubError) {
      return json({ ok: false, error: { code: err.code, message: err.message } }, err.status);
    }
    // Log only the error's name and message: never request headers or tokens.
    console.error("Unexpected error previewing a file:", err instanceof Error ? `${err.name}: ${err.message}` : "unknown error");
    return json({ ok: false, error: { code: "upstream_error", message: "Something went wrong while loading this file." } }, 500);
  }
}

function json(body: FilePreviewResponse, status: number, cacheControl = "no-store") {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": cacheControl,
      // The JSON must never be interpreted as HTML, even if opened directly.
      "X-Content-Type-Options": "nosniff",
    },
  });
}
