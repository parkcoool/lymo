export function orderIndexedValues<T>(
  items: { index: number; text: T }[] | null | undefined,
  size: number
): T[] | null {
  if (items?.length !== size) return null;

  const result = new Array<T>(size);
  const seen = new Set<number>();
  for (const { index, text } of items) {
    if (!Number.isInteger(index) || index < 0 || index >= size || seen.has(index)) return null;
    seen.add(index);
    result[index] = text;
  }
  return result;
}

export function validSectionBreaks(indices: number[], lineCount: number) {
  return (
    (lineCount < 4 || indices.length > 0) &&
    indices.every((index, position) =>
      Number.isInteger(index) &&
      index >= 0 &&
      index < lineCount - 1 &&
      (position === 0 || index > indices[position - 1])
    )
  );
}
