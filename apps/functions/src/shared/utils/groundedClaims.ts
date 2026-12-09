/// <reference lib="es2022.intl" />

type Fields = Record<string, unknown>;
type Source = { url: string; title?: string };
type Range = { start: number; end: number };
type Evidence = Range & { sources: Source[] };
type GroundedClaim = { claim: string; sources: Source[] };

const MAX_METADATA_ITEMS = 128;
const MAX_TEXT_BYTES = 192_000;
const MAX_URL_LENGTH = 4_096;
const MAX_SOURCE_TITLE_LENGTH = 240;
const MAX_SOURCES_PER_CLAIM = 8;

function fields(value: unknown): Fields {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Fields)
    : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value.slice(0, MAX_METADATA_ITEMS) : [];
}

function source(url: unknown, title: unknown): Source | undefined {
  if (typeof url !== "string" || url.length > MAX_URL_LENGTH) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) return undefined;
    const label = typeof title === "string" ? title.slice(0, MAX_SOURCE_TITLE_LENGTH).trim() : "";
    return label ? { url: parsed.href, title: label } : { url: parsed.href };
  } catch {
    return undefined;
  }
}

function byteRange(bytes: Buffer, start: unknown, end: unknown): Range | undefined {
  if (
    typeof start !== "number" || typeof end !== "number" ||
    !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
    start < 0 || end <= start || end > bytes.length ||
    (bytes[start] & 0xc0) === 0x80 || (end < bytes.length && (bytes[end] & 0xc0) === 0x80)
  ) return undefined;
  return { start, end };
}

function interactionEvidence(bytes: Buffer, annotations: unknown): Evidence[] {
  return list(annotations).map(fields).flatMap((annotation) => {
    if (annotation.type !== "url_citation") return [];
    const range = byteRange(bytes, annotation.start_index, annotation.end_index);
    const citation = source(annotation.url, annotation.title);
    return range && citation ? [{ ...range, sources: [citation] }] : [];
  });
}

function contentEvidence(bytes: Buffer, partIndex: number, grounding: Fields): Evidence[] {
  const chunks = list(grounding.groundingChunks);
  return list(grounding.groundingSupports).map(fields).flatMap((support) => {
    const segment = fields(support.segment);
    if ((segment.partIndex ?? 0) !== partIndex) return [];
    const range = byteRange(bytes, segment.startIndex ?? 0, segment.endIndex);
    if (!range) return [];
    if (segment.text !== undefined && segment.text !== bytes.toString("utf8", range.start, range.end)) return [];

    const sources = list(support.groundingChunkIndices).flatMap((index) => {
      if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0 || index >= chunks.length) return [];
      const web = fields(fields(chunks[index]).web);
      const citation = source(web.uri, web.title);
      return citation ? [citation] : [];
    });
    return sources.length ? [{ ...range, sources }] : [];
  });
}

function groundedText(providerResponse: Fields): { text: string; evidence: Evidence[] }[] {
  let remainingBytes = MAX_TEXT_BYTES;
  const boundedBytes = (text: string) => {
    if (text.length > remainingBytes) return undefined;
    const length = Buffer.byteLength(text);
    if (length > remainingBytes) return undefined;
    remainingBytes -= length;
    return Buffer.from(text);
  };

  if (Array.isArray(providerResponse.steps)) {
    return list(providerResponse.steps).map(fields).flatMap((step) => {
      if (step.type !== "model_output") return [];
      return list(step.content).map(fields).flatMap(({ type, text, annotations }) => {
        if (type !== "text" || typeof text !== "string") return [];
        const bytes = boundedBytes(text);
        return bytes ? [{ text, evidence: interactionEvidence(bytes, annotations) }] : [];
      });
    });
  }

  const candidate = fields(list(providerResponse.candidates)[0]);
  const grounding = fields(candidate.groundingMetadata);
  return list(fields(candidate.content).parts).map(fields).flatMap(({ text, thought }, index) => {
    if (typeof text !== "string" || thought === true) return [];
    const bytes = boundedBytes(text);
    return bytes ? [{ text, evidence: contentEvidence(bytes, index, grounding) }] : [];
  });
}

const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });

function claimSpans(text: string, requested: ReadonlySet<string>): (Range & { claim: string })[] {
  const spans: (Range & { claim: string })[] = [];
  let measuredIndex = 0;
  let measuredBytes = 0;
  const offset = (index: number) => {
    measuredBytes += Buffer.byteLength(text.slice(measuredIndex, index));
    measuredIndex = index;
    return measuredBytes;
  };
  const matchSpan = (value: string, start: number, end: number) => {
    const claim = value.trim();
    if (!requested.has(claim)) return;
    spans.push({
      claim,
      start: offset(start),
      end: offset(end),
    });
  };

  // The provider annotates serialized model text, so JSON escaping affects byte offsets.
  for (const token of text.matchAll(/"(?:[^"\\]|\\[\s\S])*"/g)) {
    try {
      const start = token.index;
      matchSpan(JSON.parse(token[0]) as string, start + 1, start + token[0].length - 1);
    } catch {
      // Skip a token that isn't a complete JSON string.
    }
  }

  measuredIndex = 0;
  measuredBytes = 0;
  for (const { segment, index } of sentences.segment(text)) {
    const leadingWhitespace = segment.length - segment.trimStart().length;
    matchSpan(segment, index + leadingWhitespace, index + segment.trimEnd().length);
  }
  return spans;
}

/** Only claims covered in full by the provider's citation spans receive sources. */
export function resolveGroundedClaims(claims: string[], providerResponse: unknown): GroundedClaim[] {
  const requested = new Set(claims.slice(0, MAX_METADATA_ITEMS).map((claim) => claim.trim()).filter(Boolean));
  const sourcesByClaim = new Map<string, Map<string, Source>>();
  for (const { text, evidence } of groundedText(fields(providerResponse))) {
    if (evidence.length === 0) continue;
    for (const span of claimSpans(text, requested)) {
      for (const citation of evidence) {
        if (citation.start > span.start || citation.end < span.end) continue;
        const sources = sourcesByClaim.get(span.claim) ?? new Map<string, Source>();
        for (const item of citation.sources) {
          if (sources.size === MAX_SOURCES_PER_CLAIM) break;
          sources.set(item.url, item);
        }
        sourcesByClaim.set(span.claim, sources);
      }
    }
  }
  return [...requested].flatMap((claim) => {
    const sources = sourcesByClaim.get(claim);
    return sources ? [{ claim, sources: [...sources.values()] }] : [];
  });
}
