import fs from "node:fs";
import path from "node:path";
import { ab } from "../agent-browser";

export type PageMap = {
  url: string;
  title: string;
  headings: string[];
  interactiveSnapshot: string;
  screenshotPath: string | null; // relative to /public
};

export async function crawlSite(args: {
  session: string;
  baseUrl: string;
  outDir: string; // absolute path
  publicDir: string; // absolute path (for computing relative URL)
  maxPages?: number;
  onPageMapped?: (page: PageMap, total: number) => void;
}): Promise<PageMap[]> {
  const maxPages = args.maxPages ?? 6;
  const pages: PageMap[] = [];
  const seen = new Set<string>();
  const queue: string[] = [args.baseUrl];
  const baseHost = safeHost(args.baseUrl);

  fs.mkdirSync(args.outDir, { recursive: true });

  while (queue.length > 0 && pages.length < maxPages) {
    const url = queue.shift()!;
    const key = canonical(url);
    if (seen.has(key)) continue;
    seen.add(key);

    try {
      await ab(args.session, ["open", url], { timeoutMs: 45_000 });
    } catch {
      continue;
    }

    let title = "";
    try {
      const r = await ab(args.session, ["get", "title"], { timeoutMs: 15_000 });
      title = r.stdout.trim();
    } catch {
      // ignore
    }

    let interactiveSnapshot = "";
    try {
      const r = await ab(args.session, ["snapshot", "-i", "-c"], { timeoutMs: 30_000 });
      interactiveSnapshot = r.stdout.slice(0, 12_000);
    } catch {
      // ignore
    }

    let linksSnapshot = "";
    try {
      const r = await ab(args.session, ["snapshot", "-i", "--urls", "-c"], {
        timeoutMs: 30_000,
      });
      linksSnapshot = r.stdout;
    } catch {
      // ignore
    }

    let headings: string[] = [];
    try {
      const r = await ab(args.session, ["get", "text", "h1, h2"], { timeoutMs: 15_000 });
      headings = r.stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s.length < 200)
        .slice(0, 6);
    } catch {
      // ignore
    }

    const screenshotAbs = path.join(args.outDir, `page-${pages.length}.png`);
    try {
      await ab(args.session, ["screenshot", screenshotAbs], { timeoutMs: 20_000 });
    } catch {
      // best-effort
    }

    const screenshotRel = fs.existsSync(screenshotAbs)
      ? relPublic(args.publicDir, screenshotAbs)
      : null;

    const pageMap: PageMap = {
      url,
      title,
      headings,
      interactiveSnapshot,
      screenshotPath: screenshotRel,
    };
    pages.push(pageMap);
    args.onPageMapped?.(pageMap, pages.length);

    // Enqueue same-host links we haven't seen yet
    if (pages.length < maxPages) {
      const nextLinks = extractLinks(linksSnapshot, baseHost, seen).slice(0, 8);
      for (const link of nextLinks) {
        if (!seen.has(canonical(link))) queue.push(link);
      }
    }
  }

  return pages;
}

function extractLinks(snapshot: string, baseHost: string, seen: Set<string>): string[] {
  if (!baseHost) return [];
  const urls = new Set<string>();
  const matches = snapshot.matchAll(/https?:\/\/[^\s"'<>)\]]+/g);
  for (const m of matches) {
    try {
      const url = new URL(m[0]);
      if (!url.host.includes(baseHost) && !baseHost.includes(url.host)) continue;
      if (/\.(png|jpg|jpeg|svg|gif|ico|css|js|woff2?|pdf)($|\?)/i.test(url.pathname)) continue;
      const canon = canonical(url.href);
      if (seen.has(canon)) continue;
      urls.add(url.href);
    } catch {
      // skip
    }
  }
  return [...urls];
}

function safeHost(u: string): string {
  try {
    return new URL(u).host;
  } catch {
    return "";
  }
}

function canonical(u: string): string {
  try {
    const url = new URL(u);
    url.hash = "";
    return url.href.replace(/\/$/, "");
  } catch {
    return u;
  }
}

function relPublic(publicDir: string, abs: string): string {
  if (abs.startsWith(publicDir)) {
    return abs.slice(publicDir.length).replace(/\\/g, "/");
  }
  return abs;
}
