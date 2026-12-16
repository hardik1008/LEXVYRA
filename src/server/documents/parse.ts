import "server-only";

/**
 * Text extraction. Only formats we can read faithfully are parsed; everything
 * else is reported as UNSUPPORTED rather than guessed at. There is no OCR, so
 * a scanned PDF with no text layer is UNSUPPORTED too.
 */

export const PARSER_VERSION = "1";
export const MAX_EXTRACTED_CHARS = 2_000_000;
const PARSE_TIMEOUT_MS = 30_000;

export type ParseOutcome =
  | { status: "SUCCEEDED"; parser: string; pages: string[]; paged: boolean }
  | { status: "UNSUPPORTED"; parser: string; reason: string };

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("parse_timeout")), PARSE_TIMEOUT_MS);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

export function parserFor(mime: string): "pdf" | "docx" | "text" | null {
  const m = mime.split(";")[0].trim();
  if (m === "application/pdf") return "pdf";
  if (m === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "docx";
  if (m === "text/plain" || m === "text/markdown" || m === "text/csv") return "text";
  return null;
}

export async function parseDocument(bytes: Uint8Array, mime: string): Promise<ParseOutcome> {
  const kind = parserFor(mime);
  if (!kind) return { status: "UNSUPPORTED", parser: "none", reason: "Text extraction is not available for this file type yet." };

  if (kind === "text") {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { status: "SUCCEEDED", parser: "utf8", pages: [text], paged: false };
  }

  if (kind === "docx") {
    const mammoth = await import("mammoth");
    const r = await withTimeout(mammoth.extractRawText({ buffer: Buffer.from(bytes) }));
    return { status: "SUCCEEDED", parser: "mammoth", pages: [r.value], paged: false };
  }

  const { getDocumentProxy, extractText } = await import("unpdf");
  // Copy: pdf.js may transfer (detach) the buffer it is given.
  const pdf = await withTimeout(getDocumentProxy(new Uint8Array(bytes)));
  try {
    const { text } = await withTimeout(extractText(pdf, { mergePages: false }));
    if (text.every((t) => !t.trim())) {
      return { status: "UNSUPPORTED", parser: "unpdf", reason: "No text layer was found. This looks like a scanned document, and OCR is not configured." };
    }
    return { status: "SUCCEEDED", parser: "unpdf", pages: text, paged: true };
  } finally {
    await pdf.cleanup().catch(() => undefined);
  }
}
