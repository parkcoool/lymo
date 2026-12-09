const MAX_CALLABLE_FIELDS = 8;
const MAX_FIELD_LENGTH = 300;

export function isBoundedCallableData(data: unknown) {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return false;

  const record = data as Record<string, unknown>;
  let fields = 0;
  for (const key in record) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
    if (++fields > MAX_CALLABLE_FIELDS || key.length > 64) return false;

    const value = record[key];
    if (typeof value === "string" && value.length <= MAX_FIELD_LENGTH) continue;
    if (typeof value === "number" && Number.isFinite(value)) continue;
    if (typeof value === "boolean") continue;
    return false;
  }
  return true;
}
