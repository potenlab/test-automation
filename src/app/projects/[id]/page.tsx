"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type Project = {
  id: string;
  name: string;
  baseUrl: string;
  discoveryStatus: "pending" | "discovering" | "ready" | "failed";
  discoveryProgress: number;
  discoveryTotal: number;
  discoveryError: string | null;
  username: string | null;
  loginUrl: string | null;
  hasCredentials: number;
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
              <span>
                {project?.discoveryTotal && project.discoveryTotal > 0
                  ? `Generating tests: ${project.discoveryProgress} / ${project.discoveryTotal}`
                  : "Crawling pages and asking Codex for test proposals…"}
              </span>
              {project?.discoveryTotal ? (
                <span>
                  {Math.round((project.discoveryProgress / project.discoveryTotal) * 100)}%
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
