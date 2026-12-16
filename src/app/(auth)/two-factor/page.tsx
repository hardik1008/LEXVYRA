import type { Metadata } from "next";
import { safeNext } from "@/lib/safe-redirect";
import { TwoFactorChallenge } from "./challenge-form";

export const metadata: Metadata = { title: "Two-step verification" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <TwoFactorChallenge destination={safeNext(next, "/home")} />;
}
