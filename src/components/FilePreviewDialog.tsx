"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FilePreview, FilePreviewResponse } from "@/lib/preview/types";
import { latestRequest, splitLines } from "@/lib/preview/validate";
import { formatBytes } from "./FileTree";
import { AlertIcon, ExternalIcon, FileIcon, SpinnerIcon, XIcon } from "./icons";

type PreviewState =
  | { status: "loading" }
  | { status: "ready"; data: FilePreview }
  | { status: "error"; message: string };

/**
 * Read-only preview of one file, in a modal dialog over the workspace. The
 * file is fetched only while the dialog is open, from the same commit as the
 * workspace. Content is always rendered as escaped plain text.
 *
 * Uses the native <dialog> element: it keeps keyboard focus inside, closes on
 * Escape and returns focus to the button that opened it.
 */
export function FilePreviewDialog({
  repo,
  commit,
  path,
  githubUrl,
  onClose,
}: {
  repo: string;
  commit: string;
  /** The file to show; null when the dialog is closed. */
  path: string | null;
  githubUrl: (path: string) => string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Bumped on every close and retry, so each opening starts a fresh request.
  const [attempt, setAttempt] = useState(0);
  const state = usePreview(repo, commit, path, attempt);
  const close = () => {
    setAttempt((n) => n + 1);
    onClose();
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (path && !dialog.open) {
      dialog.showModal();
      closeRef.current?.focus();
    } else if (!path && dialog.open) {
      dialog.close();
    }
  }, [path]);

  const name = path ? path.slice(path.lastIndexOf("/") + 1) : "";
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="file-preview-title"
      onClose={() => path && close()}
      onCancel={(e) => {
        // Escape: let React state drive closing so it stays in sync.
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        // A click on the backdrop (outside the panel) closes the dialog.
        if (e.target === e.currentTarget) close();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-slate-900/40 backdrop:backdrop-blur-[2px] sm:m-auto sm:h-[min(52rem,calc(100dvh-4rem))] sm:w-[min(72rem,calc(100vw-4rem))]"
    >
      {path && (
        <div className="flex h-full flex-col overflow-hidden bg-white shadow-2xl sm:rounded-2xl sm:border sm:border-slate-200">
          <header className="flex items-start gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
            <FileIcon className="mt-1 shrink-0 text-slate-400" width={16} height={16} />
            <div className="min-w-0 flex-1">
              <h2 id="file-preview-title" className="truncate font-mono text-sm font-semibold text-slate-900">
                {name}
              </h2>
              <p className="break-all font-mono text-xs text-slate-500">{path}</p>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={close}
              aria-label="Close preview"
              className="-mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
            >
              <XIcon width={16} height={16} />
            </button>
          </header>
          <Toolbar state={state} githubUrl={githubUrl(path)} />
          <div className="min-h-0 flex-1 overflow-auto overscroll-contain bg-slate-50/50">
            <Body state={state} githubUrl={githubUrl(path)} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        </div>
      )}
    </dialog>
  );
}

/** Fetch the preview while `path` is set. Stale responses are ignored. */
function usePreview(repo: string, commit: string, path: string | null, attempt: number): PreviewState {
  const [result, setResult] = useState<{ key: string; state: PreviewState } | null>(null);
  const guard = useMemo(() => latestRequest(), []);
  const key = path ? `${repo}@${commit}:${path}#${attempt}` : null;

  useEffect(() => {
    if (!path || !key) {
      guard.cancel();
      return;
    }
    const token = guard.begin();
    const controller = new AbortController();
    const url = `/api/repo/file?repo=${encodeURIComponent(repo)}&commit=${encodeURIComponent(commit)}&path=${encodeURIComponent(path)}`;
    const finish = (state: PreviewState) => {
      if (guard.isCurrent(token) && !controller.signal.aborted) setResult({ key, state });
    };
    fetch(url, { signal: controller.signal })
      .then((res) => res.json() as Promise<FilePreviewResponse>)
      .then((body) => finish(body.ok ? { status: "ready", data: body.data } : { status: "error", message: body.error.message }))
      .catch(() => finish({ status: "error", message: "Couldn't reach the Repo Compass server. Check your connection and try again." }));
    return () => controller.abort();
  }, [repo, commit, path, key, guard]);

  // A result for another file (or none yet) means this one is still loading.
  return result && result.key === key ? result.state : { status: "loading" };
}

function Toolbar({ state, githubUrl }: { state: PreviewState; githubUrl: string }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const text = state.status === "ready" && state.data.status === "ok" ? state.data.text : null;
  const lines = useMemo(() => (text === null ? 0 : splitLines(text).length), [text]);

  const copy = async () => {
    if (text === null) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied("idle"), 2000);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-200 px-4 py-2 text-xs text-slate-500 sm:px-5">
      {state.status === "ready" && (
        <span className="tabular-nums">
          {state.data.status === "ok" ? `${lines.toLocaleString()} lines · ` : ""}
          {formatBytes(state.data.size)}
        </span>
      )}
      <span>Read-only · shown as plain text</span>
      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={copy}
          disabled={text === null}
          className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-40"
        >
          <span aria-live="polite">{copied === "copied" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy"}</span>
        </button>
        <a
          href={githubUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          Open on GitHub <ExternalIcon width={12} height={12} />
        </a>
      </div>
    </div>
  );
}

function Body({ state, githubUrl, onRetry }: { state: PreviewState; githubUrl: string; onRetry: () => void }) {
  if (state.status === "loading") {
    return (
      <div role="status" className="flex items-center gap-2.5 px-5 py-6 text-sm text-slate-600">
        <SpinnerIcon className="text-slate-500" /> Loading file…
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <Message tone="error" title="Couldn't load this file" githubUrl={githubUrl} onRetry={onRetry}>
        {state.message}
      </Message>
    );
  }
  const { data } = state;
  if (data.status === "too_large") {
    return (
      <Message title="This file is too large to preview" githubUrl={githubUrl}>
        Previews are limited to {formatBytes(data.limit)}, and this file is {formatBytes(data.size)}.
      </Message>
    );
  }
  if (data.status === "binary") {
    return (
      <Message title="This file can't be shown as text" githubUrl={githubUrl}>
        It looks like an image, font, archive or other binary file. GitHub may be able to display it.
      </Message>
    );
  }
  return <CodeLines text={data.text} />;
}

/** Line-numbered plain text. React escapes every string, so content is never interpreted as HTML. */
function CodeLines({ text }: { text: string }) {
  const lines = useMemo(() => splitLines(text), [text]);
  if (text === "") return <p className="px-5 py-6 text-sm text-slate-500">This file is empty.</p>;
  return (
    <pre
      tabIndex={0}
      aria-label="File contents"
      className="min-w-max py-3 font-mono text-[12.5px] leading-5 text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-300"
    >
      {lines.map((line, i) => (
        <div key={i} className="flex hover:bg-slate-100/70">
          <span aria-hidden className="sticky left-0 w-14 shrink-0 select-none bg-slate-50 pr-4 text-right tabular-nums text-slate-500">
            {i + 1}
          </span>
          <code className="whitespace-pre pr-6">{line || " "}</code>
        </div>
      ))}
    </pre>
  );
}

function Message({
  title,
  tone = "neutral",
  githubUrl,
  onRetry,
  children,
}: {
  title: string;
  tone?: "neutral" | "error";
  githubUrl: string;
  onRetry?: () => void;
  children: ReactNode;
}) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className="flex gap-2.5 px-5 py-6">
      <AlertIcon className={`mt-0.5 shrink-0 ${tone === "error" ? "text-red-600" : "text-slate-400"}`} width={16} height={16} />
      <div className="text-sm">
        <p className={`font-semibold ${tone === "error" ? "text-red-900" : "text-slate-900"}`}>{title}</p>
        <p className={`mt-1 ${tone === "error" ? "text-red-800" : "text-slate-600"}`}>{children}</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
            >
              Try again
            </button>
          )}
          <a href={githubUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline">
            Open on GitHub <ExternalIcon width={12} height={12} />
          </a>
        </div>
      </div>
    </div>
  );
}
