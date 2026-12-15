import "server-only";
import { env } from "@/server/env";
import { AnthropicProvider } from "./anthropic";
import type { AIProvider } from "./types";

export type AIReadiness = { ready: true; provider: string; model: string } | { ready: false; reason: string };

export function aiReadiness(): AIReadiness {
  if (env.AI_PROVIDER === "none") return { ready: false, reason: "No AI provider is configured for this deployment." };
  if (!env.AI_MODEL) return { ready: false, reason: "AI_MODEL is not set." };
  if (env.AI_PROVIDER === "anthropic" && !env.ANTHROPIC_API_KEY) return { ready: false, reason: "ANTHROPIC_API_KEY is not set." };
  return { ready: true, provider: env.AI_PROVIDER, model: env.AI_MODEL };
}

let cached: AIProvider | null | undefined;
/** The configured production provider, or null. Test adapters are injected explicitly and never selected here. */
export function configuredProvider(): AIProvider | null {
  if (cached !== undefined) return cached;
  const r = aiReadiness();
  cached = r.ready && env.AI_PROVIDER === "anthropic" ? new AnthropicProvider(env.ANTHROPIC_API_KEY!, env.AI_MODEL!) : null;
  return cached;
}
