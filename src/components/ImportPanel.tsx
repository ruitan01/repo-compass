"use client";

import { useMemo, type ReactNode } from "react";
import { describeFile, recommendStartingPoints, suggestNextFiles, type FileGuidance, type StartingPoint } from "@/lib/analysis/file-guidance";
import { isBinaryPath } from "@/lib/preview/validate";
import type { AliasConfigSummary, ImportAnalysis, ImportRef } from "@/lib/analysis/types";
import type { GitHubErrorCode } from "@/lib/github/types";
import { EXPLAIN, ExplainButton, ExplainText, useExplain } from "./Explain";
import { formatBytes } from "./FileTree";
import { AlertIcon, ArrowLeftIcon, ExternalIcon, FileIcon, SpinnerIcon } from "./icons";

export type AnalysisState =
  | { status: "loading" }
  | { status: "ready"; data: ImportAnalysis }
  | { status: "error"; code: GitHubErrorCode; message: string }
  /** Empty repository: nothing to analyze. */
  | { status: "none" };

interface ImportPanelProps {
  analysis: AnalysisState;
  selectedPath: string | null;
  /** Base URL for linking to files, e.g. https://github.com/o/r/blob/<sha> */
  blobBase: string;
  /** Every file path in the repository tree (for suggestions). */
  filePaths: readonly string[];
  canGoBack: boolean;
  onBack: () => void;
  /** Open the read-only file preview. */
  onPreview: (path: string) => void;
  onNavigate: (path: string) => void;
  onRetry: () => void;
}

export function ImportPanel(props: ImportPanelProps) {
  const { analysis, selectedPath } = props;

  return (
    <aside aria-label="Imports" className="flex min-h-0 flex-col border-t border-slate-200 bg-slate-50/60 lg:border-l lg:border-t-0">
      <div className="max-h-[calc(var(--graph-h)+2.5rem)] min-h-[16rem] overflow-auto">
        {analysis.status === "error" ? (
          <PanelMessage tone="error" title="Import analysis failed" onRetry={props.onRetry}>
            {analysis.message}
          </PanelMessage>
        ) : selectedPath ? (
          <FileDetails {...props} path={selectedPath} />
        ) : (
          <Overview analysis={analysis} filePaths={props.filePaths} onNavigate={props.onNavigate} />
        )}
      </div>
    </aside>
  );
}

function Overview({
  analysis,
  filePaths,
  onNavigate,
}: {
  analysis: AnalysisState;
  filePaths: readonly string[];
  onNavigate: (path: string) => void;
}) {
  const start = useMemo(
    () => (analysis.status === "ready" ? recommendStartingPoints(analysis.data, filePaths) : []),
    [analysis, filePaths],
  );

  if (analysis.status === "loading") {
    return (
      <div className="flex items-center gap-2.5 px-5 py-5 text-sm text-slate-600">
        <SpinnerIcon className="text-slate-500" /> Analyzing TypeScript imports…
      </div>
    );
  }
  if (analysis.status === "none") {
    return <PanelMessage title="Nothing to analyze">This repository has no files yet.</PanelMessage>;
  }
  if (analysis.status !== "ready") return null;

  const { data } = analysis;
  if (data.status === "unsupported") {
    return (
      <>
        <PanelMessage title="Import analysis unavailable">{data.message}</PanelMessage>
        <div className="px-5 pb-5">
          <WhereToStart items={start} onNavigate={onNavigate} />
        </div>
      </>
    );
  }

  return <AnalysisOverview data={data} start={start} onNavigate={onNavigate} />;
}

function AnalysisOverview({
  data,
  start,
  onNavigate,
}: {
  data: ImportAnalysis;
  start: StartingPoint[];
  onNavigate: (path: string) => void;
}) {
  const s = data.stats;
  const help = useExplain();
  return (
    <div className="space-y-5 px-5 py-5">
      <div>
        <div className="flex items-center gap-1.5">
          <h2 className="text-sm font-semibold text-slate-900">Import analysis</h2>
          <ExplainButton label="What can import analysis detect?" {...help} />
        </div>
        <ExplainText id={help.id} open={help.open}>
          {EXPLAIN.limits}
        </ExplainText>
        <p className="mt-1 text-sm text-slate-600">Select a file in the tree to see what it imports and what imports it.</p>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        <Stat label="Files analyzed" value={`${s.analyzedFiles.toLocaleString()} / ${s.sourceFiles.toLocaleString()}`} />
        <Stat label="Internal imports" value={s.internalEdges.toLocaleString()} />
      </dl>
      <Notes data={data} />
      <WhereToStart items={start} onNavigate={onNavigate} />
      <AliasConfigs configs={data.aliasConfigs} resolved={s.aliasResolved} onNavigate={onNavigate} />
    </div>
  );
}

/** A short reading list: README, package.json entry points, most-imported sources. */
function WhereToStart({ items, onNavigate }: { items: StartingPoint[]; onNavigate: (path: string) => void }) {
  if (items.length === 0) return null;
  return (
    <Section title="Where to start">
      <p className="px-2 pb-1 text-xs text-slate-500">
        A suggested reading order, based on the README, package.json and how often files are imported.
      </p>
      <ol>
        {items.map((s) => (
          <li key={s.path}>
            <FileLink path={s.path} note={s.reason} onNavigate={onNavigate} />
          </li>
        ))}
      </ol>
    </Section>
  );
}

const MAX_PATTERNS_SHOWN = 6;

function AliasConfigs({
  configs,
  resolved,
  onNavigate,
}: {
  configs: AliasConfigSummary[];
  resolved: number;
  onNavigate: (path: string) => void;
}) {
  if (configs.length === 0) return null;
  return (
    <Section title="Path aliases" explain={EXPLAIN.alias}>
      <p className="px-2 pb-1 text-xs text-slate-500">
        {resolved.toLocaleString()} imports resolved through tsconfig <span className="font-mono">paths</span> /{" "}
        <span className="font-mono">baseUrl</span>.
      </p>
      {configs.map((c) => (
        <div key={c.path} className="pb-1.5">
          <FileLink path={c.path} onNavigate={onNavigate} />
          <ul className="space-y-0.5 pl-8 pr-2 font-mono text-[11px] text-slate-600">
            {c.baseUrl !== null && (
              <li className="truncate" title={`baseUrl → ${c.baseUrl || "."}`}>
                <span className="text-slate-500">baseUrl</span> → {c.baseUrl || "."}
              </li>
            )}
            {c.paths.slice(0, MAX_PATTERNS_SHOWN).map((p) => (
              <li key={p.pattern} className="truncate" title={`${p.pattern} → ${p.targets.join(", ")}`}>
                <span className="text-indigo-700">{p.pattern}</span> → {p.targets.join(", ") || "."}
              </li>
            ))}
            {c.paths.length > MAX_PATTERNS_SHOWN && (
              <li className="text-slate-500">+{c.paths.length - MAX_PATTERNS_SHOWN} more</li>
            )}
          </ul>
        </div>
      ))}
    </Section>
  );
}

function Notes({ data }: { data: ImportAnalysis }) {
  const s = data.stats;
  const notes: string[] = [];
  if (s.overLimit > 0) {
    notes.push(
      `${s.overLimit.toLocaleString()} files weren't analyzed because of the ${data.limits.maxFiles.toLocaleString()}-file limit. Root src/ and lib/ folders are analyzed first, tests and examples last.`,
    );
  }
  const tooLarge = Object.values(data.skipped).filter((r) => r === "too_large").length;
  if (tooLarge > 0) notes.push(`${tooLarge} files larger than ${formatBytes(data.limits.maxFileBytes)} were skipped.`);
  const failed = Object.values(data.skipped).filter((r) => r === "fetch_failed").length;
  if (failed > 0) notes.push(`${failed} files couldn't be downloaded from GitHub.`);
  if (data.treeTruncated) notes.push("GitHub truncated this repository's file tree, so some imports may not resolve.");
  if (notes.length === 0) return null;
  return (
    <ul className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}

function FileDetails({
  analysis,
  path,
  blobBase,
  filePaths,
  canGoBack,
  onBack,
  onNavigate,
  onPreview,
}: ImportPanelProps & { path: string }) {
  const slash = path.lastIndexOf("/");
  const name = path.slice(slash + 1);
  const dir = slash === -1 ? "" : path.slice(0, slash);

  return (
    <div>
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50/95 px-5 py-3.5 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            disabled={!canGoBack}
            className="-ml-1.5 inline-flex min-h-6 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-200/60 disabled:invisible"
          >
            <ArrowLeftIcon width={13} height={13} /> Back
          </button>
          <div className="flex items-center gap-2.5">
            {!isBinaryPath(path) && (
              <button
                type="button"
                onClick={() => onPreview(path)}
                className="inline-flex min-h-6 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50"
              >
                Preview file
              </button>
            )}
            <a
              href={`${blobBase}/${encodePath(path)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-6 items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline"
            >
              GitHub <ExternalIcon width={12} height={12} />
            </a>
          </div>
        </div>
        <h2 className="mt-1.5 break-all font-mono text-sm font-semibold text-slate-900">{name}</h2>
        {dir && <p className="break-all font-mono text-xs text-slate-500">{dir}/</p>}
      </header>

      <div className="space-y-5 px-5 py-4">
        {analysis.status === "loading" && (
          <div className="flex items-center gap-2.5 text-sm text-slate-600">
            <SpinnerIcon className="text-slate-500" /> Analyzing TypeScript imports…
          </div>
        )}
        {analysis.status === "ready" && (
          <AnalyzedFile
            data={analysis.data}
            path={path}
            blobBase={blobBase}
            filePaths={filePaths}
            onNavigate={onNavigate}
            onPreview={onPreview}
          />
        )}
      </div>
    </div>
  );
}

function AnalyzedFile({
  data,
  path,
  blobBase,
  filePaths,
  onNavigate,
  onPreview,
}: {
  data: ImportAnalysis;
  path: string;
  blobBase: string;
  filePaths: readonly string[];
  onNavigate: (path: string) => void;
  onPreview: (path: string) => void;
}) {
  const guidance = useMemo(() => describeFile(path, data), [path, data]);
  const refs = data.imports[path];
  const importers = data.importedBy[path] ?? [];
  const fileUrl = `${blobBase}/${encodePath(path)}`;
  const lineUrl = (line: number) => `${fileUrl}#L${line}`;

  if (guidance.kind === "dependencies") {
    return (
      <>
        <ImportsList refs={refs ?? []} lineUrl={lineUrl} onNavigate={onNavigate} />
        <Section title="Imported by" count={importers.length} explain={EXPLAIN.importedBy}>
          {importers.length === 0 ? (
            <Empty>
              {data.stats.overLimit > 0 || data.treeTruncated
                ? "No incoming imports were detected in the analyzed files. Some files weren't analyzed, so importers may be missing."
                : "No incoming imports were detected in the analyzed files. Entry points such as pages, scripts and tests often aren't imported by anything."}
            </Empty>
          ) : (
            importers.map((p) => <FileLink key={p} path={p} onNavigate={onNavigate} />)
          )}
        </Section>
      </>
    );
  }

  return (
    <>
      <StatusCard guidance={guidance} fileUrl={fileUrl} onPreview={isBinaryPath(path) ? undefined : () => onPreview(path)} />
      {/* Packages and unresolved imports are still useful for an isolated file. */}
      {guidance.kind === "isolated" && refs && <ImportsList refs={refs} lineUrl={lineUrl} onNavigate={onNavigate} hideInternal />}
      {importers.length > 0 && (
        <Section title="Imported by" count={importers.length} explain={EXPLAIN.importedBy}>
          {importers.map((p) => (
            <FileLink key={p} path={p} onNavigate={onNavigate} />
          ))}
        </Section>
      )}
      <NextSteps path={path} data={data} filePaths={filePaths} onNavigate={onNavigate} />
    </>
  );
}

/** Explains why a file has no (or only partial) dependency data. */
function StatusCard({ guidance, fileUrl, onPreview }: { guidance: FileGuidance; fileUrl: string; onPreview?: () => void }) {
  return (
    <div role="status" className="rounded-lg border border-slate-200 bg-white px-3.5 py-3">
      {guidance.title !== guidance.label && (
        <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">{guidance.label}</p>
      )}
      <p className="text-sm font-semibold text-slate-900">{guidance.title}</p>
      <p className="mt-1 text-sm text-slate-600">{guidance.message}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {onPreview && (
          <button type="button" onClick={onPreview} className="text-sm font-medium text-indigo-700 hover:underline">
            Preview file
          </button>
        )}
        {guidance.kind === "not_analyzed" && (
          <a
            href={fileUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sm font-medium text-indigo-700 hover:underline"
          >
            Read it on GitHub <ExternalIcon width={12} height={12} />
          </a>
        )}
      </div>
    </div>
  );
}

/** Clickable suggestions so a file without dependencies is never a dead end. */
function NextSteps({
  path,
  data,
  filePaths,
  onNavigate,
}: {
  path: string;
  data: ImportAnalysis;
  filePaths: readonly string[];
  onNavigate: (path: string) => void;
}) {
  const { nearby, start } = useMemo(() => suggestNextFiles(path, data, filePaths), [path, data, filePaths]);
  if (nearby.length === 0 && start.length === 0) return null;
  return (
    <>
      {nearby.length > 0 && (
        <Section title="Nearby TypeScript files">
          {nearby.map((s) => (
            <FileLink key={s.path} path={s.path} note={s.reason} onNavigate={onNavigate} />
          ))}
        </Section>
      )}
      {start.length > 0 && (
        <Section title="Good places to start">
          {start.map((s) => (
            <FileLink key={s.path} path={s.path} note={s.reason} onNavigate={onNavigate} />
          ))}
        </Section>
      )}
    </>
  );
}

function ImportsList({
  refs,
  lineUrl,
  onNavigate,
  hideInternal = false,
}: {
  refs: ImportRef[];
  lineUrl: (line: number) => string;
  onNavigate: (path: string) => void;
  /** Leave out the (empty) "Imports" section when a status card already says so. */
  hideInternal?: boolean;
}) {
  const internal = refs.filter((r) => r.resolved);
  const unresolved = refs.filter((r) => r.kind !== "package" && !r.resolved);
  const external = refs.filter((r) => r.kind === "package");

  return (
    <>
      {!hideInternal && <Section title="Imports" count={internal.length} explain={EXPLAIN.imports}>
        {internal.length === 0 ? (
          <Empty>No imports of other repository files were detected in this file.</Empty>
        ) : (
          internal.map((r) => (
            <FileLink
              key={r.specifier}
              path={r.resolved!}
              title={r.specifier}
              onNavigate={onNavigate}
              badges={<Badges r={r} />}
              line={{ n: r.line, href: lineUrl(r.line) }}
            />
          ))
        )}
      </Section>}

      {unresolved.length > 0 && (
        <Section title="Unresolved" count={unresolved.length} explain={EXPLAIN.unresolved}>
          {unresolved.map((r) => (
            <div key={r.specifier} className="flex items-center gap-2 px-2 py-1 font-mono text-xs text-slate-700">
              <span className="truncate">{r.specifier}</span>
              {r.kind === "alias" && <Badge>alias</Badge>}
              <LineLink n={r.line} href={lineUrl(r.line)} />
            </div>
          ))}
        </Section>
      )}

      {external.length > 0 && (
        <Section title="Packages" count={external.length} explain={EXPLAIN.packages}>
          <div className="flex flex-wrap gap-1.5 px-2 pt-0.5">
            {external.map((r) => (
              <a
                key={r.specifier}
                href={lineUrl(r.line)}
                target="_blank"
                rel="noreferrer"
                title={`Line ${r.line}`}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:border-slate-300"
              >
                {r.specifier}
                {r.typeOnly && <span className="ml-1 text-slate-500">type</span>}
              </a>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

function Badges({ r }: { r: ImportRef }) {
  return (
    <>
      {r.kind === "alias" && <Badge title={r.specifier}>alias</Badge>}
      {r.typeOnly && <Badge>type</Badge>}
      {r.reexport && <Badge>re-export</Badge>}
    </>
  );
}

function FileLink({
  path,
  title,
  meta,
  note,
  badges,
  line,
  onNavigate,
}: {
  path: string;
  title?: string;
  meta?: string;
  /** A short explanation under the path, e.g. why the file is suggested. */
  note?: string;
  badges?: ReactNode;
  line?: { n: number; href: string };
  onNavigate: (path: string) => void;
}) {
  const slash = path.lastIndexOf("/");
  const name = path.slice(slash + 1);
  const dir = slash === -1 ? "" : path.slice(0, slash);
  return (
    <div className="group flex items-center gap-1 rounded-md hover:bg-white hover:shadow-sm hover:ring-1 hover:ring-slate-200">
      <button
        type="button"
        onClick={() => onNavigate(path)}
        title={title ? `${title} → ${path}` : path}
        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 rounded-md"
      >
        <FileIcon className="shrink-0 text-slate-400 group-hover:text-indigo-500" width={14} height={14} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-mono text-[13px] text-slate-800 group-hover:text-indigo-700">{name}</span>
          {dir && <span className="block truncate font-mono text-[11px] text-slate-500">{dir}</span>}
          {note && <span className="block truncate text-[11px] text-slate-500">{note}</span>}
        </span>
        {badges}
        {meta && <span className="shrink-0 text-xs tabular-nums text-slate-500">{meta}</span>}
      </button>
      {line && <LineLink n={line.n} href={line.href} />}
    </div>
  );
}

function LineLink({ n, href }: { n: number; href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      title={`Open line ${n} on GitHub`}
      className="mr-1 inline-flex min-h-6 shrink-0 items-center rounded px-1 font-mono text-[11px] tabular-nums text-slate-500 hover:bg-slate-100 hover:text-slate-700"
    >
      L{n}
    </a>
  );
}

function Section({
  title,
  count,
  explain,
  children,
}: {
  title: string;
  count?: number;
  /** Optional "What does this mean?" text, shown with a ? button next to the heading. */
  explain?: ReactNode;
  children: ReactNode;
}) {
  const help = useExplain();
  return (
    <section>
      <div className="mb-1.5 flex items-center gap-1.5">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          {title}
          {count !== undefined && (
            <span className="rounded-full bg-slate-200/80 px-1.5 py-px text-[11px] font-medium normal-case tracking-normal text-slate-600">
              {count}
            </span>
          )}
        </h3>
        {explain && <ExplainButton label={`What does \u201c${title}\u201d mean?`} {...help} />}
      </div>
      {explain && (
        <ExplainText id={help.id} open={help.open}>
          {explain}
        </ExplainText>
      )}
      <div className="-mx-2 space-y-0.5">{children}</div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-base font-semibold tabular-nums text-slate-900">{value}</dd>
    </div>
  );
}

function Badge({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span title={title} className="shrink-0 rounded border border-slate-200 bg-slate-100 px-1 text-[10px] font-medium text-slate-600">{children}</span>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-2 py-1 text-sm text-slate-500">{children}</p>;
}

function PanelMessage({
  title,
  children,
  tone = "neutral",
  onRetry,
}: {
  title: string;
  children: ReactNode;
  tone?: "neutral" | "error";
  onRetry?: () => void;
}) {
  return (
    <div className="px-5 py-6">
      <div className="flex gap-2.5">
        <AlertIcon className={`mt-0.5 shrink-0 ${tone === "error" ? "text-red-600" : "text-slate-400"}`} width={16} height={16} />
        <div>
          <p className={`text-sm font-semibold ${tone === "error" ? "text-red-900" : "text-slate-900"}`}>{title}</p>
          <p className={`mt-1 text-sm ${tone === "error" ? "text-red-800" : "text-slate-600"}`}>{children}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Try again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}
