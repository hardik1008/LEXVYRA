import "server-only";
import { z } from "zod";

/**
 * Server environment, validated once at startup. Optional integrations are
 * reported as "not configured" rather than silently faked.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.string().url(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  STORAGE_PROVIDER: z.enum(["local"]).default("local"),
  STORAGE_LOCAL_ROOT: z.string().default("./.storage"),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(25 * 1024 * 1024),
  AI_PROVIDER: z.enum(["none", "anthropic"]).default("none"),
  AI_MODEL: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  EMAIL_PROVIDER: z.enum(["none", "smtp"]).default("none"),
  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export type Env = z.infer<typeof schema>;

function load(): Env {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment: ${issues}`);
  }
  return parsed.data;
}

export const env = load();

export const capabilities = {
  googleAuth: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  ai:
    env.AI_PROVIDER === "anthropic" && Boolean(env.ANTHROPIC_API_KEY) && Boolean(env.AI_MODEL),
  emailDelivery: env.EMAIL_PROVIDER === "smtp" && Boolean(env.SMTP_URL) && Boolean(env.EMAIL_FROM),
  malwareScanning: false,
} as const;
