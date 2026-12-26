export function readingLine(value: unknown) {
  if (typeof value !== "string" || !/^(0|[1-9]\d{0,2})$/.test(value)) return undefined;
  const index = Number(value);
  return index < 300 ? index : undefined;
}
