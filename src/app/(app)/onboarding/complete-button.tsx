"use client";
import { ActionButton } from "@/components/ui/action-form";
import { completeOnboardingAction } from "../home/actions";
export function CompleteButton() {
  return <ActionButton action={completeOnboardingAction} fields={{}} variant="secondary">Hide setup checklist</ActionButton>;
}
