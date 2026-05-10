#!/usr/bin/env node
// One-shot extractor for legacy PDF-stub CIPs.
//
// The pre-front-matter Canton CIPs (cip-0001…cip-0042 mostly) ship as a
// short markdown stub linking to a PDF that holds the actual proposal
// text. Their .md files have full structured front-matter — only the
// *body* prose is missing. This script fetches the primary PDF for each
// such CIP, runs pdf-parse, and writes the extracted text to
// src/data/legacy-bodies.json keyed by CIP number.
//
// At runtime, fetcher.ts appends this text to the stub markdown before
// parsing, so the detail panel renders the full body and extractRefs can
// detect cross-CIP prose mentions inside the legacy proposals.
//
// Usage:  pnpm extract:legacy
// Output: src/data/legacy-bodies.json (commit it)

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFParse } from "pdf-parse";

const REPO = "canton-foundation/cips";
const RAW_BASE = `https://raw.githubusercontent.com/${REPO}/main`;
const API_BASE = `https://api.github.com/repos/${REPO}`;

// A markdown body shorter than this is treated as a stub. The actual
// stubs are 159–505 bytes; setting the bar at 600 leaves headroom.
const STUB_BYTES = 600;

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "src", "data");
const outFile = join(outDir, "legacy-bodies.json");

// Identify the "vote tally" PDFs so we don't extract them as the
// proposal body. Canton uses a few naming patterns: votes:%20cip-NNNN.pdf,
// votes-NNNN.pdf, "vote" anywhere in the filename.
function isVotePdf(name) {
  return /vote/i.test(name);
}

// One recursive trees call returns every file + size + sha in the corpus.
// Per-CIP `/contents/{path}` calls were burning the anonymous rate limit
// (60 req/h) on directories we'd skip anyway; this gets the same data
// in 1 request total. The blob SHA is also returned, which we use to
// dedupe bundled PDFs (the same proposal physically duplicated across
// each member CIP's directory — same SHA, different path).
async function listStubCips() {
  const res = await fetch(`${API_BASE}/git/trees/main?recursive=1`);
  if (!res.ok) {
    throw new Error(`GitHub trees API: ${res.status} ${res.statusText}`);
  }
  const tree = await res.json();
  const byDir = new Map();
  for (const entry of tree.tree) {
    if (entry.type !== "blob") continue;
    const m = entry.path.match(/^(cip-\d{4})\/(.+)$/);
    if (!m) continue;
    const dir = m[1];
    const name = m[2];
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push({
      name,
      size: entry.size ?? 0,
      sha: entry.sha,
    });
  }
  const stubs = [];
  for (const [dir, files] of byDir) {
    const num = parseInt(dir.slice(4), 10);
    const md = files.find((f) => f.name.endsWith(".md"));
    if (!md || md.size > STUB_BYTES) continue;
    const pdf = files.find(
      (f) => f.name.toLowerCase().endsWith(".pdf") && !isVotePdf(f.name),
    );
    if (!pdf) continue;
    stubs.push({ path: dir, num, pdfFile: pdf.name, sha: pdf.sha });
  }
  stubs.sort((a, b) => a.num - b.num);
  return stubs;
}

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  return Buffer.from(buf);
}

// Section names Canton uses in CIP proposals. When a paragraph consists
// of just one of these on its own line, elevate it to a markdown H2 so
// the detail panel renders proper section headings. Order matters when
// names are prefixes of others — longer phrases first so "Reference
// Implementation" doesn't get partially matched as "Reference".
const SECTION_HEADINGS = [
  "Reference Implementation",
  "Backwards Compatibility",
  "Security Considerations",
  "Proposed Changes",
  "Voting Process",
  "Abstract",
  "Summary",
  "Motivation",
  "Rationale",
  "Specification",
  "Definitions",
  "Background",
  "Description",
  "Goals",
  "Process",
  "Notes",
  "Implementation",
  "References",
  "Conclusion",
  "Vote",
  "Voting",
  "Approval",
];

// Convert pdf-parse output to something close to the structured-CIP markdown.
// Strips page markers, normalises Unicode bullets to markdown `-`, isolates
// section headings as their own paragraphs, reflows hard-wrapped lines, and
// elevates section names to ## headings.
function formatPdfText(raw) {
  let s = raw.replace(/\r\n/g, "\n");

  // 1. Strip page-of-N markers in their common shapes:
  //    "-- 1 of 7 --", "— 1 of 7 —", "Page 3", "1 / 7"
  s = s.replace(/^[ \t]*[-—–]+[ \t]*\d+[ \t]*of[ \t]*\d+[ \t]*[-—–]+[ \t]*$/gim, "");
  s = s.replace(/^[ \t]*page[ \t]+\d+(?:[ \t]*of[ \t]*\d+)?[ \t]*$/gim, "");
  s = s.replace(/^[ \t]*\d+[ \t]*\/[ \t]*\d+[ \t]*$/gm, "");

  // 2. Strip quasi-title lines like "CIP 0001 :". The detail panel already
  //    shows the CIP number, so a duplicate header inside the body is noise.
  //    Done BEFORE reflow so the empty line becomes a paragraph break.
  s = s.replace(/^[ \t]*CIP[ \t]+\d{1,4}[ \t]*:?[ \t]*$/gim, "");

  // 3. Section headings on their own line — surround with paragraph breaks
  //    so reflow doesn't merge them into the next bullet/paragraph. The
  //    actual ## conversion runs after reflow (step 6).
  const sectionAlt = SECTION_HEADINGS.map((h) => h.replace(/\s+/g, "[ \t]+")).join(
    "|",
  );
  const sectionLineRe = new RegExp(
    `^[ \t]*(?:${sectionAlt})[ \t:]*$`,
    "gim",
  );
  s = s.replace(sectionLineRe, "\n\n$&\n\n");

  // 4. Normalise Unicode bullet characters to markdown `- `.
  //    Common offenders from PDF text layers: ●○•·◦▪◾⦁
  s = s.replace(/^[ \t]*[●○•·◦▪◾⦁][ \t]+/gm, "- ");

  // 3. Reflow paragraphs. PDF text layers wrap every visual line, so
  //    \n inside a block is a soft wrap (collapse to space) while \n\n
  //    is a real boundary (preserve). Bullet and numbered list lines
  //    inside a block force a line break — important when prose and
  //    bullets are mixed, which is the common case in CIP proposals.
  const isBulletLine = (line) => /^(?:-[ \t]|\d+[.)][ \t])/.test(line);
  const reflowBlock = (block) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return "";
    const out = [];
    let prose = "";
    let lastWasBullet = false;
    const flushProse = () => {
      if (prose) {
        out.push(prose);
        prose = "";
      }
    };
    for (const line of lines) {
      if (isBulletLine(line)) {
        flushProse();
        out.push(line);
        lastWasBullet = true;
      } else if (lastWasBullet) {
        // Soft-wrap inside a bullet item: merge into the previous bullet
        // so the item stays on a single line.
        out[out.length - 1] = `${out[out.length - 1]} ${line}`;
      } else {
        prose = prose ? `${prose} ${line}` : line;
      }
    }
    flushProse();
    return out.join("\n");
  };
  s = s
    .split(/\n{2,}/)
    .map(reflowBlock)
    .filter(Boolean)
    .join("\n\n");

  // 6. Elevate now-isolated section names to ## headings. Each section name
  //    sits on its own line because step 3 surrounded it with paragraph breaks.
  for (const h of SECTION_HEADINGS) {
    s = s.replace(
      new RegExp(`^${h.replace(/\s+/g, "[ \t]+")}[ \t:]*$`, "gim"),
      `## ${h}`,
    );
  }

  // 7. Collapse stray whitespace: runs of spaces, trailing spaces on lines,
  //    and three+ blank lines that creep in after stripping page markers.
  s = s.replace(/[ \t]{2,}/g, " ");
  s = s.replace(/[ \t]+\n/g, "\n");
  s = s.replace(/\n{3,}/g, "\n\n");

  return s.trim();
}

async function extractPdf(pdfPath) {
  const url = `${RAW_BASE}/${pdfPath.split("/").map(encodeURIComponent).join("/")}`;
  const bytes = await fetchBytes(url);
  const parser = new PDFParse({ data: bytes });
  let textResult;
  try {
    textResult = await parser.getText();
  } finally {
    await parser.destroy();
  }
  const body = formatPdfText(textResult.text || "");
  if (body.length < 100) {
    throw new Error(`extracted text too short (${body.length}B)`);
  }
  return {
    body,
    pages: textResult.total ?? textResult.pages?.length ?? 0,
  };
}

async function main() {
  console.log("Listing corpus tree…");
  const stubs = await listStubCips();
  console.log(`Found ${stubs.length} stub CIPs`);

  // Dedupe by content SHA: bundled proposals are physically replicated
  // across each member CIP's directory (same blob, different path), and
  // we want one fetch + one body per unique content. The basename is
  // used as the JSON key for human readability; the SHA assertion guards
  // against the unlikely case of two distinct files sharing a name.
  const byPdfKey = new Map(); // basename -> { sha, paths: [string], cips: [num] }
  for (const s of stubs) {
    const key = s.pdfFile;
    const entry = byPdfKey.get(key);
    if (!entry) {
      byPdfKey.set(key, {
        sha: s.sha,
        canonicalPath: `${s.path}/${s.pdfFile}`,
        cips: [s.num],
      });
      continue;
    }
    if (entry.sha !== s.sha) {
      throw new Error(
        `PDF basename collision: ${key} appears with two different SHAs (${entry.sha} vs ${s.sha}). Dedupe key needs to change.`,
      );
    }
    entry.cips.push(s.num);
  }
  console.log(`${byPdfKey.size} unique PDFs to extract`);

  const pdfs = {};
  const stubsOut = {};
  let extracted = 0;
  let failed = 0;
  for (const [pdfKey, entry] of byPdfKey) {
    const cipNums = entry.cips.slice().sort((a, b) => a - b);
    try {
      const result = await extractPdf(entry.canonicalPath);
      pdfs[pdfKey] = {
        body: result.body,
        pages: result.pages,
      };
      for (const num of cipNums) {
        stubsOut[String(num)] = {
          pdf: pdfKey,
          bundle: cipNums.filter((n) => n !== num),
        };
      }
      extracted++;
      const label =
        cipNums.length === 1
          ? `cip-${String(cipNums[0]).padStart(4, "0")}`
          : `[${cipNums.map((n) => `cip-${String(n).padStart(4, "0")}`).join(", ")}]`;
      console.log(
        `  ${label}: ${result.pages}p, ${result.body.length} chars — ${pdfKey}`,
      );
    } catch (e) {
      console.log(`  ${pdfKey}: ERROR — ${e.message}`);
      failed++;
    }
  }

  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  const payload = {
    generatedAt: new Date().toISOString(),
    sourceRepo: REPO,
    pdfs,
    stubs: stubsOut,
  };
  writeFileSync(outFile, `${JSON.stringify(payload, null, 2)}\n`);

  const stubCount = Object.keys(stubsOut).length;
  console.log(
    `\nDone. ${extracted} unique PDFs extracted (covering ${stubCount} CIPs), ${failed} failed.`,
  );
  console.log(`Wrote ${outFile}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
