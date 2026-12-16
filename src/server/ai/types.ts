/** Provider-neutral model inference contract. Domain code never imports a vendor SDK. */
export interface GenerateRequest {
  system: string;
  prompt: string;
  maxTokens: number;
  /** Per-request timeout; defaults to the adapter's (2 minutes). */
  timeoutMs?: number;
}
export interface GenerateResult {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Model that actually produced the answer (may differ if a server-side fallback ran). */
  servedModel: string;
}
export interface AIProvider {
  readonly id: string;
  readonly model: string;
  generate(req: GenerateRequest): Promise<GenerateResult>;
}
export class AIProviderError extends Error {
  constructor(public code: "REFUSED" | "RATE_LIMITED" | "AUTH" | "BAD_REQUEST" | "UNAVAILABLE" | "TRUNCATED", message: string) {
    super(message);
    this.name = "AIProviderError";
  }
}
