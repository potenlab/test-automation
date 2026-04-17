"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

type StepRow = {
  id: string;
  runId: string;
  stepIndex: number;
  command: string;
  description: string;
  status: "pending" | "running" | "passed" | "failed";
  screenshotPath: string | null;
  output: string | null;
  errorMessage: string | null;
};

type RunRow = {
  id: string;
  testId: string;
  status: "pending" | "running" | "passed" | "failed";
  videoPath: string | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

type TestRow = {
  id: string;
  testId: string;
  name: string;
  description: string;
  baseUrl: string | null;
  projectId: string | null;
};

type SidebarTest = TestRow & {
  lastRun: RunRow | null;
};

export default function TestDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;

  const [allTests, setAllTests] = useState<SidebarTest[]>([]);
  const [test, setTest] = useState<TestRow | null>(null);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [steps, setSteps] = useState<StepRow[]>([]);
  const [activeRun, setActiveRun] = useState<RunRow | null>(null);
  const [triggering, setTriggering] = useState(false);

  const projectId = test?.projectId;
  const loadAllTests = useCallback(async () => {
    const url = projectId
      ? `/api/tests?projectId=${encodeURIComponent(projectId)}`
      : "/api/tests";
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json();
    setAllTests(data.tests ?? []);
  }, [projectId]);

  const loadTest = useCallback(async () => {
    const res = await fetch(`/api/tests/${id}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setTest(data.test);
    setRuns(data.runs ?? []);
    if (!activeRunId && data.runs?.[0]) {
      setActiveRunId(data.runs[0].id);
    }
  }, [id, activeRunId]);

  const loadRun = useCallback(async () => {
    if (!activeRunId) return;
    const res = await fetch(`/api/runs/${activeRunId}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setActiveRun(data.run);
    setSteps(data.steps ?? []);
  }, [activeRunId]);

  useEffect(() => {
    loadAllTests();
    loadTest();
  }, [loadAllTests, loadTest]);

  useEffect(() => {
    loadRun();
    const interval = setInterval(() => {
      loadTest();
      loadRun();
      loadAllTests();
    }, 2000);
    return () => clearInterval(interval);
  }, [loadRun, loadTest, loadAllTests]);

  const triggerRun = async () => {
    setTriggering(true);
    try {
      const res = await fetch(`/api/tests/${id}/run`, { method: "POST" });
      const data = await res.json();
      if (res.ok && data.runId) {
        setActiveRunId(data.runId);
      }
    } finally {
      setTriggering(false);
    }
  };

  const runningOrPending = activeRun?.status === "running" || activeRun?.status === "pending";

  const statusBadge = useMemo(() => {
    if (!activeRun) return null;
    const color =
      activeRun.status === "passed"
        ? "text-[color:var(--success)]"
        : activeRun.status === "failed"
          ? "text-[color:var(--danger)]"
          : activeRun.status === "running"
            ? "text-sky-400"
            : "text-[color:var(--muted-foreground)]";
    const label =
      activeRun.status === "passed"
        ? "Pass"
        : activeRun.status === "failed"
          ? "Fail"
          : activeRun.status === "running"
            ? "Running"
            : "Queued";
    return (
      <span className={`inline-flex items-center gap-2 text-sm font-medium ${color}`}>
        <span
          className={`h-2 w-2 rounded-full ${
            activeRun.status === "running"
              ? "animate-pulse bg-sky-400"
              : activeRun.status === "passed"
                ? "bg-[color:var(--success)]"
                : activeRun.status === "failed"
                  ? "bg-[color:var(--danger)]"
                  : "bg-[color:var(--muted-foreground)]"
          }`}
        />
        {label}
      </span>
    );
  }, [activeRun]);

  return (
    <div className="flex h-screen bg-[color:var(--background)] text-[color:var(--foreground)]">
      {/* Left sidebar: tests list */}
      <aside className="flex w-72 shrink-0 flex-col border-r border-[color:var(--border)] bg-[color:var(--muted)]/40">
        <div className="border-b border-[color:var(--border)] px-4 py-4">
          <button
            onClick={() => router.push(projectId ? `/projects/${projectId}` : "/")}
            className="text-xs text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
          >
            ← Back
          </button>
          <h2 className="mt-2 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted-foreground)]">
            Tests
          </h2>
        </div>
        <div className="flex-1 overflow-y-auto py-2">
          {allTests.map((t) => {
            const status = t.lastRun?.status ?? "pending";
            const active = t.id === id;
            return (
              <Link
                key={t.id}
                href={`/tests/${t.id}`}
                className={`flex items-center gap-2 px-4 py-2 text-sm ${
                  active
                    ? "bg-[color:var(--muted)] text-[color:var(--foreground)]"
                    : "text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]/50"
                }`}
              >
                <span
                  className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                    status === "running"
                      ? "animate-pulse bg-sky-400"
                      : status === "passed"
                        ? "bg-[color:var(--success)]"
                        : status === "failed"
                          ? "bg-[color:var(--danger)]"
                          : "bg-[color:var(--muted-foreground)]"
                  }`}
                />
                <span className="truncate">
                  {t.testId} - {t.name}
                </span>
              </Link>
            );
          })}
        </div>
      </aside>

      {/* Middle: basics + steps */}
      <section className="flex w-[28rem] shrink-0 flex-col border-r border-[color:var(--border)] overflow-y-auto">
        <div className="border-b border-[color:var(--border)] px-6 py-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m6 9 6 6 6-6" />
            </svg>
            Basics
          </h3>
        </div>
        <div className="border-b border-[color:var(--border)] px-6 py-4">
          <div className="mb-2 flex items-center gap-2 text-xs text-[color:var(--muted-foreground)]">
            <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <path d="M14 2v6h6" />
            </svg>
            Description
          </div>
          <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-3 py-3 text-sm">
            {test?.description ?? "Loading…"}
          </div>
          {test?.baseUrl && (
            <p className="mt-2 text-xs text-[color:var(--muted-foreground)]">
              Base URL: <span className="text-[color:var(--accent)]">{test.baseUrl}</span>
            </p>
          )}
        </div>

        <div className="border-b border-[color:var(--border)] px-6 py-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m6 9 6 6 6-6" />
            </svg>
            Steps
          </h3>
        </div>

        <div className="flex-1 space-y-0 px-6 py-4">
          {activeRun && (
            <div className="mb-3 rounded-md border border-[color:var(--success)]/40 bg-[color:var(--success)]/10 px-3 py-3">
              <div className="flex items-center gap-2 text-xs text-[color:var(--success)]">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
                Test Result
              </div>
              <div className="mt-1 text-sm">
                {activeRun.status === "passed" && "Test successful. No errors detected"}
                {activeRun.status === "failed" && (activeRun.errorMessage ?? "Test failed")}
                {activeRun.status === "running" && "Test is running…"}
                {activeRun.status === "pending" && "Test is queued…"}
              </div>
            </div>
          )}

          {!activeRun && runs.length === 0 && (
            <div className="rounded-md border border-dashed border-[color:var(--border)] px-4 py-8 text-center text-sm text-[color:var(--muted-foreground)]">
              No runs yet. Click &quot;Run test&quot; to generate and execute steps via Codex + agent-browser.
            </div>
          )}

          <div className="relative space-y-3">
            {steps.map((step, idx) => {
              const argv: string[] = safeParse(step.command) ?? [];
              return (
                <div key={step.id} className="relative">
                  {idx < steps.length - 1 && (
                    <span className="absolute left-4 top-10 h-full w-px bg-[color:var(--border)]" />
                  )}
                  <div
                    className={`flex items-start gap-3 rounded-md border px-3 py-3 ${
                      step.status === "passed"
                        ? "border-[color:var(--border)] bg-[color:var(--muted)]"
                        : step.status === "failed"
                          ? "border-[color:var(--danger)]/40 bg-[color:var(--danger)]/10"
                          : step.status === "running"
                            ? "border-sky-500/40 bg-sky-500/10"
                            : "border-[color:var(--border)] bg-[color:var(--muted)]/50"
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      <StepIcon status={step.status} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs text-[color:var(--muted-foreground)]">
                        Step {step.stepIndex + 1}
                      </div>
                      <div className="mt-0.5 text-sm">{step.description}</div>
                      <div className="mt-1 font-mono text-[11px] text-[color:var(--muted-foreground)] break-all">
                        {argv.join(" ")}
                      </div>
                      {step.errorMessage && (
                        <pre className="mt-2 whitespace-pre-wrap rounded bg-black/30 p-2 text-[10px] text-[color:var(--danger)]">
                          {step.errorMessage}
                        </pre>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Right: run header + video */}
      <section className="flex flex-1 flex-col overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[color:var(--border)] px-8 py-4">
          <div>
            <div className="flex items-center gap-3">
              {statusBadge}
              <h2 className="text-lg font-semibold">
                {test?.testId}-{test?.name}
              </h2>
            </div>
            {runs.length > 0 && (
              <div className="mt-2 flex gap-2">
                {runs.slice(0, 8).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setActiveRunId(r.id)}
                    className={`rounded-md border px-2 py-1 text-xs ${
                      r.id === activeRunId
                        ? "border-[color:var(--accent)] text-[color:var(--accent)]"
                        : "border-[color:var(--border)] text-[color:var(--muted-foreground)]"
                    }`}
                  >
                    {new Date(r.createdAt).toLocaleTimeString()}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={triggerRun}
            disabled={triggering || runningOrPending}
            className="rounded-md bg-[color:var(--accent)] px-4 py-2 text-sm font-medium text-black hover:bg-teal-300 disabled:opacity-50"
          >
            {triggering ? "Starting…" : runningOrPending ? "Running…" : "Run test"}
          </button>
        </div>

        <div className="flex-1 p-8">
          <div className="mb-4 flex items-center gap-4 border-b border-[color:var(--border)] pb-2 text-sm">
            <span className="border-b-2 border-[color:var(--accent)] pb-1 text-[color:var(--accent)]">
              Preview
            </span>
            <span className="text-[color:var(--muted-foreground)]">Code</span>
          </div>

          <div className="relative aspect-video overflow-hidden rounded-md border border-[color:var(--border)] bg-black">
            {activeRun?.videoPath ? (
              <video
                key={activeRun.videoPath}
                controls
                autoPlay
                loop
                src={activeRun.videoPath}
                className="h-full w-full object-contain"
              />
            ) : runningOrPending ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-[color:var(--muted-foreground)]">
                <div className="h-10 w-10 animate-spin rounded-full border-2 border-[color:var(--accent)] border-t-transparent" />
                <p className="text-sm">Generating test steps via Codex and executing in browser…</p>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-[color:var(--muted-foreground)]">
                No video yet. Run the test to capture one.
              </div>
            )}
          </div>

          {activeRun?.status === "passed" && (
            <div className="mt-4 flex items-center gap-2 rounded-md border border-[color:var(--success)]/40 bg-[color:var(--success)]/10 px-3 py-2 text-sm text-[color:var(--success)]">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="m9 12 2 2 4-4" />
              </svg>
              Test successful. No errors detected.
            </div>
          )}
          {activeRun?.status === "failed" && (
            <div className="mt-4 rounded-md border border-[color:var(--danger)]/40 bg-[color:var(--danger)]/10 px-3 py-2 text-sm text-[color:var(--danger)]">
              <div className="font-medium">Test failed</div>
              <pre className="mt-1 whitespace-pre-wrap text-xs">
                {activeRun.errorMessage ?? "Unknown error"}
              </pre>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function StepIcon({ status }: { status: StepRow["status"] }) {
  if (status === "passed") {
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[color:var(--success)]/20 text-[color:var(--success)]">
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
          <path d="m5 12 5 5L20 7" />
        </svg>
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[color:var(--danger)]/20 text-[color:var(--danger)]">
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </span>
    );
  }
  if (status === "running") {
    return (
      <span className="flex h-6 w-6 items-center justify-center">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
      </span>
    );
  }
  return (
    <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[color:var(--border)] text-[color:var(--muted-foreground)]">
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="9" />
      </svg>
    </span>
  );
}

function safeParse(s: string): string[] | null {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
