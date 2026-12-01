"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { highlightParts, NO_FILTER, searchTerms, type FileFilter, type FilterResult } from "@/lib/file-filter";
import type { FileNode } from "@/lib/file-tree";
import { ChevronIcon, FileIcon, FolderIcon, SearchIcon, SubmoduleIcon, XIcon } from "./icons";

interface FileTreeProps {
  /** The tree to show: the whole repository, or only the matches when searching or filtering. */
  nodes: FileNode[];
  expanded: ReadonlySet<string>;
  selectedPath: string | null;
  filter: FileFilter;
  onFilterChange: (filter: FileFilter) => void;
  /** Null when no search or filter is active. */
  result: FilterResult | null;
  /** GitHub returned only part of the tree, so counts cover only the loaded files. */
  treeTruncated?: boolean;
  onToggleDir: (path: string) => void;
  onSelectFile: (path: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}

export function FileTree({
  nodes,
  expanded,
  selectedPath,
  filter,
  onFilterChange,
  result,
  treeTruncated = false,
  onToggleDir,
  onSelectFile,
  onExpandAll,
  onCollapseAll,
}: FileTreeProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const terms = searchTerms(filter.query);
  const active = result !== null;
  const selectedHidden = active && selectedPath !== null && !result.paths.has(selectedPath);

  // Keep the selected file visible, e.g. after navigating from the graph or
  // side panel. Only the list scrolls, never the page (scrollIntoView would
  // also scroll the window when the tree is off screen).
  useEffect(() => {
    const list = listRef.current;
    if (!selectedPath || !list) return;
    const el = list.querySelector(`[data-path="${CSS.escape(selectedPath)}"]`);
    if (!el) return;
    const box = list.getBoundingClientRect();
    const row = el.getBoundingClientRect();
    if (row.top < box.top) list.scrollTop -= box.top - row.top + 8;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom + 8;
  }, [selectedPath, expanded, nodes]);

  // "/" focuses the search box, unless the user is typing somewhere else.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const clear = () => onFilterChange(NO_FILTER);

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between gap-1 border-b border-slate-200 px-3 py-2 text-xs">
        {/* The hint only makes sense before a file is chosen; afterwards it's just the "Files" heading. */}
        <span className="pl-1 text-slate-500">
          {selectedPath === null && <span className="xl:hidden">Select a file to see its imports</span>}
          <span className={`font-medium text-slate-700 ${selectedPath === null ? "hidden xl:inline" : ""}`}>Files</span>
        </span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onExpandAll}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            Expand all
          </button>
          <button
            type="button"
            onClick={onCollapseAll}
            className="rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            Collapse all
          </button>
        </div>
      </div>

      <div className="space-y-2 border-b border-slate-200 px-3 py-2">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" width={14} height={14} />
          <input
            ref={inputRef}
            type="search"
            value={filter.query}
            onChange={(e) => onFilterChange({ ...filter, query: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (filter.query) onFilterChange({ ...filter, query: "" });
                else e.currentTarget.blur();
              } else if (e.key === "Enter") {
                const first = firstFile(nodes);
                if (first) onSelectFile(first);
              }
            }}
            placeholder="Search files by name or path"
            aria-label="Search files by name or path (press / to focus)"
            spellCheck={false}
            autoComplete="off"
            className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-8 text-[13px] text-slate-900 placeholder:text-slate-500 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200 [&::-webkit-search-cancel-button]:hidden"
          />
          {filter.query && (
            <button
              type="button"
              onClick={() => {
                onFilterChange({ ...filter, query: "" });
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
            >
              <XIcon width={13} height={13} />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <FilterChip pressed={filter.tsOnly} onClick={() => onFilterChange({ ...filter, tsOnly: !filter.tsOnly })}>
            TypeScript only
          </FilterChip>
          <FilterChip pressed={filter.hideTests} onClick={() => onFilterChange({ ...filter, hideTests: !filter.hideTests })}>
            Hide tests
          </FilterChip>
          <span aria-live="polite" className="ml-auto flex items-center gap-1.5 text-slate-500">
            {active && (
              <>
                <span className="tabular-nums">
                  {result.matched.toLocaleString()} of {result.total.toLocaleString()} {treeTruncated ? "loaded files" : "files"}
                </span>
                <button type="button" onClick={clear} className="font-medium text-indigo-700 hover:underline">
                  Clear
                </button>
              </>
            )}
          </span>
        </div>
        {active && result.tooManyToExpand && (
          <p className="text-[11px] text-slate-500">Many files match, so folders aren&apos;t opened automatically. Keep typing to narrow it down.</p>
        )}
      </div>

      {selectedHidden && (
        <div className="flex items-start justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>
            The selected file, <span className="font-mono">{baseName(selectedPath)}</span>, is hidden by the current search or
            filters.
          </span>
          <button type="button" onClick={clear} className="shrink-0 font-medium underline hover:no-underline">
            Show it
          </button>
        </div>
      )}

      {active && result.entries.length === 0 ? (
        <div className="flex min-h-[16rem] flex-col items-center justify-center px-6 py-8 text-center text-sm">
          <SearchIcon className="text-slate-300" width={28} height={28} />
          <p className="mt-3 font-medium text-slate-800">No files match</p>
          <p className="mt-1 text-slate-500">
            {terms.length > 0 ? (
              <>
                Nothing{filter.tsOnly || filter.hideTests ? " that passes the filters" : ""} has &ldquo;{filter.query.trim()}&rdquo; in its name or path.
              </>
            ) : (
              "No files pass the selected filters."
            )}
          </p>
          <button
            type="button"
            onClick={clear}
            className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Clear search and filters
          </button>
        </div>
      ) : (
        <ul
          ref={listRef}
          role="tree"
          aria-label={active ? "Repository files matching the search and filters" : "Repository files"}
          className="max-h-(--graph-h) min-h-[16rem] overflow-auto py-2 font-mono text-[13px] xl:max-h-[calc(var(--graph-h)-4.75rem)]"
        >
          {nodes.map((node) => (
            <TreeRow
              key={node.path}
              node={node}
              depth={0}
              expanded={expanded}
              selectedPath={selectedPath}
              terms={terms}
              onToggleDir={onToggleDir}
              onSelectFile={onSelectFile}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function FilterChip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`rounded-full border px-2.5 py-1 font-medium transition-colors ${
        pressed
          ? "border-indigo-300 bg-indigo-50 text-indigo-700"
          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
      }`}
    >
      {children}
    </button>
  );
}

/** The first file in tree order (folders first, like the tree shows them). */
function firstFile(nodes: FileNode[]): string | null {
  for (const n of nodes) {
    if (n.type === "dir") {
      const inner = n.children ? firstFile(n.children) : null;
      if (inner) return inner;
    } else if (n.type === "file") return n.path;
  }
  return null;
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

function Name({ name, terms }: { name: string; terms: readonly string[] }) {
  return (
    <span className="truncate">
      {highlightParts(name, terms).map((p, i) =>
        p.match ? (
          <mark key={i} className="rounded-sm bg-amber-100 text-inherit">
            {p.text}
          </mark>
        ) : (
          p.text
        ),
      )}
    </span>
  );
}

interface TreeRowProps {
  node: FileNode;
  depth: number;
  expanded: ReadonlySet<string>;
  selectedPath: string | null;
  terms: readonly string[];
  onToggleDir: (path: string) => void;
  onSelectFile: (path: string) => void;
}

function TreeRow({ node, depth, expanded, selectedPath, terms, onToggleDir, onSelectFile }: TreeRowProps) {
  const indent = { paddingLeft: `${depth * 1.125 + 0.75}rem` };

  if (node.type === "dir") {
    const isOpen = expanded.has(node.path);
    return (
      <li role="treeitem" aria-expanded={isOpen} aria-selected={false}>
        <button
          type="button"
          onClick={() => onToggleDir(node.path)}
          style={indent}
          className="flex w-full items-center gap-1.5 py-[3px] pr-3 text-left text-slate-800 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-300"
        >
          <ChevronIcon className={`shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-90" : ""}`} width={14} height={14} />
          <FolderIcon open={isOpen} className="shrink-0 text-sky-600" />
          <Name name={node.name} terms={terms} />
        </button>
        {isOpen && node.children && node.children.length > 0 && (
          <ul role="group">
            {node.children.map((child) => (
              <TreeRow
                key={child.path}
                node={child}
                depth={depth + 1}
                expanded={expanded}
                selectedPath={selectedPath}
                terms={terms}
                onToggleDir={onToggleDir}
                onSelectFile={onSelectFile}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  const selected = node.path === selectedPath;
  return (
    <li role="treeitem" aria-selected={selected}>
      <button
        type="button"
        data-path={node.path}
        onClick={() => onSelectFile(node.path)}
        style={indent}
        className={`flex w-full items-center gap-1.5 py-[3px] pr-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-300 ${
          selected
            ? "bg-indigo-50 text-indigo-900 shadow-[inset_2px_0_0] shadow-indigo-500"
            : "text-slate-700 hover:bg-slate-50 focus-visible:bg-slate-100"
        }`}
      >
        <span className="w-[14px] shrink-0" />
        {node.type === "submodule" ? (
          <SubmoduleIcon className="shrink-0 text-violet-500" />
        ) : (
          <FileIcon className={`shrink-0 ${selected ? "text-indigo-500" : "text-slate-400"}`} />
        )}
        <Name name={node.name} terms={terms} />
        {node.type === "submodule" && <span className="ml-1 text-[11px] text-slate-500">submodule</span>}
        {node.size !== undefined && (
          <span className={`ml-auto shrink-0 pl-4 text-[11px] tabular-nums ${selected ? "text-indigo-700" : "text-slate-500"}`}>{formatBytes(node.size)}</span>
        )}
      </button>
    </li>
  );
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
