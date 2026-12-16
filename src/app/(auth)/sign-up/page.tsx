import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { capabilities } from "@/server/env";
import { getSessionUser } from "@/server/tenancy/context";
import { safeNext } from "@/lib/safe-redirect";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Create account" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getSessionUser()) redirect(safeNext(next));
  return <AuthForm mode="sign-up" googleEnabled={capabilities.googleAuth} emailEnabled={capabilities.emailDelivery} next={next} />;
}
