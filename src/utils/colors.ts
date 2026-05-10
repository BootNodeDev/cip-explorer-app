// Group → CSS-token color lookup. Tokens defined in styles/base.css.

const PALETTE_SIZE = 12;
const FALLBACK_VAR = "--c-other";

const NAMED_GROUP_VAR: Record<string, string> = {
  Daml: "--c-standards",
  Splice: "--c-governance",
  Tokenomics: "--c-tokenomics",
  Governance: "--c-governance",
  "Standards Track": "--c-standards",
  Standards: "--c-standards",
  Process: "--c-process",
  Meta: "--c-meta",
  "Meta / Tokenomics": "--c-meta",
  Other: "--c-other",
};

function cssVar(varName: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
}

function hashString(input: string): number {
  const hash = [...input].reduce(
    (accumulator, character) =>
      (accumulator * 31 + character.charCodeAt(0)) | 0,
    0,
  );

  return Math.abs(hash);
}

function resolveGroupVar(groupName: string | null | undefined): string {
  if (!groupName) return FALLBACK_VAR;

  const curatedVar = NAMED_GROUP_VAR[groupName];
  if (curatedVar) return curatedVar;

  const paletteSlot = hashString(groupName) % PALETTE_SIZE;
  return `--palette-${paletteSlot + 1}`;
}

export function groupColor(groupName: string | null | undefined): string {
  return cssVar(resolveGroupVar(groupName));
}
