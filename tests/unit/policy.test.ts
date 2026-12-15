import { describe, expect, it } from "vitest";
import {
  CLASSIFICATIONS, ROLES, canAssignRole, canEditMatter, canManageMatterParticipants, canReadDocument, canReadMatter, hasPermission, type Role,
} from "@/server/permissions/policy";

const actor = (role: Role, userId = "u-actor") => ({ userId, role });
const matter = (classification: (typeof CLASSIFICATIONS)[number], participation: Parameters<typeof canReadMatter>[1]["participation"] = null) =>
  ({ classification, createdBy: "u-other", participation });

describe("matter access", () => {
  it("never grants OWNER or ADMIN implicit access to RESTRICTED matters", () => {
    for (const role of ["OWNER", "ADMIN"] as const) expect(canReadMatter(actor(role), matter("RESTRICTED"))).toBe(false);
  });
  it("lets only legal readers see CONFIDENTIAL matters organisation-wide", () => {
    const readers = ROLES.filter((r) => canReadMatter(actor(r), matter("CONFIDENTIAL")));
    expect(readers.sort()).toEqual(["LAWYER", "LEGAL_ADMIN"]);
  });
  it("grants participants access to RESTRICTED matters until their access expires", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    const live = { role: "CONTRIBUTOR" as const, accessExpiresAt: new Date("2026-07-01T00:00:00Z") };
    const expired = { role: "CONTRIBUTOR" as const, accessExpiresAt: new Date("2026-05-01T00:00:00Z") };
    expect(canReadMatter(actor("MEMBER"), matter("RESTRICTED", live), now)).toBe(true);
    expect(canReadMatter(actor("MEMBER"), matter("RESTRICTED", expired), now)).toBe(false);
  });
  it("limits external counsel to matters they participate in, whatever the classification", () => {
    expect(canReadMatter(actor("EXTERNAL_COUNSEL"), matter("PUBLIC"))).toBe(false);
    expect(canReadMatter(actor("EXTERNAL_COUNSEL"), matter("RESTRICTED", { role: "EXTERNAL", accessExpiresAt: null }))).toBe(true);
  });
  it("requires LEAD or CONTRIBUTOR participation to edit, and LEAD to manage participants", () => {
    expect(canEditMatter(actor("OWNER"), matter("INTERNAL"))).toBe(false);
    expect(canEditMatter(actor("LAWYER"), matter("INTERNAL", { role: "OBSERVER", accessExpiresAt: null }))).toBe(false);
    expect(canEditMatter(actor("LAWYER"), matter("INTERNAL", { role: "CONTRIBUTOR", accessExpiresAt: null }))).toBe(true);
    expect(canManageMatterParticipants(actor("LAWYER"), matter("INTERNAL", { role: "CONTRIBUTOR", accessExpiresAt: null }))).toBe(false);
    expect(canManageMatterParticipants(actor("LAWYER"), matter("INTERNAL", { role: "LEAD", accessExpiresAt: null }))).toBe(true);
  });
});

describe("document access", () => {
  const doc = (classification: (typeof CLASSIFICATIONS)[number], grant: Parameters<typeof canReadDocument>[1]["grant"] = null) =>
    ({ classification, createdBy: "u-other", grant });
  it("denies RESTRICTED documents to everyone except creator and grantees", () => {
    for (const role of ROLES) expect(canReadDocument(actor(role), doc("RESTRICTED"))).toBe(false);
    expect(canReadDocument({ userId: "u-other", role: "MEMBER" }, doc("RESTRICTED"))).toBe(true);
    expect(canReadDocument(actor("MEMBER"), doc("RESTRICTED", { access: "READ", expiresAt: null }))).toBe(true);
  });
  it("ignores expired grants", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    expect(canReadDocument(actor("EXTERNAL_COUNSEL"), doc("INTERNAL", { access: "READ", expiresAt: new Date("2026-05-31T00:00:00Z") }), now)).toBe(false);
  });
});

describe("role administration", () => {
  it("only lets owners grant the OWNER role", () => {
    expect(canAssignRole("OWNER", "OWNER")).toBe(true);
    expect(canAssignRole("ADMIN", "OWNER")).toBe(false);
    expect(canAssignRole("ADMIN", "LAWYER")).toBe(true);
    expect(canAssignRole("LAWYER", "MEMBER")).toBe(false);
  });
  it("gives external counsel no organisation-wide permissions", () => {
    for (const p of ["company.read", "memory.read", "vyra.use", "members.read", "audit.read", "obligations.read"] as const) {
      expect(hasPermission("EXTERNAL_COUNSEL", p)).toBe(false);
    }
  });
  it("keeps the audit log away from non-administrative roles", () => {
    expect(ROLES.filter((r) => hasPermission(r, "audit.read")).sort()).toEqual(["ADMIN", "LEGAL_ADMIN", "OWNER"]);
  });
});
