"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type Feature = {
  id: string;
  name: string;
  type: string;
  pageUrl: string;
  description: string;
  navigatesTo?: string | null;
  interactions: { kind: string; label: string; inputType?: string; placeholder?: string }[];
};

type PageMap = {
  url: string;
  title: string;
  headings: string[];
  screenshotPath: string | null;
};

type Project = {
  id: string;
  name: string;
  baseUrl: string;
  discoveryStatus: "pending" | "discovering" | "ready" | "failed";
  discoveryProgress: number;
  discoveryTotal: number;
  discoveryError: string | null;
  discoveryPhase: string | null;
  username: string | null;
  loginUrl: string | null;
  hasCredentials: number;
  pageMap: string | null;
  featureInventory: string | null;
  createdAt: string;
};

type TestRow = {
  id: string;
  testId: string;
  name: string;
  description: string;
  baseUrl: string | null;
  createdAt: string;
  lastRun: {
    id: string;
    status: "pending" | "running" | "passed" | "failed";
    createdAt: string;
  } | null;
};

const STATUS_STYLES: Record<string, string> = {
  passed: "text-[color:var(--success)]",
  failed: "text-[color:var(--danger)]",
  running: "text-sky-400",
  pending: "text-[color:var(--muted-foreground)]",
};

const STATUS_LABEL: Record<string, string> = {
  passed: "Pass",
  failed: "Fail",
  running: "In Progress",
  pending: "Queued",
};

export default function ProjectPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const [project, setProject] = useState<Project | null>(null);
  const [tests, setTests] = useState<TestRow[]>([]);
  const [query, setQuery] = useState("");
  const [rediscovering, setRediscovering] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [pRes, tRes] = await Promise.all([
      fetch(`/api/projects/${id}`, { cache: "no-store" }),
      fetch(`/api/tests?projectId=${encodeURIComponent(id)}`, { cache: "no-store" }),
    ]);
    if (pRes.ok) {
      const data = await pRes.json();
      setProject(data.project);
    }
    if (tRes.ok) {
      const data = await tRes.json();
      setTests(data.tests ?? []);
    }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load]);

  const rediscover = async () => {
    setRediscovering(true);
    try {
      await fetch(`/api/projects/${id}/rediscover`, { method: "POST" });
    } finally {
      setRediscovering(false);
    }
  };

  const performDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`Delete failed (${res.status})`);
      router.push("/");
    } catch (err) {
      setDeleteError((err as Error).message);
      setDeleting(false);
    }
  };

  const filtered = tests.filter(
    (t) =>
      t.name.toLowerCase().includes(query.toLowerCase()) ||
      t.testId.toLowerCase().includes(query.toLowerCase()),
  );

  const discovering = project?.discoveryStatus === "discovering";

  return (
    <div className="flex min-h-screen flex-col bg-[color:var(--background)]">
      <header className="border-b border-[color:var(--border)] px-8 py-5">
        <Link
          href="/"
          className="text-xs text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
        >
          ← Projects
        </Link>
        <div className="mt-2 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              {project?.name ?? "Loading…"}
            </h1>
            {project && (
              <p className="mt-0.5 text-xs text-[color:var(--muted-foreground)]">
                {project.baseUrl}
                {project.hasCredentials ? (
                  <span className="ml-3 inline-flex items-center gap-1 text-[color:var(--accent)]">
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="11" width="18" height="11" rx="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    auth: {project.username}
                    {project.loginUrl ? ` · ${new URL(project.loginUrl).pathname}` : ""}
                  </span>
                ) : null}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              onClick={rediscover}
              disabled={discovering || rediscovering || deleting}
              className="rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-3 py-1.5 text-sm hover:border-[color:var(--accent)] disabled:opacity-50"
            >
              {discovering ? "Discovering…" : "Re-discover tests"}
            </button>
            <button
              onClick={() => setConfirmDelete(true)}
              disabled={deleting}
              className="rounded-md border border-[color:var(--danger)]/40 bg-[color:var(--danger)]/10 px-3 py-1.5 text-sm text-[color:var(--danger)] hover:bg-[color:var(--danger)]/20 disabled:opacity-50"
            >
              Delete project
            </button>
          </div>
        </div>

        {discovering && (
          <div className="mt-4">
            <div className="mb-1 flex items-center justify-between text-xs text-[color:var(--muted-foreground)]">
              <span>{phaseLabel(project)}</span>
              {project?.discoveryTotal ? (
                <span>
                  {project.discoveryProgress}/{project.discoveryTotal}
                </span>
              ) : null}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded bg-black/40">
              <div
                className="h-full rounded bg-[color:var(--accent)] transition-all duration-300"
                style={{
                  width:
                    project && project.discoveryTotal > 0
                      ? `${(project.discoveryProgress / project.discoveryTotal) * 100}%`
                      : "15%",
                }}
              />
            </div>
          </div>
        )}

        {project?.discoveryStatus === "failed" && project.discoveryError && (
          <div className="mt-4 rounded-md border border-[color:var(--danger)]/40 bg-[color:var(--danger)]/10 px-3 py-2 text-xs text-[color:var(--danger)]">
            {project.discoveryError}
          </div>
        )}
      </header>

      <FeatureInventorySection project={project} />

      <section className="flex-1 px-8 py-6">
        <div className="mb-4 flex items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-9 py-2 text-sm placeholder:text-[color:var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-[color:var(--accent)]"
            />
            <svg
              className="absolute left-3 top-2.5 h-4 w-4 text-[color:var(--muted-foreground)]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </div>
          <div className="text-xs text-[color:var(--muted-foreground)]">
            {tests.length} test{tests.length === 1 ? "" : "s"}
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-[color:var(--border)]">
          <table className="w-full text-sm">
            <thead className="bg-[color:var(--muted)] text-[color:var(--muted-foreground)]">
              <tr>
                <th className="w-32 px-6 py-3 text-left font-medium">Test ID</th>
                <th className="px-6 py-3 text-left font-medium">Name</th>
                <th className="w-48 px-6 py-3 text-left font-medium">Last Execution</th>
              </tr>
            </thead>
            <tbody>
              {!project && (
                <tr>
                  <td colSpan={3} className="px-6 py-10 text-center text-[color:var(--muted-foreground)]">
                    Loading…
                  </td>
                </tr>
              )}
              {project && filtered.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-6 py-10 text-center text-[color:var(--muted-foreground)]">
                    {discovering
                      ? "Tests will appear here as Codex proposes them…"
                      : "No tests yet. Try re-running discovery."}
                  </td>
                </tr>
              )}
              {filtered.map((t) => {
                const status = t.lastRun?.status ?? "pending";
                return (
                  <tr
                    key={t.id}
                    className="border-t border-[color:var(--border)] hover:bg-[color:var(--muted)]/40"
                  >
                    <td className="px-6 py-4 text-[color:var(--muted-foreground)]">
                      {t.testId}
                    </td>
                    <td className="px-6 py-4">
                      <Link href={`/tests/${t.id}`} className="hover:text-[color:var(--accent)]">
                        {t.testId} - {t.name}
                      </Link>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-2 ${STATUS_STYLES[status]}`}>
                        <span
                          className={`inline-block h-2 w-2 rounded-full ${
                            status === "running"
                              ? "animate-pulse bg-sky-400"
                              : status === "passed"
                                ? "bg-[color:var(--success)]"
                                : status === "failed"
                                  ? "bg-[color:var(--danger)]"
                                  : "bg-[color:var(--muted-foreground)]"
                          }`}
                        />
                        {t.lastRun ? STATUS_LABEL[status] : "Not run"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {confirmDelete && project && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !deleting && setConfirmDelete(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-[color:var(--border)] bg-[color:var(--background)] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="mb-2 text-lg font-semibold text-[color:var(--danger)]">
              Delete project?
            </h2>
            <p className="mb-4 text-sm text-[color:var(--muted-foreground)]">
              This will permanently delete <strong className="text-[color:var(--foreground)]">{project.name}</strong>, its {tests.length} test{tests.length === 1 ? "" : "s"}, all runs, screenshots, and videos.
              {project.hasCredentials ? " Stored credentials will also be cleared from the agent-browser vault." : ""}
            </p>
            {deleteError && (
              <div className="mb-3 rounded-md border border-[color:var(--danger)]/40 bg-[color:var(--danger)]/10 px-3 py-2 text-xs text-[color:var(--danger)]">
                {deleteError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                className="rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-3 py-1.5 text-sm disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={performDelete}
                disabled={deleting}
                className="rounded-md bg-[color:var(--danger)] px-3 py-1.5 text-sm font-medium text-black hover:bg-red-400 disabled:opacity-50"
              >
                {deleting ? "Deleting…" : "Delete project"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function phaseLabel(project: Project | null): string {
  if (!project) return "Starting…";
  switch (project.discoveryPhase) {
    case "authenticating":
      return "Logging in…";
    case "mapping":
      return project.discoveryTotal
        ? `Mapping pages: ${project.discoveryProgress}/${project.discoveryTotal}`
        : "Mapping pages…";
    case "extracting_features":
      return "Extracting feature inventory…";
    case "generating_tests":
      return project.discoveryTotal
        ? `Generating tests: ${project.discoveryProgress}/${project.discoveryTotal}`
        : "Generating tests…";
    default:
      return "Preparing discovery…";
  }
}

const FEATURE_TYPE_BADGE: Record<string, string> = {
  auth_form: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  crud_form: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  navigation: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  primary_action: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  display: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30",
  filter: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  search: "bg-pink-500/15 text-pink-300 border-pink-500/30",
  setting: "bg-orange-500/15 text-orange-300 border-orange-500/30",
};

function FeatureInventorySection({ project }: { project: Project | null }) {
  const [expanded, setExpanded] = useState(false);
  if (!project) return null;
  const features = safeParseFeatures(project.featureInventory);
  const pages = safeParsePages(project.pageMap);
  if (features.length === 0 && pages.length === 0) return null;

  return (
    <section className="border-b border-[color:var(--border)] px-8 py-4">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between text-left"
      >
        <div className="flex items-center gap-4 text-sm">
          <span className="font-semibold">Discovered inventory</span>
          <span className="text-[color:var(--muted-foreground)]">
            {pages.length} page{pages.length === 1 ? "" : "s"} · {features.length} feature{features.length === 1 ? "" : "s"}
          </span>
        </div>
        <svg
          className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {expanded && (
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {features.map((f) => (
            <div
              key={f.id}
              className="rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]/40 p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{f.name}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${
                        FEATURE_TYPE_BADGE[f.type] ??
                        "border-[color:var(--border)] text-[color:var(--muted-foreground)]"
                      }`}
                    >
                      {f.type.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[color:var(--muted-foreground)] truncate">
                    <code className="rounded bg-black/30 px-1">{f.id}</code> · {f.pageUrl}
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs text-[color:var(--foreground)]/80">{f.description}</p>
              {f.interactions.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-[11px] font-mono text-[color:var(--muted-foreground)]">
                  {f.interactions.slice(0, 6).map((i, idx) => (
                    <li key={idx}>
                      <span className="text-[color:var(--accent)]">{i.kind}</span> &quot;{i.label}&quot;
                      {i.inputType ? <span> [{i.inputType}]</span> : null}
                    </li>
                  ))}
                  {f.interactions.length > 6 && (
                    <li className="italic">+ {f.interactions.length - 6} more</li>
                  )}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function safeParseFeatures(s: string | null): Feature[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function safeParsePages(s: string | null): PageMap[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
