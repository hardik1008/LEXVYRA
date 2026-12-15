"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import { formToObject, orgAction, type ActionState } from "@/server/actions";
import {
  addNote, addParticipant, addTask, changeMatterClassification, changeMatterStatus, classificationSchema, createMatter,
  createMatterSchema, noteSchema, participantSchema, removeParticipant, setTaskStatus, statusSchema, taskSchema,
} from "@/server/domain/matters";

export async function createMatterAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await orgAction({ permission: "matters.create", schema: createMatterSchema, action: "matter.create" }, formToObject(form), ({ tx, ctx, input }) =>
    createMatter(tx, { userId: ctx.user.id, role: ctx.role, orgId: ctx.orgId }, input),
  );
  if (!r.ok) return r;
  redirect(`/matters/${r.data.id}`);
}

const path = (form: FormData) => `/matters/${String(form.get("matterId") ?? "")}`;

export async function changeStatusAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "matters.read", schema: statusSchema, action: "matter.status_change", revalidate: path(form) }, ({ tx, actor, input }) => changeMatterStatus(tx, actor, input));
}
export async function changeClassificationAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "matters.read", schema: classificationSchema, action: "matter.classification_change", revalidate: path(form), success: "Confidentiality updated." }, ({ tx, actor, input }) => changeMatterClassification(tx, actor, input));
}
export async function addParticipantAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "matters.read", schema: participantSchema, action: "matter.participant_add", revalidate: path(form), success: "Participant added." }, ({ tx, actor, input }) => addParticipant(tx, actor, input));
}
export async function removeParticipantAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "matters.read", schema: z.object({ matterId: z.string().uuid(), participantId: z.string().uuid() }), action: "matter.participant_remove", revalidate: path(form) }, ({ tx, actor, input }) => removeParticipant(tx, actor, input.matterId, input.participantId));
}
export async function addTaskAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "matters.read", schema: taskSchema, action: "matter.task_add", revalidate: path(form) }, ({ tx, actor, input }) => addTask(tx, actor, input));
}
export async function toggleTaskAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "matters.read", schema: z.object({ matterId: z.string().uuid(), taskId: z.string().uuid(), done: z.enum(["1", "0"]) }), action: "matter.task_toggle", revalidate: path(form) }, ({ tx, actor, input }) => setTaskStatus(tx, actor, input.matterId, input.taskId, input.done === "1"));
}
export async function addNoteAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "matters.read", schema: noteSchema, action: "matter.note_add", revalidate: path(form) }, ({ tx, actor, input }) => addNote(tx, actor, input));
}
