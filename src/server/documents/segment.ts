/**
 * Pure text segmentation for the evidence engine. Turns extracted page text
 * into ordered passages (headings, numbered clauses, paragraphs) that can be
 * cited. Deterministic: the same input always yields the same passages, so a
 * citation (#P12) stays stable for a given extraction.
 */

export type PassageKind = "HEADING" | "CLAUSE" | "PARAGRAPH";
export type Passage = { page: number | null; kind: PassageKind; clauseRef: string | null; text: string };

/** Longest passage stored; longer blocks are split at sentence boundaries. */
export const MAX_PASSAGE_CHARS = 1800;

// "1." "1)" "12.3" "4.2.1." — numbered clause markers. Bare numbers ("10 days")
// are not clauses, so a single-level number needs a trailing "." or ")".
const CLAUSE_RE = /^(\d{1,3}(?:\.\d{1,3})+\.?|\d{1,3}[.)])\s+(?=\S)/;
const NAMED_HEADING_RE = /^(article|section|clause|schedule|annex|appendix|exhibit|part|chapter)\s+[\w.()-]+\b/i;

export function clauseRefOf(line: string): string | null {
  const m = CLAUSE_RE.exec(line);
  return m ? m[1].replace(/[.)]$/, "") : null;
}

const MINOR_WORDS = new Set(["a", "an", "and", "of", "the", "to", "for", "in", "on", "or", "by", "with", "&"]);

export function isHeading(line: string): boolean {
  const t = line.trim();
  if (t.length < 3 || t.length > 90 || /[.;:,]$/.test(t)) return false;
  const letters = t.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 3 && letters === letters.toUpperCase()) return true;
  if (NAMED_HEADING_RE.test(t) && t.split(/\s+/).length <= 10) return true;
  // "1. Definitions", "4.2 Limitation of Liability" — short numbered title in
  // title case. A wrapped clause line ("1.1 The Supplier shall provide") is not.
  const ref = clauseRefOf(t);
  if (ref === null) return false;
  const words = t.split(/\s+/).slice(1);
  return words.length > 0 && words.length <= 6 && words.every((w) => /^[^a-z]/.test(w) || MINOR_WORDS.has(w));
}

const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[ \t\u00a0]+/g, " ").trim();

function splitLong(text: string): string[] {
  if (text.length <= MAX_PASSAGE_CHARS) return [text];
  const sentences = text.match(/[^.!?]+(?:[.!?]+["')\]]*\s*|$)/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if ((cur + s).length > MAX_PASSAGE_CHARS && cur) { out.push(cur.trim()); cur = ""; }
    if (s.length > MAX_PASSAGE_CHARS) {
      for (let i = 0; i < s.length; i += MAX_PASSAGE_CHARS) out.push(s.slice(i, i + MAX_PASSAGE_CHARS).trim());
      continue;
    }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

/**
 * @param pages one string per page; `paged` false means page numbers are not
 *   meaningful (e.g. Word or plain text) and are stored as null.
 */
export function segment(pages: string[], paged: boolean): Passage[] {
  const out: Passage[] = [];
  pages.forEach((raw, i) => {
    const page = paged ? i + 1 : null;
    const lines = raw.replace(/\r\n?/g, "\n").split("\n").map(clean);
    let block: string[] = [];
    let ref: string | null = null;
    const flush = () => {
      const text = block.join(" ").trim();
      if (text) for (const part of splitLong(text)) out.push({ page, kind: ref ? "CLAUSE" : "PARAGRAPH", clauseRef: ref, text: part });
      block = [];
      ref = null;
    };
    for (const line of lines) {
      if (!line) { flush(); continue; }
      if (isHeading(line)) {
        flush();
        out.push({ page, kind: "HEADING", clauseRef: clauseRefOf(line), text: line });
        continue;
      }
      const r = clauseRefOf(line);
      if (r) { flush(); ref = r; }
      block.push(line);
    }
    flush();
  });
  return out;
}
