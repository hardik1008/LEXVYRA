/**
 * Upload validation: extension allowlist + magic-byte sniffing. The browser's
 * declared MIME type is never trusted. No malware scanner is integrated yet;
 * see docs/KNOWN_LIMITATIONS.md.
 */
export const ALLOWED = {
  pdf: { mime: "application/pdf", kind: "pdf" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "zip" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "zip" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", kind: "zip" },
  odt: { mime: "application/vnd.oasis.opendocument.text", kind: "zip" },
  doc: { mime: "application/msword", kind: "ole" },
  txt: { mime: "text/plain; charset=utf-8", kind: "text" },
  md: { mime: "text/markdown; charset=utf-8", kind: "text" },
  csv: { mime: "text/csv; charset=utf-8", kind: "text" },
  rtf: { mime: "application/rtf", kind: "rtf" },
  png: { mime: "image/png", kind: "png" },
  jpg: { mime: "image/jpeg", kind: "jpeg" },
  jpeg: { mime: "image/jpeg", kind: "jpeg" },
} as const;
export type Ext = keyof typeof ALLOWED;

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);

export function extensionOf(filename: string): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(filename);
  return m ? m[1].toLowerCase() : "";
}

export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = base.normalize("NFC").replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "_").trim();
  return (cleaned || "file").slice(0, 200);
}

export type ValidationResult = { ok: true; ext: Ext; mime: string } | { ok: false; reason: string };

export function validateFile(filename: string, bytes: Uint8Array, maxBytes: number): ValidationResult {
  if (bytes.byteLength === 0) return { ok: false, reason: "The file is empty." };
  if (bytes.byteLength > maxBytes) return { ok: false, reason: `The file exceeds the ${Math.round(maxBytes / 1024 / 1024)} MB limit.` };
  const ext = extensionOf(filename);
  if (!(ext in ALLOWED)) return { ok: false, reason: "This file type is not supported. Upload PDF, Word, Excel, PowerPoint, text, RTF or image files." };
  const spec = ALLOWED[ext as Ext];
  let match = false;
  switch (spec.kind) {
    case "pdf": match = startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]); break;
    case "zip": match = startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]); break;
    case "ole": match = startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); break;
    case "rtf": match = startsWith(bytes, [0x7b, 0x5c, 0x72, 0x74, 0x66]); break;
    case "png": match = startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); break;
    case "jpeg": match = startsWith(bytes, [0xff, 0xd8, 0xff]); break;
    case "text": {
      if (bytes.includes(0)) break;
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        match = true;
      } catch {
        match = false;
      }
      break;
    }
  }
  if (!match) return { ok: false, reason: "The file contents do not match its extension." };
  return { ok: true, ext: ext as Ext, mime: spec.mime };
}
