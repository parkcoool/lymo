import { GroundedFactSchema } from "@lymo/schemas/doc";
import { JSONSchema, z } from "genkit";

import { resolveGroundedClaims } from "./groundedClaims";

const DraftSchema = z.object({
  interpretation: z.string().trim().min(1).max(1_600).nullable(),
  facts: z.string().trim().min(1).max(350).array(),
});
export type GroundedDraft = z.infer<typeof DraftSchema>;

export const GroundedFactsSchema = GroundedFactSchema.array();

export function groundedDraftJsonProperties(maxFacts: number) {
  return {
    interpretation: { type: ["string", "null"] },
    facts: { type: "array", maxItems: maxFacts, items: { type: "string" } },
  } satisfies Record<string, JSONSchema>;
}

export function parseGroundedDraft(value: unknown, maxFacts: number): GroundedDraft | null {
  if (typeof value !== "object" || value === null || !("facts" in value) ||
    !Array.isArray(value.facts) || value.facts.length > maxFacts) return null;

  const parsed = DraftSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function renderGroundedDraft(draft: GroundedDraft, providerResponse: unknown) {
  const groundedFacts = readableGroundedClaims(draft.facts, providerResponse);
  const value = [draft.interpretation, ...groundedFacts.map(({ claim }) => claim)]
    .filter(Boolean)
    .join("\n\n");
  return { value: value || null, groundedFacts };
}

function asRecord(value: unknown) {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function cannotShowGroundedOutput(providerResponse: unknown) {
  const response = asRecord(providerResponse);
  if (!response) return false;

  if (Array.isArray(response.candidates) &&
    (response.candidates.length > 128 || response.candidates.some((item: unknown) =>
      asRecord(asRecord(item)?.groundingMetadata)?.searchEntryPoint != null
    ))) return true;

  if (!Array.isArray(response.steps)) return false;
  if (response.steps.length > 128) return true;
  return response.steps.some((item: unknown) => {
    const step = asRecord(item);
    if (step?.type !== "google_search_result") return false;
    const results: unknown[] = Array.isArray(step.result) ? step.result : [step.result];
    return results.length > 128 || results.some((result) => {
      const values = asRecord(result);
      return values?.search_suggestions != null || values?.searchSuggestions != null;
    });
  });
}

export function readableGroundedClaims(claims: string[], providerResponse: unknown) {
  if (claims.length === 0 || cannotShowGroundedOutput(providerResponse)) return [];
  return resolveGroundedClaims(claims, providerResponse);
}
