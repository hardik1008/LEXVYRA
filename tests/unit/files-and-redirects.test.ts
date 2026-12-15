import { describe, expect, it } from "vitest";
import { sanitizeFilename, validateFile } from "@/server/domain/file-validation";
import { safeNext } from "@/lib/safe-redirect";

const bytes = (s: string | number[]) => (typeof s === "string" ? new TextEncoder().encode(s) : new Uint8Array(s));

describe("validateFile", () => {
  it("accepts a PDF whose bytes match", () => {
    expect(validateFile("a.pdf", bytes("%PDF-1.7\n..."), 1e6)).toMatchObject({ ok: true, ext: "pdf" });
  });
  it("rejects disguised files, unknown types, empty and oversize files", () => {
    expect(validateFile("a.pdf", bytes("<html><script>"), 1e6).ok).toBe(false);
    expect(validateFile("a.exe", bytes([0x4d, 0x5a]), 1e6).ok).toBe(false);
    expect(validateFile("a.txt", bytes(""), 1e6).ok).toBe(false);
    expect(validateFile("a.txt", bytes("hello"), 3).ok).toBe(false);
    expect(validateFile("a.txt", bytes([0x68, 0x00, 0x69]), 1e6).ok).toBe(false);
  });
  it("sanitises path components and control characters", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("C:\\x\\re\"port<1>.pdf")).toBe("re_port_1_.pdf");
  });
});

describe("safeNext", () => {
  it("allows same-origin paths only", () => {
    expect(safeNext("/matters/1")).toBe("/matters/1");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "/a\r\nSet-Cookie: x"]) expect(safeNext(bad)).toBe("/home");
    expect(safeNext(null)).toBe("/home");
  });
});
