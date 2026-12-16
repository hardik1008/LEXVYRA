"use server";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import type { ActionState } from "@/server/actions";
import { addGovernanceRecord, addOfficer, ceaseOfficer, ceaseSchema, governanceSchema, officerSchema } from "@/server/domain/governance";
import { addRelationship, createEntity, entitySchema, profileSchema, relationshipSchema, updateCompanyProfile, updateEntity } from "@/server/domain/company";

export async function saveProfileAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "company.manage", schema: profileSchema, action: "company.update", revalidate: "/entities/profile", success: "Company profile saved." }, ({ tx, actor, input }) => updateCompanyProfile(tx, actor, input));
}
export async function createEntityAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "entities.manage", schema: entitySchema, action: "entity.create", revalidate: "/entities", success: "Entity added." }, ({ tx, actor, input }) => createEntity(tx, actor, input));
}
export async function updateEntityAction(_: ActionState, form: FormData) {
  const id = String(form.get("entityId") ?? "");
  return formMutation(form, { permission: "entities.manage", schema: entitySchema.extend({ entityId: z.string().uuid() }), action: "entity.update", revalidate: `/entities/${id}`, success: "Entity saved." }, ({ tx, actor, input }) => {
    const { entityId, ...rest } = input;
    return updateEntity(tx, actor, entityId, rest);
  });
}
export async function addRelationshipAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "entities.manage", schema: relationshipSchema, action: "entity.relationship_add", revalidate: `/entities/${String(form.get("returnTo") ?? "")}`, success: "Relationship recorded." }, ({ tx, actor, input }) => addRelationship(tx, actor, input));
}

const entityPath = (form: FormData) => `/entities/${String(form.get("entityId") ?? "")}`;
export async function addOfficerAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "entities.manage", schema: officerSchema, action: "entity.officer_add", revalidate: entityPath(form), success: "Officer recorded." }, ({ tx, actor, input }) => addOfficer(tx, actor, input));
}
export async function ceaseOfficerAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "entities.manage", schema: ceaseSchema, action: "entity.officer_cease", revalidate: entityPath(form) }, ({ tx, actor, input }) => ceaseOfficer(tx, actor, input));
}
export async function addGovernanceAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "entities.manage", schema: governanceSchema, action: "entity.governance_add", revalidate: entityPath(form), success: "Record added." }, ({ tx, actor, input }) => addGovernanceRecord(tx, actor, input));
}
