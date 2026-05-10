// Wraps `String.prototype.match` so callers ask for N capture groups and
// receive a tuple of N strings (or null on no match) — no per-group
// `m[i] !== undefined` ceremony at the call sites.

type Captures<N extends number> = N extends 1
  ? [string]
  : N extends 2
    ? [string, string]
    : N extends 3
      ? [string, string, string]
      : N extends 4
        ? [string, string, string, string]
        : string[];

export function captureGroups<N extends number>(
  pattern: RegExp,
  text: string,
  groupCount: N,
): Captures<N> | null {
  const match = text.match(pattern);
  if (!match) return null;

  return Array.from(
    { length: groupCount },
    (_, slot) => match[slot + 1] ?? "",
  ) as Captures<N>;
}
