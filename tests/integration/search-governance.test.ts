import { beforeAll, describe, expect, it } from "vitest";
import { createEntity, entitySchema, ENTITY_TYPES } from "@/server/domain/company";
import { uploadDocument, uploadMetaSchema } from "@/server/domain/documents";
import { extractVersion } from "@/server/domain/evidence";
import { addGovernanceRecord, addOfficer, getGovernance, governanceSchema, officerSchema } from "@/server/domain/governance";
import { createMatter, createMatterSchema, type OrgActor } from "@/server/domain/matters";
import { searchAll } from "@/server/domain/search";
import { addMember, as, makeOrg, makeUser } from "./helpers";

let owner: OrgActor, lawyer: OrgActor, member: OrgActor, outsider: OrgActor;
const tag = `quasar${Date.now()}`;

beforeAll(async () => {
  const o = await makeUser("sg-owner"), l = await makeUser("sg-lawyer"), m = await makeUser("sg-member"), x = await makeUser("sg-x");
  const org = await makeOrg(o, "Search Org");
  owner = { userId: o, orgId: org, role: "OWNER" };
  lawyer = await addMember(org, l, "LAWYER");
  member = await addMember(org, m, "MEMBER");
  outsider = { userId: x, orgId: await makeOrg(x, "Elsewhere"), role: "OWNER" };
});

describe("global search", () => {
  it("finds only what each person could open directly", async () => {
    await as(lawyer, (tx) => createMatter(tx, lawyer, createMatterSchema.parse({ title: `${tag} open dispute`, matterType: "Commercial contract", classification: "INTERNAL" })));
    await as(lawyer, (tx) => createMatter(tx, lawyer, createMatterSchema.parse({ title: `${tag} secret dispute`, matterType: "Commercial contract", classification: "RESTRICTED" })));
    const up = await uploadDocument(lawyer, { name: "s.txt", bytes: new TextEncoder().encode(`The ${tag} warranty lasts one year.`) }, uploadMetaSchema.parse({ documentType: "Contract", classification: "RESTRICTED" }));
    await extractVersion(lawyer, up.documentId, up.versionId);

    const mine = await as(lawyer, (tx) => searchAll(tx, lawyer, tag));
    expect(mine.matters).toHaveLength(2);
    expect(mine.passages.map((p) => p.documentId)).toContain(up.documentId);

    const ownerView = await as(owner, (tx) => searchAll(tx, owner, tag));
    expect(ownerView.matters.map((m) => m.title)).toEqual([`${tag} open dispute`]);
    expect(ownerView.passages).toHaveLength(0);
    expect(ownerView.documents).toHaveLength(0);

    const outside = await as(outsider, (tx) => searchAll(tx, outsider, tag));
    expect(outside.matters.length + outside.passages.length + outside.documents.length).toBe(0);
  });

  it("treats LIKE wildcards in the query literally", async () => {
    const r = await as(lawyer, (tx) => searchAll(tx, lawyer, "%%"));
    expect(r.matters).toHaveLength(0);
  });
});

describe("entity governance", () => {
  it("records officers and minutes, and hides linked documents the viewer cannot read", async () => {
    const e = await as(owner, (tx) => createEntity(tx, owner, entitySchema.parse({ legalName: `${tag} Holdings Ltd`, entityType: ENTITY_TYPES[0], jurisdictionCode: "GB" })));
    const entityId = (e as { id: string }).id;
    await as(owner, (tx) => addOfficer(tx, owner, officerSchema.parse({ entityId, personName: "A. Director", role: "DIRECTOR", appointedOn: "2024-01-01" })));
    const minutes = await uploadDocument(lawyer, { name: "minutes.txt", bytes: new TextEncoder().encode("Board minutes") }, uploadMetaSchema.parse({ documentType: "Board / corporate record", classification: "RESTRICTED" }));
    await as(lawyer, (tx) => addGovernanceRecord(tx, lawyer, governanceSchema.parse({ entityId, kind: "BOARD_MEETING", title: "Approve accounts", heldOn: "2026-03-01", documentId: minutes.documentId })));
    // The owner cannot link a restricted document they cannot read.
    await expect(as(owner, (tx) => addGovernanceRecord(tx, owner, governanceSchema.parse({ entityId, kind: "OTHER", title: "Try link", heldOn: "2026-03-02", documentId: minutes.documentId })))).rejects.toThrow();
    // Members can read governance but not change it.
    await expect(as(member, (tx) => addOfficer(tx, member, officerSchema.parse({ entityId, personName: "B", role: "SECRETARY" })))).rejects.toThrow();

    const forLawyer = await as(lawyer, (tx) => getGovernance(tx, lawyer, entityId));
    expect(forLawyer.records[0].document).toMatchObject({ id: minutes.documentId });
    const forMember = await as(member, (tx) => getGovernance(tx, member, entityId));
    expect(forMember.officers).toHaveLength(1);
    expect(forMember.records[0].document).toEqual({ id: null, title: null });
    await expect(as(outsider, (tx) => getGovernance(tx, outsider, entityId))).rejects.toThrow();
  });
});
