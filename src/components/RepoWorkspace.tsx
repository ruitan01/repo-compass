"use client";

import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ImportAnalysisResponse } from "@/lib/analysis/types";
import { ancestors, filterEntries, isFilterActive, NO_FILTER, pruneTree, type FileFilter } from "@/lib/file-filter";
import { buildFileTree, type FileNode } from "@/lib/file-tree";
import type { RepoTree } from "@/lib/github/types";
import { DependencyGraph } from "./DependencyGraph";
import { FilePreviewDialog } from "./FilePreviewDialog";
import { FileTree } from "./FileTree";
import { ImportPanel, type AnalysisState } from "./ImportPanel";
import { BranchIcon, FolderIcon, StarIcon } from "./icons";

/**
 * The result view for one repository at one commit: header, file tree,
 * dependency graph and import side panel, all sharing one selection. Mount it with a key of repo@commit so state resets
 * (including the file search and filters) when a different repository is loaded.
 */
export function RepoWorkspace({ data }: { data: RepoTree }) {
  const { root, stats } = useMemo(() => buildFileTree(data.entries), [data.entries]);
  const { repo } = data;
  const analysis = useImportAnalysis(repo.fullName, data.commit);
  const filePaths = useMemo(() => data.entries.filter((e) => e.type === "file").map((e) => e.path), [data.entries]);

  const [selected, setSelected] = useState<string | null>(null);
  // The file shown in the preview dialog (fetched only while it's open).
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const blobBase = `${repo.htmlUrl}/blob/${data.commit}`;
  const githubUrl = (path: string) => `${blobBase}/${path.split("/").map(encodeURIComponent).join("/")}`;
  const [history, setHistory] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  // File search and filters only change what the tree shows; the analysis,
  // graph and panel always use the full repository.
  const [filter, setFilter] = useState<FileFilter>(NO_FILTER);
  const shownFilter = useDeferredValue(filter);
  const filterResult = useMemo(
    () => (isFilterActive(shownFilter) ? filterEntries(data.entries, shownFilter) : null),
    [data.entries, shownFilter],
  );
  const shownRoot = useMemo(() => (filterResult ? pruneTree(root, filterResult.paths) : root), [filterResult, root]);

  // While a text search opens folders automatically, open/closed state is
  // kept separately, so clearing the search restores the user's own tree.
  const searchKey = filterResult && filterResult.expand.length > 0 ? JSON.stringify(shownFilter) : null;
  const [searchExpanded, setSearchExpanded] = useState<{ key: string; dirs: Set<string> } | null>(null);
  const shownExpanded = useMemo(() => {
    if (!searchKey || !filterResult) return expanded;
    if (searchExpanded?.key === searchKey) return searchExpanded.dirs;
    return new Set([...expanded, ...filterResult.expand]);
  }, [searchKey, searchExpanded, expanded, filterResult]);
  const updateShownExpanded = (fn: (prev: ReadonlySet<string>) => Set<string>) => {
    if (searchKey) setSearchExpanded({ key: searchKey, dirs: fn(shownExpanded) });
    else setExpanded((prev) => fn(prev));
  };

  const reveal = (path: string) => {
    const withAncestors = (prev: ReadonlySet<string>) => new Set([...prev, ...ancestors(path)]);
    setExpanded((prev) => (ancestors(path).every((d) => prev.has(d)) ? prev : withAncestors(prev)));
    if (searchKey) setSearchExpanded({ key: searchKey, dirs: withAncestors(shownExpanded) });
  };

  const navigate = (path: string) => {
    if (path === selected) return;
    if (selected) setHistory((h) => [...h, selected]);
    setSelected(path);
    reveal(path);
  };

  const back = () => {
    const prev = history.at(-1) ?? null;
    setHistory((h) => h.slice(0, -1));
    setSelected(prev);
    if (prev) reveal(prev);
  };

  const toggleDir = (path: string) =>
    updateShownExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/50">
      <header className="border-b border-slate-200 px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <a
              href={repo.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-lg font-semibold text-slate-900 hover:underline"
            >
              {repo.fullName}
            </a>
            {repo.description && <p className="mt-1 text-sm text-slate-600">{repo.description}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Pill>
              <BranchIcon width={13} height={13} /> {data.ref}
              {data.commit && <span className="font-mono text-slate-500">@{data.commit.slice(0, 7)}</span>}
            </Pill>
            <Pill>
              <StarIcon width={13} height={13} /> {repo.stars.toLocaleString()}
            </Pill>
            {data.entries.length > 0 && (
              <Pill>
                {data.truncated ? (
                  // GitHub cut the tree short: these are only the files it returned.
                  <span title="GitHub returned only part of this repository's file tree">
                    {stats.files.toLocaleString()}+ files · {stats.dirs.toLocaleString()}+ folders (partial)
                  </span>
                ) : (
                  <>
                    {stats.files.toLocaleString()} files · {stats.dirs.toLocaleString()} folders
                  </>
                )}
              </Pill>
            )}
          </div>
        </div>
      </header>

      {data.truncated && (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-sm text-amber-900">
          This repository is very large, so GitHub returned only part of its file tree. Some files are not shown.
        </div>
      )}

      {data.entries.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-14 text-center">
          <FolderIcon className="text-slate-300" width={36} height={36} />
          <p className="mt-3 font-medium text-slate-800">This repository is empty</p>
          <p className="mt-1 text-sm text-slate-500">
            There are no files on the <span className="font-mono">{data.ref}</span> branch yet.
          </p>
        </div>
      ) : (
        // Below xl the graph spans the full width above the tree and panel;
        // from xl up the three sit side by side.
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] xl:grid-cols-[17rem_minmax(0,1fr)_22rem]">
          <div className="order-first border-b border-slate-200 lg:col-span-2 xl:order-none xl:col-span-1 xl:col-start-2 xl:row-start-1 xl:border-b-0 xl:border-l">
            <DependencyGraph
              analysis={analysis.state}
              selectedPath={selected}
              filePaths={filePaths}
              onNavigate={navigate}
              onPreview={setPreviewPath}
            />
          </div>
          <FileTree
            nodes={shownRoot}
            expanded={shownExpanded}
            selectedPath={selected}
            filter={filter}
            onFilterChange={setFilter}
            result={filterResult}
            treeTruncated={data.truncated}
            onToggleDir={toggleDir}
            onSelectFile={navigate}
            onExpandAll={() => updateShownExpanded((prev) => new Set([...prev, ...collectDirPaths(shownRoot)]))}
            onCollapseAll={() => updateShownExpanded(() => new Set())}
          />
          <ImportPanel
            analysis={analysis.state}
            selectedPath={selected}
            blobBase={blobBase}
            onPreview={setPreviewPath}
            filePaths={filePaths}
            canGoBack={selected !== null}
            onBack={back}
            onNavigate={navigate}
            onRetry={analysis.retry}
          />
        </div>
      )}
      {data.commit && (
        <FilePreviewDialog
          repo={repo.fullName}
          commit={data.commit}
          path={previewPath}
          githubUrl={githubUrl}
          onClose={() => setPreviewPath(null)}
        />
      )}
    </div>
  );
}

/** Fetch the import analysis for a repository at a commit. */
function useImportAnalysis(fullName: string, commit: string) {
  const [state, setState] = useState<AnalysisState>(commit ? { status: "loading" } : { status: "none" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!commit) return;
    const controller = new AbortController();
    const url = `/api/repo/imports?repo=${encodeURIComponent(fullName)}&commit=${commit}`;
    fetch(url, { signal: controller.signal })
      .then((res) => res.json() as Promise<ImportAnalysisResponse>)
      .then((body) => {
        if (controller.signal.aborted) return;
        setState(body.ok ? { status: "ready", data: body.data } : { status: "error", ...body.error });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          code: "network_error",
          message: "Couldn't reach the Repo Compass server. Check your connection and try again.",
        });
      });
    return () => controller.abort();
  }, [fullName, commit, attempt]);

  const retry = () => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  };

  return { state, retry };
}

function collectDirPaths(nodes: FileNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.type === "dir") {
      out.push(n.path);
      if (n.children) collectDirPaths(n.children, out);
    }
  }
  return out;
}

function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">
      {children}
    </span>
  );
}
