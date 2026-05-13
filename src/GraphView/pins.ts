export interface PinnedPosition {
  x: number;
  y: number;
}

export type PinnedPositions = Map<number, PinnedPosition>;

function isFinitePoint(value: unknown): value is PinnedPosition {
  if (value === null || typeof value !== "object") return false;
  const point = value as Record<string, unknown>;
  return (
    typeof point.x === "number" &&
    Number.isFinite(point.x) &&
    typeof point.y === "number" &&
    Number.isFinite(point.y)
  );
}

export function loadPinned(key: string): PinnedPositions {
  const pins: PinnedPositions = new Map();

  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(key);
  } catch (_e) {
    return pins;
  }
  if (!raw) return pins;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (_e) {
    return pins;
  }
  if (!Array.isArray(parsed)) return pins;

  for (const entry of parsed) {
    if (!Array.isArray(entry) || entry.length !== 2) continue;
    const [id, point] = entry;
    if (typeof id !== "number" || !Number.isInteger(id)) continue;
    if (!isFinitePoint(point)) continue;
    pins.set(id, { x: point.x, y: point.y });
  }

  return pins;
}

export function savePinned(key: string, pins: PinnedPositions): void {
  try {
    if (pins.size === 0) {
      sessionStorage.removeItem(key);
      return;
    }
    sessionStorage.setItem(key, JSON.stringify(Array.from(pins.entries())));
  } catch (_e) {
    // quota or unavailable storage — pins stay in-memory for this session
  }
}
