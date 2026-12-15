import { randomUUID } from "node:crypto";
import { db } from "@/server/db/client";
import { withScope, setOrgScope } from "@/server/db/scope";
import { memberships, user } from "@/server/db/schema";
import { createOrganization } from "@/server/domain/organizations";
import type { Role } from "@/server/permissions/policy";
import type { OrgActor } from "@/server/domain/matters";

/** Real users and organisations in the test database (runs as the non-owner, RLS-bound app role). */
export async function makeUser(label: string) {
  const id = randomUUID();
  await db.insert(user).values({ id, name: `${label} ${id.slice(0, 4)}`, email: `${label}.${id}@example.test` });
  return id;
}

export async function makeOrg(ownerId: string, name = "Test Org") {
  const { id } = await withScope({ userId: ownerId }, (tx) =>
    createOrganization(tx, ownerId, { name, defaultTimezone: "UTC", defaultCurrency: "USD", defaultLocale: "en-GB" }));
  return id;
}

export async function addMember(orgId: string, userId: string, role: Role): Promise<OrgActor> {
  await withScope({ userId, orgId }, async (tx) => {
    await setOrgScope(tx, orgId);
    await tx.insert(memberships).values({ orgId, userId, role });
  });
  return { userId, orgId, role };
}

export const as = <T>(a: OrgActor, fn: Parameters<typeof withScope<T>>[1]) => withScope({ userId: a.userId, orgId: a.orgId }, fn);
