const limit = 10_000;
const interval = 100;

export function offsetAtPoint(point: number, width: number) {
  if (!Number.isFinite(point) || !Number.isFinite(width) || width <= 0) return;
  const ratio = Math.min(1, Math.max(0, point / width));
  return Math.round(2 * ratio * limit / interval) * interval - limit;
}

export function positionForOffset(offset: number) {
  return (Math.max(-limit, Math.min(offset, limit)) + limit) / (2 * limit);
}
