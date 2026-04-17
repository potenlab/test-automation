import { runCodexJson } from "./codex-json";
import type { PageMap } from "./crawl";

export type InteractionKind =
  | "input"
  | "button"
  | "link"
  | "checkbox"
  | "radio"
  | "select"
  | "toggle"
  | "tab";

export type FeatureInteraction = {
  kind: InteractionKind;
  label: string; // exact accessible name / label from the snapshot
  inputType?: string; // for inputs: text | email | password | number | date | textarea
  placeholder?: string;
};

export type FeatureType =
  | "auth_form"
  | "crud_form"
  | "navigation"
  | "primary_action"
  | "display"
  | "filter"
  | "search"
  | "setting";

export type Feature = {
  id: string; // stable slug (e.g. "signup-form", "nav-dashboard")
  name: string;
  type: FeatureType;
  pageUrl: string;
  description: string; // one sentence
  interactions: FeatureInteraction[];
  navigatesTo?: string | null;
};

const FEATURE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["features"],
  properties: {
    features: {
      type: "array",
      minItems: 1,
      maxItems: 40,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "name",
          "type",
          "pageUrl",
          "description",
          "navigatesTo",
          "interactions",
        ],
        properties: {
          id: { type: "string", minLength: 2, maxLength: 80 },
          name: { type: "string", minLength: 2, maxLength: 120 },
          type: {
            type: "string",
            enum: [
              "auth_form",
              "crud_form",
              "navigation",
              "primary_action",
              "display",
              "filter",
              "search",
              "setting",
            ],
          },
          pageUrl: { type: "string", minLength: 4, maxLength: 500 },
          description: { type: "string", minLength: 5, maxLength: 400 },
          navigatesTo: {
            type: ["string", "null"],
            maxLength: 500,
          },
          interactions: {
            type: "array",
            minItems: 1,
            maxItems: 20,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["kind", "label", "inputType", "placeholder"],
              properties: {
                kind: {
                  type: "string",
                  enum: [
                    "input",
                    "button",
                    "link",
                    "checkbox",
                    "radio",
                    "select",
                    "toggle",
                    "tab",
                  ],
                },
                label: { type: "string", minLength: 1, maxLength: 240 },
                inputType: { type: ["string", "null"], maxLength: 40 },
                placeholder: { type: ["string", "null"], maxLength: 240 },
              },
            },
          },
        },
      },
    },
  },
};

const PROMPT = `You are cataloguing the features of a web application. You have been given accessibility-tree snapshots of several pages. Produce a typed inventory of features the app exposes.

A "feature" is a cohesive piece of functionality a user can invoke from a page: a form, a primary action button, a navigation group, a filter, a search, a display panel, a setting toggle, etc.

Rules:
- Output ONLY JSON conforming to the provided schema.
- For each feature:
  - "id": a stable kebab-case slug (e.g. "signup-form", "nav-sidebar", "project-create-cta"). Same feature on different pages should get distinct ids.
  - "name": short human label.
  - "type": one of auth_form | crud_form | navigation | primary_action | display | filter | search | setting.
  - "pageUrl": the URL the feature lives on.
  - "description": one sentence explaining what it does.
  - "interactions": every concrete element the feature needs, captured verbatim from the snapshot:
      - "kind": input | button | link | checkbox | radio | select | toggle | tab
      - "label": EXACT accessible name / label text from the snapshot (including punctuation/capitalization). Do not invent or normalize.
      - "inputType": for inputs only, one of: text | email | password | number | date | tel | url | search | textarea
      - "placeholder": the literal placeholder text if visible in the snapshot.
  - "navigatesTo": the URL (or path) this feature leads to if clear (e.g. a "Sign up" link → "/signup"). Null if unknown.
- Prefer fewer, coherent features over many tiny ones. Group related inputs (e.g. email + password + submit) into a single form feature.
- Do NOT list static text or decorative elements.
- Every label MUST exist verbatim in the snapshots — no paraphrasing.`;

export async function extractFeatures(args: {
  projectName: string;
  baseUrl: string;
  pages: PageMap[];
}): Promise<Feature[]> {
  const pagesText = args.pages
    .map((p, i) => {
      const headings = p.headings.length > 0 ? `Headings: ${p.headings.join(" | ")}\n` : "";
      return `### Page ${i + 1}: ${p.title || "(untitled)"}\nURL: ${p.url}\n${headings}Interactive snapshot:\n${p.interactiveSnapshot}`;
    })
    .join("\n\n");

  const prompt = `${PROMPT}

Application: ${args.projectName}
Base URL: ${args.baseUrl}
Pages discovered: ${args.pages.length}

${pagesText}`;

  const result = await runCodexJson<{ features: Feature[] }>({
    prompt,
    schema: FEATURE_SCHEMA,
    timeoutMs: 240_000,
    label: "codex-features",
  });
  if (!Array.isArray(result.features) || result.features.length === 0) {
    throw new Error("feature extraction returned no features");
  }
  return result.features;
}
