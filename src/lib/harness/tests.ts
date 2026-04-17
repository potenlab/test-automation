import { runCodexJson } from "./codex-json";
import type { Feature } from "./features";

export type TestProposal = {
  name: string;
  category: string;
  preconditions: string;
  featuresUsed: string[]; // feature ids
  journey: string[];
  assertions: string[];
  description: string;
};

const TEST_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tests"],
  properties: {
    tests: {
      type: "array",
      minItems: 4,
      maxItems: 15,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "name",
          "category",
          "preconditions",
          "featuresUsed",
          "journey",
          "assertions",
          "description",
        ],
        properties: {
          name: { type: "string", minLength: 8, maxLength: 140 },
          category: {
            type: "string",
            enum: [
              "authentication",
              "navigation",
              "primary_flow",
              "form_validation",
              "crud",
              "permissions",
              "error_handling",
              "edge_case",
            ],
          },
          preconditions: { type: "string", minLength: 4, maxLength: 400 },
          featuresUsed: {
            type: "array",
            minItems: 1,
            maxItems: 10,
            items: { type: "string", minLength: 2, maxLength: 80 },
          },
          journey: {
            type: "array",
            minItems: 3,
            maxItems: 20,
            items: { type: "string", minLength: 6, maxLength: 320 },
          },
          assertions: {
            type: "array",
            minItems: 1,
            maxItems: 10,
            items: { type: "string", minLength: 6, maxLength: 240 },
          },
          description: { type: "string", minLength: 40, maxLength: 2000 },
        },
      },
    },
  },
};

const PROMPT = `You are authoring end-to-end UI test cases for a web app. You have two resources:
  1. A FEATURE INVENTORY — a catalog of the app's capabilities, each with a stable id and the exact labels a user would interact with.
  2. The business goal: produce realistic user-journey tests that string features together into meaningful flows.

Rules:
- Output ONLY JSON matching the provided schema.
- Produce 4-12 tests. Quality > quantity. Cover a mix of categories.
- Every test's "featuresUsed" array MUST contain only feature ids that exist in the inventory. Do not invent ids.
- "journey" steps should refer to features by their id and use the EXACT labels from the inventory. Examples:
    * "Fill the signup-form using Email='qa.user+<rand>@example.com', Password='Test123!Password'"
    * "Click the primary button 'Create account' in signup-form"
    * "Click the 'Dashboard' link in nav-sidebar"
    * "Wait for the page to navigate to /dashboard"
- "assertions" should reference concrete outcomes (URL, visible text, heading), not internal behavior.
- "description" is a prose summary that includes the key labels a later agent will interact with.
- Prefer flows that traverse multiple features (e.g. sign up → land on dashboard → create first project → verify in list).`;

export async function proposeTestsFromFeatures(args: {
  projectName: string;
  baseUrl: string;
  features: Feature[];
}): Promise<TestProposal[]> {
  const featureCatalog = args.features
    .map((f) => {
      const interactions = f.interactions
        .map((i) => {
          const extras: string[] = [];
          if (i.inputType) extras.push(`inputType=${i.inputType}`);
          if (i.placeholder) extras.push(`placeholder="${i.placeholder}"`);
          const suffix = extras.length ? ` [${extras.join(", ")}]` : "";
          return `    - ${i.kind} "${i.label}"${suffix}`;
        })
        .join("\n");
      const nav = f.navigatesTo ? `\n  navigatesTo: ${f.navigatesTo}` : "";
      return `- id: ${f.id}\n  name: ${f.name}\n  type: ${f.type}\n  pageUrl: ${f.pageUrl}\n  description: ${f.description}${nav}\n  interactions:\n${interactions}`;
    })
    .join("\n\n");

  const prompt = `${PROMPT}

Application: ${args.projectName}
Base URL: ${args.baseUrl}

FEATURE INVENTORY (${args.features.length} features):

${featureCatalog}`;

  const result = await runCodexJson<{ tests: TestProposal[] }>({
    prompt,
    schema: TEST_SCHEMA,
    timeoutMs: 240_000,
    label: "codex-tests",
  });
  if (!Array.isArray(result.tests) || result.tests.length === 0) {
    throw new Error("test generation returned no tests");
  }
  // Filter out any tests referencing unknown feature ids
  const known = new Set(args.features.map((f) => f.id));
  return result.tests.filter((t) => t.featuresUsed.every((id) => known.has(id)));
}

/**
 * Render a test proposal + its referenced feature details into a long-form
 * description string that is stored on the test row and fed to the
 * step-generator at run time. Embedding the exact feature interactions inline
 * prevents the step generator from inventing labels.
 */
export function renderTestDescription(
  proposal: TestProposal,
  featureIndex: Map<string, Feature>,
): string {
  const lines: string[] = [];
  lines.push(`Category: ${proposal.category}`);
  lines.push(`Preconditions: ${proposal.preconditions}`);
  lines.push("");
  lines.push("Journey:");
  proposal.journey.forEach((s, i) => lines.push(`  ${i + 1}. ${s}`));
  lines.push("");
  lines.push("Assertions:");
  proposal.assertions.forEach((a) => lines.push(`  - ${a}`));
  lines.push("");
  lines.push("Summary:");
  lines.push(proposal.description);
  lines.push("");
  lines.push("Referenced features (exact labels — do not paraphrase):");
  for (const fid of proposal.featuresUsed) {
    const f = featureIndex.get(fid);
    if (!f) {
      lines.push(`  - ${fid}: (not found in inventory)`);
      continue;
    }
    lines.push(`  - id: ${f.id}`);
    lines.push(`    name: ${f.name}`);
    lines.push(`    type: ${f.type}`);
    lines.push(`    pageUrl: ${f.pageUrl}`);
    if (f.navigatesTo) lines.push(`    navigatesTo: ${f.navigatesTo}`);
    lines.push(`    interactions:`);
    for (const i of f.interactions) {
      const extras: string[] = [];
      if (i.inputType) extras.push(`inputType=${i.inputType}`);
      if (i.placeholder) extras.push(`placeholder="${i.placeholder}"`);
      const suffix = extras.length ? ` [${extras.join(", ")}]` : "";
      lines.push(`      * ${i.kind} "${i.label}"${suffix}`);
    }
  }
  return lines.join("\n");
}
