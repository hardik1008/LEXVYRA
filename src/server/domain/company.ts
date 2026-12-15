import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { companyProfiles, corporateEntities, entityRelationships, jurisdictions, organizations } from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { AuthorizationError, hasPermission } from "@/server/permissions/policy";
import type { OrgActor } from "./matters";
import { isValidTimeZone } from "./organizations";

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

export const profileSchema = z.object({
  legalName: opt(200),
  tradingName: opt(200),
  registrationNumber: opt(100),
  headquartersJurisdiction: opt(10),
  industry: opt(120),
  website: z.string().trim().max(300).optional().transform((v) => v || null)
    .refine((v) => !v || /^https?:\/\/[^\s]+$/i.test(v), "Use a full URL starting with https://"),
  description: opt(2000),
  fiscalYearEndMonth: z.union([z.literal(""), z.coerce.number().int().min(1).max(12)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  version: z.coerce.number().int().positive(),
});

export async function getCompanyProfile(tx: Tx, a: OrgActor) {
  const [p] = await tx.select().from(companyProfiles).where(eq(companyProfiles.orgId, a.orgId));
  return p ?? null;
}

export async function updateCompanyProfile(tx: Tx, a: OrgActor, input: z.infer<typeof profileSchema>) {
  if (!hasPermission(a.role, "company.manage")) throw new AuthorizationError();
  if (input.headquartersJurisdiction) await assertJurisdiction(tx, input.headquartersJurisdiction);
  const { version, ...rest } = input;
  const res = await tx.update(companyProfiles)
    .set({ ...rest, version: sql`${companyProfiles.version} + 1`, updatedBy: a.userId, updatedAt: new Date() })
    .where(and(eq(companyProfiles.orgId, a.orgId), eq(companyProfiles.version, version)))
    .returning({ v: companyProfiles.version });
  if (res.length === 0) throw new UserError("The profile was updated by someone else. Refresh and try again.");
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "company.update", resourceType: "company_profile", resourceId: a.orgId });
}

export const orgSettingsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  defaultTimezone: z.string().refine(isValidTimeZone, "Choose a valid time zone."),
  defaultCurrency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a three-letter ISO 4217 code."),
  dataRegion: opt(60),
});

export async function updateOrgSettings(tx: Tx, a: OrgActor, input: z.infer<typeof orgSettingsSchema>) {
  if (!hasPermission(a.role, "org.manage")) throw new AuthorizationError();
  await tx.update(organizations).set({ ...input, updatedAt: new Date() }).where(eq(organizations.id, a.orgId));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "organization.update", resourceType: "organization", resourceId: a.orgId });
}

export async function assertJurisdiction(tx: Tx, code: string) {
  const [j] = await tx.select({ code: jurisdictions.code }).from(jurisdictions).where(eq(jurisdictions.code, code));
  if (!j) throw new UserError("Unknown jurisdiction.");
}

export async function listJurisdictions(tx: Tx) {
  return tx.select({ code: jurisdictions.code, name: jurisdictions.name, level: jurisdictions.level }).from(jurisdictions).orderBy(asc(jurisdictions.name));
}

export const ENTITY_TYPES = [
  "Private limited company", "Public limited company", "Limited liability company (LLC)", "Corporation", "Limited liability partnership",
  "Partnership", "Branch / representative office", "Trust", "Foundation", "Non-profit", "Other",
] as const;

export const entitySchema = z.object({
  legalName: z.string().trim().min(2).max(200),
  entityType: z.enum(ENTITY_TYPES),
  jurisdictionCode: z.string().trim().min(2).max(10),
  registrationNumber: opt(100),
  taxIdentifier: opt(100),
  status: z.enum(["ACTIVE", "DORMANT", "IN_LIQUIDATION", "DISSOLVED"]).default("ACTIVE"),
  incorporationDate: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).optional().transform((v) => v || null),
  registeredAddress: opt(500),
  isPrimary: z.enum(["on", ""]).optional().transform((v) => v === "on"),
});

export async function createEntity(tx: Tx, a: OrgActor, input: z.infer<typeof entitySchema>) {
  if (!hasPermission(a.role, "entities.manage")) throw new AuthorizationError();
  await assertJurisdiction(tx, input.jurisdictionCode);
  if (input.incorporationDate && input.incorporationDate > new Date().toISOString().slice(0, 10)) throw new UserError("Incorporation date cannot be in the future.");
  if (input.isPrimary) await tx.update(corporateEntities).set({ isPrimary: false }).where(eq(corporateEntities.orgId, a.orgId));
  const [e] = await tx.insert(corporateEntities).values({ orgId: a.orgId, createdBy: a.userId, ...input }).returning({ id: corporateEntities.id });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "entity.create", resourceType: "corporate_entity", resourceId: e.id });
  return e;
}

export async function updateEntity(tx: Tx, a: OrgActor, id: string, input: z.infer<typeof entitySchema>) {
  if (!hasPermission(a.role, "entities.manage")) throw new AuthorizationError();
  await assertJurisdiction(tx, input.jurisdictionCode);
  if (input.isPrimary) await tx.update(corporateEntities).set({ isPrimary: false }).where(and(eq(corporateEntities.orgId, a.orgId), sql`${corporateEntities.id} <> ${id}`));
  const res = await tx.update(corporateEntities).set({ ...input, updatedAt: new Date() })
    .where(and(eq(corporateEntities.id, id), eq(corporateEntities.orgId, a.orgId))).returning({ id: corporateEntities.id });
  if (!res.length) throw new UserError("Entity not found.");
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "entity.update", resourceType: "corporate_entity", resourceId: id });
}

export async function listEntities(tx: Tx, a: OrgActor) {
  return tx.select({
      id: corporateEntities.id, legalName: corporateEntities.legalName, entityType: corporateEntities.entityType,
      jurisdictionCode: corporateEntities.jurisdictionCode, jurisdictionName: jurisdictions.name, status: corporateEntities.status,
      registrationNumber: corporateEntities.registrationNumber, isPrimary: corporateEntities.isPrimary, incorporationDate: corporateEntities.incorporationDate,
    })
    .from(corporateEntities).leftJoin(jurisdictions, eq(jurisdictions.code, corporateEntities.jurisdictionCode))
    .where(eq(corporateEntities.orgId, a.orgId))
    .orderBy(sql`${corporateEntities.isPrimary} desc`, asc(corporateEntities.legalName));
}

export async function getEntity(tx: Tx, a: OrgActor, id: string) {
  if (!z.string().uuid().safeParse(id).success) return null;
  const [e] = await tx.select().from(corporateEntities).where(and(eq(corporateEntities.id, id), eq(corporateEntities.orgId, a.orgId)));
  if (!e) return null;
  const parent = alias(corporateEntities, "parent");
  const child = alias(corporateEntities, "child");
  const rels = await tx.select({
      id: entityRelationships.id, type: entityRelationships.relationshipType, pct: entityRelationships.ownershipPercentage,
      parentId: parent.id, parentName: parent.legalName, childId: child.id, childName: child.legalName,
    })
    .from(entityRelationships)
    .innerJoin(parent, eq(parent.id, entityRelationships.parentEntityId))
    .innerJoin(child, eq(child.id, entityRelationships.childEntityId))
    .where(and(eq(entityRelationships.orgId, a.orgId), sql`(${entityRelationships.parentEntityId} = ${id} or ${entityRelationships.childEntityId} = ${id})`));
  return { entity: e, relationships: rels };
}

export const relationshipSchema = z.object({
  parentEntityId: z.string().uuid(),
  childEntityId: z.string().uuid(),
  relationshipType: z.enum(["SUBSIDIARY", "BRANCH", "JOINT_VENTURE", "AFFILIATE"]),
  ownershipPercentage: z.union([z.literal(""), z.coerce.number().gt(0).lte(100)]).optional().transform((v) => (v === "" || v === undefined ? null : String(v))),
});

export async function addRelationship(tx: Tx, a: OrgActor, input: z.infer<typeof relationshipSchema>) {
  if (!hasPermission(a.role, "entities.manage")) throw new AuthorizationError();
  if (input.parentEntityId === input.childEntityId) throw new UserError("An entity cannot be related to itself.");
  const found = await tx.select({ id: corporateEntities.id }).from(corporateEntities)
    .where(and(eq(corporateEntities.orgId, a.orgId), sql`${corporateEntities.id} in (${input.parentEntityId}, ${input.childEntityId})`));
  if (found.length !== 2) throw new UserError("Entity not found.");
  // Prevent ownership cycles: the proposed parent must not already be a descendant of the child.
  const cycle = await tx.execute(sql`
    with recursive d(id) as (
      select child_entity_id from entity_relationships where parent_entity_id = ${input.childEntityId}
      union select r.child_entity_id from entity_relationships r join d on r.parent_entity_id = d.id
    ) select 1 from d where id = ${input.parentEntityId} limit 1`);
  if (cycle.rows.length) throw new UserError("This would create a circular group structure.");
  await tx.insert(entityRelationships).values({ orgId: a.orgId, createdBy: a.userId, ...input }).onConflictDoNothing();
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "entity.relationship_add", resourceType: "corporate_entity", resourceId: input.parentEntityId });
}
