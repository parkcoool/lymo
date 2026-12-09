const MAX_MODEL_JSON_BYTES = 192_000;

interface ArraySchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

export function parseModelJson(text: string): unknown {
  if (text.length > MAX_MODEL_JSON_BYTES || Buffer.byteLength(text) > MAX_MODEL_JSON_BYTES) {
    return null;
  }

  let json = text.trim();
  if (json.startsWith("```") && json.endsWith("```")) {
    const afterFence = json.indexOf("\n");
    if (afterFence < 0) return null;
    json = json.slice(afterFence + 1, -3);
  }
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return null;
  }
}

export function parseModelArray<T>(text: string, maxItems: number, schema: ArraySchema<T>) {
  const value = parseModelJson(text);
  if (!Array.isArray(value) || value.length > Math.min(maxItems, 600)) return null;

  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
