import "server-only";
import { and, eq, exists, gt, isNull, or, sql, type SQL } from "drizzle-orm";
import { documentAccessGrants, documents, matterParticipants, matters, memoryRecords } from "@/server/db/schema";
import { CONFIDENTIAL_READER_ROLES, hasPermission, type Actor } from "./policy";

/**
 * SQL predicates mirroring `policy.ts`. Used for every list, count, search and
 * report query so restricted rows are filtered by the database, never by UI.
 * Keep in lock-step with policy.ts (covered by integration tests).
 */

const unexpired = (col: typeof matterParticipants.accessExpiresAt | typeof documentAccessGrants.expiresAt) =>
  or(isNull(col), gt(col, sql`now()`));

export function participatesIn(userId: string, matterIdCol: SQL | typeof matters.id = matters.id) {
  return exists(
    sql`(select 1 from ${matterParticipants} where ${matterParticipants.matterId} = ${matterIdCol}
          and ${matterParticipants.userId} = ${userId}
          and (${matterParticipants.accessExpiresAt} is null or ${matterParticipants.accessExpiresAt} > now()))`,
  );
}

export function matterReadable(actor: Actor): SQL {
  if (!hasPermission(actor.role, "matters.read")) return sql`false`;
  const participant = participatesIn(actor.userId);
  if (actor.role === "EXTERNAL_COUNSEL") return participant;
  const conf = CONFIDENTIAL_READER_ROLES.includes(actor.role);
  return or(
    participant,
    sql`${matters.classification} in ('PUBLIC','INTERNAL')`,
    conf ? eq(matters.classification, "CONFIDENTIAL") : sql`false`,
  )!;
}

export function documentReadable(actor: Actor): SQL {
  if (!hasPermission(actor.role, "documents.read")) return sql`false`;
  const grant = exists(
    sql`(select 1 from ${documentAccessGrants} where ${documentAccessGrants.documentId} = ${documents.id}
          and ${documentAccessGrants.userId} = ${actor.userId}
          and (${documentAccessGrants.expiresAt} is null or ${documentAccessGrants.expiresAt} > now()))`,
  );
  const own = eq(documents.createdBy, actor.userId);
  if (actor.role === "EXTERNAL_COUNSEL") return or(own, grant)!;
  const conf = CONFIDENTIAL_READER_ROLES.includes(actor.role);
  return or(
    own,
    grant,
    sql`${documents.classification} in ('PUBLIC','INTERNAL')`,
    conf ? eq(documents.classification, "CONFIDENTIAL") : sql`false`,
  )!;
}

export function memoryReadable(actor: Actor): SQL {
  if (!hasPermission(actor.role, "memory.read") || actor.role === "EXTERNAL_COUNSEL") return sql`false`;
  const conf = CONFIDENTIAL_READER_ROLES.includes(actor.role);
  return or(
    eq(memoryRecords.createdBy, actor.userId),
    sql`${memoryRecords.classification} in ('PUBLIC','INTERNAL')`,
    conf ? eq(memoryRecords.classification, "CONFIDENTIAL") : sql`false`,
  )!;
}

export { and, unexpired };
