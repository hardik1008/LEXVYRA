import "server-only";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { Tx } from "@/server/db/client";
import { sequential } from "@/server/db/sequential";
import { corporateEntities, documents, matters, memoryRecords, obligations } from "@/server/db/schema";
import { hasPermission } from "@/server/permissions/policy";
import { documentReadable, matterReadable, memoryReadable } from "@/server/permissions/access-sql";
import { obligationReadable } from "./obligations";
import { searchPassages, type EvidenceHit } from "./evidence";
import type { OrgActor } from "./matters";

export type SearchResults = {
  query: string;
  matters: { id: string; reference: string; title: string; status: string }[];
  documents: { id: string; title: string; documentType: string; classification: string }[];
  passages: EvidenceHit[];
  knowledge: { id: string; subject: string; statement: string; status: string }[];
  entities: { id: string; name: string; jurisdiction: string }[];
  obligations: { id: string; title: string; dueDate: string; status: string }[];
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Organisation-wide search. Every category applies the same SQL access
 * predicate as its own list page, so a result never reveals a record the
 * user could not open directly.
 */
export async function searchAll(tx: Tx, a: OrgActor, raw: string): Promise<SearchResults> {
  const q = raw.trim().slice(0, 200);
  const empty: SearchResults = { query: q, matters: [], documents: [], passages: [], knowledge: [], entities: [], obligations: [] };
  if (q.length < 2) return empty;
  const like = `%${escapeLike(q)}%`;
  const [m, d, p, k, e, o] = await sequential([
    () => hasPermission(a.role, "matters.read")
      ? tx.select({ id: matters.id, reference: matters.reference, title: matters.title, status: matters.status }).from(matters)
          .where(and(eq(matters.orgId, a.orgId), matterReadable(a), or(ilike(matters.title, like), ilike(matters.reference, like))))
          .orderBy(desc(matters.updatedAt)).limit(10)
      : [],
    () => hasPermission(a.role, "documents.read")
      ? tx.select({ id: documents.id, title: documents.title, documentType: documents.documentType, classification: documents.classification }).from(documents)
          .where(and(eq(documents.orgId, a.orgId), documentReadable(a), sql`${documents.currentVersionId} is not null`, ilike(documents.title, like)))
          .orderBy(desc(documents.updatedAt)).limit(10)
      : [],
    () => hasPermission(a.role, "documents.read") ? searchPassages(tx, a, q, { limit: 15 }) : [],
    () => hasPermission(a.role, "memory.read")
      ? tx.select({ id: memoryRecords.id, subject: memoryRecords.subjectKey, statement: memoryRecords.statement, status: memoryRecords.status }).from(memoryRecords)
          .where(and(eq(memoryRecords.orgId, a.orgId), memoryReadable(a), sql`${memoryRecords.status} <> 'SUPERSEDED'`, or(ilike(memoryRecords.subjectKey, like), ilike(memoryRecords.statement, like))))
          .limit(10)
      : [],
    () => hasPermission(a.role, "entities.read")
      ? tx.select({ id: corporateEntities.id, name: corporateEntities.legalName, jurisdiction: corporateEntities.jurisdictionCode }).from(corporateEntities)
          .where(and(eq(corporateEntities.orgId, a.orgId), or(ilike(corporateEntities.legalName, like), ilike(corporateEntities.registrationNumber, like))))
          .limit(10)
      : [],
    () => hasPermission(a.role, "obligations.read")
      ? tx.select({ id: obligations.id, title: obligations.title, dueDate: obligations.dueDate, status: obligations.status }).from(obligations)
          .where(and(eq(obligations.orgId, a.orgId), obligationReadable(a), ilike(obligations.title, like)))
          .limit(10)
      : [],]);
  return { query: q, matters: m, documents: d, passages: p, knowledge: k, entities: e, obligations: o };
}
