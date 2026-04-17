# Test Automation

Local-first UI test automation powered by [Codex CLI](https://github.com/openai/codex) and
[`agent-browser`](https://github.com/vercel-labs/agent-browser). Every run captures a video of
what the AI saw in the browser via CDP screencast + ffmpeg.

## Prerequisites

```bash
brew install ffmpeg               # or apt/choco equivalent
npm i -g agent-browser            # browser automation CLI
agent-browser install             # download Chrome for Testing (first time)
npm i -g @openai/codex            # or your codex install path
codex login                       # once, to authorize
```

Confirm everything is on PATH:

```bash
node --version          # v20+
ffmpeg -version | head -1
agent-browser --version
codex --version
```

## Run

```bash
npm install
npm run dev
# open http://localhost:3000
```

1. Click **New test**, give it a name + description + base URL.
2. Open the test and click **Run test**.
3. Codex generates discrete `agent-browser` steps, the runner executes them, and a
   WebM video + per-step screenshots are captured and shown in the UI.

## Layout

- `src/app/page.tsx` — test list view
- `src/app/tests/[id]/page.tsx` — detail view with steps + video player
- `src/app/api/...` — tests, runs, start-run endpoints
- `src/lib/codex.ts` — JSON-schema-constrained step generation via `codex exec`
- `src/lib/agent-browser.ts` — allowlisted `agent-browser` wrapper
- `src/lib/video.ts` — CDP `Page.startScreencast` → ffmpeg concat → WebM
- `src/lib/runner.ts` — orchestrator
- `data/` — SQLite database (gitignored)
- `public/runs/` — videos + step screenshots (gitignored)

## Security

`src/lib/agent-browser.ts` only allows a whitelist of subcommands. Codex cannot instruct
the runner to execute arbitrary shell — every step must conform to a schema that only
emits `agent-browser` argv arrays.
