"use client";

import Link from "next/link";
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
  testCount: number;
};

export default function Home() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/projects", { cache: "no-store" });
    const data = await res.json();
    setProjects(data.projects ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, [load]);

  return (
    <div className="flex min-h-screen flex-col bg-[color:var(--background)]">
      <header className="border-b border-[color:var(--border)] px-8 py-5 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Test Automation</h1>
          <p className="text-xs text-[color:var(--muted-foreground)]">
            Browser-agent + Codex · project discovery + test runs
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="rounded-md bg-[color:var(--accent)] px-3 py-1.5 text-sm font-medium text-black hover:bg-teal-300"
        >
          New project
        </button>
      </header>

      <section className="flex-1 px-8 py-6">
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Projects
        </h2>

        {loading && (
          <div className="text-sm text-[color:var(--muted-foreground)]">Loading…</div>
        )}

        {!loading && projects.length === 0 && (
          <div className="rounded-lg border border-dashed border-[color:var(--border)] px-10 py-16 text-center">
            <p className="text-lg font-medium">No projects yet</p>
            <p className="mt-2 text-sm text-[color:var(--muted-foreground)]">
              Create a project by entering a URL. The agent will explore it and
              propose test cases.
            </p>
            <button
              onClick={() => setShowCreate(true)}
              className="mt-5 rounded-md bg-[color:var(--accent)] px-4 py-2 text-sm font-medium text-black"
            >
              New project
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} onDeleted={load} />
          ))}
        </div>
      </section>

      {showCreate && (
        <CreateProjectModal
          onClose={() => setShowCreate(false)}
          onCreated={load}
        />
      )}
    </div>
  );
}

function ProjectCard({
  project,
  onDeleted,
}: {
  project: Project;
  onDeleted: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const performDelete = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDeleting(true);
    try {
      await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
      onDeleted();
    } finally {
      setDeleting(false);
      setConfirming(false);
    }
  };

  const pct =
    project.discoveryTotal > 0
      ? Math.round((project.discoveryProgress / project.discoveryTotal) * 100)
      : project.discoveryStatus === "discovering"
        ? 10
        : 0;

  const statusColor =
    project.discoveryStatus === "ready"
      ? "text-[color:var(--success)]"
      : project.discoveryStatus === "failed"
        ? "text-[color:var(--danger)]"
        : "text-sky-400";

  const statusLabel =
    project.discoveryStatus === "ready"
      ? "Ready"
      : project.discoveryStatus === "failed"
        ? "Failed"
        : project.discoveryStatus === "discovering"
          ? project.discoveryTotal > 0
            ? `Generating tests ${project.discoveryProgress}/${project.discoveryTotal}`
            : "Exploring site…"
          : "Queued";

  return (
    <div className="group relative">
      <Link
        href={`/projects/${project.id}`}
        className="flex flex-col gap-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--muted)]/40 p-4 hover:border-[color:var(--accent)]"
      >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 pr-6">
          <h3 className="truncate text-base font-semibold group-hover:text-[color:var(--accent)]">
            {project.name}
          </h3>
          <p className="mt-0.5 truncate text-xs text-[color:var(--muted-foreground)]">
            {project.baseUrl}
          </p>
          {project.hasCredentials ? (
            <p className="mt-1 inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-[color:var(--accent)]">
              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              Logged in as {project.username}
            </p>
          ) : null}
        </div>
        <span className={`shrink-0 text-xs font-medium ${statusColor}`}>
          {statusLabel}
        </span>
      </div>

      {project.discoveryStatus === "discovering" && (
        <div className="h-1.5 w-full overflow-hidden rounded bg-black/40">
          <div
            className="h-full rounded bg-[color:var(--accent)] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}

      {project.discoveryStatus === "failed" && project.discoveryError && (
        <p className="truncate text-xs text-[color:var(--danger)]">
          {project.discoveryError}
        </p>
      )}

      <div className="mt-auto flex items-center justify-between text-xs text-[color:var(--muted-foreground)]">
        <span>{project.testCount} test{project.testCount === 1 ? "" : "s"}</span>
        <span>{new Date(project.createdAt).toLocaleString()}</span>
      </div>
      </Link>

      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setConfirming(true);
        }}
        title="Delete project"
        className="absolute top-3 right-3 rounded-md p-1.5 text-[color:var(--muted-foreground)] opacity-0 transition hover:bg-[color:var(--danger)]/20 hover:text-[color:var(--danger)] group-hover:opacity-100"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 6h18" />
          <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          <path d="M19 6 17.5 20a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2L5 6" />
        </svg>
      </button>

      {confirming && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !deleting && setConfirming(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-[color:var(--border)] bg-[color:var(--background)] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="mb-2 text-lg font-semibold text-[color:var(--danger)]">
              Delete project?
            </h2>
            <p className="mb-4 text-sm text-[color:var(--muted-foreground)]">
              Permanently removes <strong className="text-[color:var(--foreground)]">{project.name}</strong>, its {project.testCount} test{project.testCount === 1 ? "" : "s"}, all runs, screenshots, and videos.
              {project.hasCredentials ? " Stored credentials will also be cleared." : ""}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setConfirming(false);
                }}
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
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CreateProjectModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const [url, setUrl] = useState("https://");
  const [name, setName] = useState("");
  const [showAuth, setShowAuth] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginUrl, setLoginUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      let finalName = name.trim();
      if (!finalName) {
        try {
          finalName = new URL(url).hostname.replace(/^www\./, "");
        } catch {
          finalName = url;
        }
      }
      const payload: Record<string, string> = {
        name: finalName,
        baseUrl: url,
      };
      if (showAuth && username && password) {
        payload.username = username;
        payload.password = password;
        if (loginUrl) payload.loginUrl = loginUrl;
      }
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          data.error?.formErrors?.[0] ??
            data.error?.fieldErrors?.baseUrl?.[0] ??
            data.error?.fieldErrors?.loginUrl?.[0] ??
            "Failed to create project",
        );
      }
      onCreated();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-lg border border-[color:var(--border)] bg-[color:var(--background)] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-1 text-lg font-semibold">New project</h2>
        <p className="mb-5 text-xs text-[color:var(--muted-foreground)]">
          The agent will visit the URL, snapshot the pages, and Codex will propose a
          set of UI test cases for you to run.
        </p>

        <label className="mb-3 block text-sm">
          <span className="mb-1 block text-xs text-[color:var(--muted-foreground)]">
            Application URL
          </span>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://your-app.example.com"
            className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[color:var(--accent)]"
          />
        </label>

        <label className="mb-4 block text-sm">
          <span className="mb-1 block text-xs text-[color:var(--muted-foreground)]">
            Project name (optional)
          </span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Defaults to the domain"
            className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[color:var(--accent)]"
          />
        </label>

        <button
          type="button"
          onClick={() => setShowAuth((s) => !s)}
          className="mb-3 flex w-full items-center justify-between rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]/50 px-3 py-2 text-xs text-[color:var(--muted-foreground)] hover:border-[color:var(--accent)]"
        >
          <span className="flex items-center gap-2">
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="11" width="18" height="11" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            Requires login? Add credentials (optional)
          </span>
          <svg
            className={`h-3 w-3 transition-transform ${showAuth ? "rotate-180" : ""}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        {showAuth && (
          <div className="mb-4 space-y-3 rounded-md border border-[color:var(--border)] bg-black/20 p-3">
            <p className="text-[11px] leading-relaxed text-[color:var(--muted-foreground)]">
              Credentials are stored encrypted by <code className="text-[color:var(--accent)]">agent-browser</code>&apos;s local auth vault (AES-256-GCM). The password never leaves your machine and Codex never sees it.
            </p>
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-[color:var(--muted-foreground)]">
                Email / username
              </span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="you@example.com"
                autoComplete="off"
                className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[color:var(--accent)]"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-[color:var(--muted-foreground)]">
                Password
              </span>
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                autoComplete="new-password"
                className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[color:var(--accent)]"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-[color:var(--muted-foreground)]">
                Login page URL (optional — defaults to base URL)
              </span>
              <input
                value={loginUrl}
                onChange={(e) => setLoginUrl(e.target.value)}
                placeholder="https://your-app.example.com/login"
                className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[color:var(--accent)]"
              />
            </label>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-md border border-[color:var(--danger)]/40 bg-[color:var(--danger)]/10 px-3 py-2 text-xs text-[color:var(--danger)]">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-3 py-1.5 text-sm"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={!url || submitting}
            className="rounded-md bg-[color:var(--accent)] px-3 py-1.5 text-sm font-medium text-black hover:bg-teal-300 disabled:opacity-50"
          >
            {submitting ? "Creating…" : "Create & discover"}
          </button>
        </div>
      </div>
    </div>
  );
}
