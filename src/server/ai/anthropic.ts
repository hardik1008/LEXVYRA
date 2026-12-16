import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { AIProviderError, type AIProvider, type GenerateRequest, type GenerateResult } from "./types";

/** Models that accept server-side refusal fallbacks and the effort control. */
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

export class AnthropicProvider implements AIProvider {
  readonly id = "anthropic";
  private client: Anthropic;
  constructor(apiKey: string, readonly model: string) {
    this.client = new Anthropic({ apiKey, maxRetries: 2, timeout: 120_000 });
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    try {
      const supportsFallback = FALLBACK_MODELS.has(this.model);
      const response = await this.client.beta.messages.create({
        model: this.model,
        max_tokens: req.maxTokens,
        system: req.system,
        messages: [{ role: "user", content: req.prompt }],
        ...(supportsFallback
          ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const, output_config: { effort: "high" as const } }
          : {}),
      }, req.timeoutMs ? { timeout: req.timeoutMs } : undefined);
      if (response.stop_reason === "refusal") throw new AIProviderError("REFUSED", "The model declined to answer this request.");
      if (response.stop_reason === "max_tokens") throw new AIProviderError("TRUNCATED", "The answer was cut off before completion.");
      const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
      return {
        text,
        inputTokens: response.usage.input_tokens ?? null,
        outputTokens: response.usage.output_tokens ?? null,
        servedModel: response.model,
      };
    } catch (e) {
      if (e instanceof AIProviderError) throw e;
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AIProviderError("AUTH", "The AI provider rejected the configured credentials.");
      if (e instanceof Anthropic.RateLimitError) throw new AIProviderError("RATE_LIMITED", "The AI provider is rate limiting requests. Try again shortly.");
      if (e instanceof Anthropic.BadRequestError) throw new AIProviderError("BAD_REQUEST", "The AI provider rejected the request configuration.");
      if (e instanceof Anthropic.APIError) throw new AIProviderError("UNAVAILABLE", "The AI provider returned an error.");
      throw new AIProviderError("UNAVAILABLE", "The AI provider could not be reached.");
    }
  }
}
