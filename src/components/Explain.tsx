"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { InfoIcon } from "./icons";

/**
 * Short, beginner-friendly explanations of the concepts Repo Compass shows.
 * Shared by the side panel and the graph legend so the wording is consistent.
 */
export const EXPLAIN = {
  imports: (
    <>
      Files from this repository that this file uses, found in its <code>import</code> and <code>export … from</code>{" "}
      statements. <b>alias</b> means the path goes through a tsconfig shortcut, <b>type</b> means only types are imported,
      and <b>re-export</b> means this file passes the import on to its own importers.
    </>
  ),
  importedBy: (
    <>
      Analyzed files that import this one. A file that many others import is often a shared building block, so a change
      to it can affect a lot of the codebase.
    </>
  ),
  cycle: (
    <>
      Two files that import each other. This is sometimes intentional, but cycles can make code harder to change and
      test, because neither file can be understood on its own.
    </>
  ),
  typeOnly: (
    <>
      The import only uses TypeScript types (<code>import type</code>). It helps the compiler check the code and is
      removed from the JavaScript that actually runs.
    </>
  ),
  alias: (
    <>
      A shortcut path such as <code>@/lib/utils</code>. It&apos;s defined by <code>paths</code> or <code>baseUrl</code> in{" "}
      <code>tsconfig.json</code>, and Repo Compass resolves it to the real file.
    </>
  ),
  packages: (
    <>
      Imports that don&apos;t point to a file in this repository, usually npm packages. Workspace packages in monorepos
      also appear here because they aren&apos;t resolved yet.
    </>
  ),
  unresolved: (
    <>
      Relative or alias imports that don&apos;t match any file in the repository. Often they point to generated files that
      only exist after a build.
    </>
  ),
  limits: (
    <>
      Repo Compass reads import statements without running the code (static analysis). It doesn&apos;t see dynamic{" "}
      <code>import()</code> or <code>require()</code> calls, JavaScript files, workspace packages, or files beyond the
      analysis limit. A missing connection means none was detected, not that none exists.
    </>
  ),
} satisfies Record<string, ReactNode>;

/**
 * A small "?" button that shows or hides an explanation. It works with
 * click, tap and keyboard (it's a native button; Escape closes), never on
 * hover alone. Render the explanation with `ExplainText` using the same `id`.
 */
export function useExplain() {
  const [open, setOpen] = useState(false);
  const id = useId();
  return { open, setOpen, id };
}

export function ExplainButton({
  label,
  open,
  setOpen,
  id,
  className = "",
}: {
  /** Accessible name, e.g. "What does Imported by mean?" */
  label: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  id: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={id}
      onClick={() => setOpen(!open)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 aria-expanded:bg-indigo-50 aria-expanded:text-indigo-700 ${className}`}
    >
      <InfoIcon width={13} height={13} />
    </button>
  );
}

/** The explanation shown inline under a heading (no popover, so nothing gets clipped). */
export function ExplainText({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  if (!open) return null;
  return (
    <div
      id={id}
      className="motion-safe:animate-fade-in mb-2 rounded-md border border-indigo-100 bg-indigo-50/60 px-2.5 py-2 text-xs font-normal normal-case leading-relaxed tracking-normal text-slate-700 [&_code]:font-mono [&_code]:text-[11px]"
    >
      {children}
    </div>
  );
}

/**
 * A popover (for the graph legend) that closes on Escape or a click or tap
 * outside it. `data-no-pan` keeps the graph from panning when interacting
 * with it.
 */
export function ExplainPopover({
  id,
  open,
  setOpen,
  className = "",
  children,
}: {
  id: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const el = ref.current;
      const target = e.target as Element | null;
      // Clicks on the toggle button are handled by the button itself.
      if (el && target && !el.contains(target) && !target.closest?.(`[aria-controls="${id}"]`)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen, id]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      id={id}
      role="region"
      aria-label="How to read the graph"
      data-no-pan
      className={`motion-safe:animate-fade-in pointer-events-auto cursor-auto select-text rounded-lg border border-slate-200 bg-white px-3.5 py-3 text-left text-xs leading-relaxed text-slate-700 shadow-lg [&_code]:font-mono [&_code]:text-[11px] ${className}`}
    >
      {children}
    </div>
  );
}
