import path from "node:path";
import { ab } from "./agent-browser";
import { loginIfCredentials } from "./auth-vault";
import { publicRunDir } from "./paths";
import {
  createTest,
  getProject,
  updateProject,
} from "./repos";
import { crawlSite, type PageMap } from "./harness/crawl";
import { extractFeatures, type Feature } from "./harness/features";
import {
  proposeTestsFromFeatures,
  renderTestDescription,
} from "./harness/tests";

const activeDiscoveries = new Set<string>();

export function isDiscovering(projectId: string) {
  return activeDiscoveries.has(projectId);
}

export async function startDiscovery(projectId: string): Promise<void> {
  const project = getProject(projectId);
  if (!project) throw new Error(`Project not found: ${projectId}`);
  if (activeDiscoveries.has(projectId)) return;
  activeDiscoveries.add(projectId);
  runDiscovery(projectId).finally(() => activeDiscoveries.delete(projectId));
}

async function runDiscovery(projectId: string) {
  const project = getProject(projectId);
  if (!project) return;

  const session = `discover-${projectId}`;
  updateProject(projectId, {
    discoveryStatus: "discovering",
    discoveryProgress: 0,
    discoveryTotal: 0,
    discoveryError: null,
    discoveryPhase: "starting",
    startedAt: new Date().toISOString(),
  });

  const publicDir = path.join(process.cwd(), "public");
  // Reuse runs directory for page screenshots — they live under a stable project dir.
  const pagesDir = path.join(publicDir, "projects", projectId, "pages");

  try {
    // Phase 0 — login if credentials are stored
    if (project.hasCredentials) {
      updateProject(projectId, { discoveryPhase: "authenticating" });
      await ab(session, ["open", project.loginUrl ?? project.baseUrl], {
        timeoutMs: 30_000,
      });
      try {
        await loginIfCredentials(session, project);
      } catch (err) {
        throw new Error(`auth login failed: ${(err as Error).message}`);
      }
    }

    // Phase 1 — crawl + DOM map
    updateProject(projectId, {
      discoveryPhase: "mapping",
      discoveryProgress: 0,
      discoveryTotal: 0,
    });
    const pages = await crawlSite({
      session,
      baseUrl: project.baseUrl,
      outDir: pagesDir,
      publicDir,
      maxPages: 6,
      onPageMapped: (_page, total) => {
        updateProject(projectId, {
          discoveryProgress: total,
          discoveryTotal: Math.max(total, 6),
        });
      },
    });
    if (pages.length === 0) {
      throw new Error("crawl produced no pages (site may be unreachable)");
    }
    updateProject(projectId, {
      pageMap: JSON.stringify(pages),
      discoveryTotal: pages.length,
    });

    // Phase 2 — feature extraction
    updateProject(projectId, { discoveryPhase: "extracting_features" });
    const features = await extractFeatures({
      projectName: project.name,
      baseUrl: project.baseUrl,
      pages,
    });
    updateProject(projectId, {
      featureInventory: JSON.stringify(features),
    });

    // Phase 3 — generate tests that reference features
    updateProject(projectId, {
      discoveryPhase: "generating_tests",
      discoveryProgress: 0,
      discoveryTotal: 0,
    });
    const proposals = await proposeTestsFromFeatures({
      projectName: project.name,
      baseUrl: project.baseUrl,
      features,
    });
    const featureIndex = new Map(features.map((f) => [f.id, f]));

    updateProject(projectId, {
      discoveryTotal: proposals.length,
      discoveryProgress: 0,
    });
    for (let i = 0; i < proposals.length; i++) {
      const p = proposals[i];
      createTest({
        projectId,
        name: p.name,
        description: renderTestDescription(p, featureIndex),
        baseUrl: project.baseUrl,
      });
      updateProject(projectId, { discoveryProgress: i + 1 });
    }

    updateProject(projectId, {
      discoveryStatus: "ready",
      discoveryPhase: "ready",
      finishedAt: new Date().toISOString(),
    });
  } catch (err) {
    updateProject(projectId, {
      discoveryStatus: "failed",
      discoveryError: (err as Error).message.slice(0, 4000),
      finishedAt: new Date().toISOString(),
    });
  } finally {
    try {
      await ab(session, ["close"], { timeoutMs: 15_000 });
    } catch {
      // ignore
    }
  }
}

// Re-export types used by UI
export type { PageMap, Feature };

// Keep the old signature for routes that import it
export { publicRunDir } from "./paths";
