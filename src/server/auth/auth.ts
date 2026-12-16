import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { db, schema } from "@/server/db/client";
import { env, capabilities } from "@/server/env";
import { sendEmail } from "@/server/email";

export const auth = betterAuth({
  appName: "LEXVYRA",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      rateLimit: schema.rateLimit,
      twoFactor: schema.twoFactor,
    },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    // Verification is enforced only when an email provider is configured; without
    // one it could never complete. See docs/KNOWN_LIMITATIONS.md.
    requireEmailVerification: capabilities.emailDelivery,
    resetPasswordTokenExpiresIn: 60 * 30,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Reset your LEXVYRA password",
        text: `Hello ${user.name},\n\nSomeone asked to reset the password for your LEXVYRA account. The link works once and expires in 30 minutes.\n\nIf this wasn't you, ignore this email; your password stays the same.`,
        action: { label: "Choose a new password", url },
      });
    },
  },
  emailVerification: {
    sendOnSignUp: capabilities.emailDelivery,
    sendOnSignIn: capabilities.emailDelivery,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Confirm your email for LEXVYRA",
        text: `Hello ${user.name},\n\nConfirm this address to finish setting up your LEXVYRA account. The link expires in 24 hours.`,
        action: { label: "Confirm email", url },
      });
    },
  },
  socialProviders: capabilities.googleAuth
    ? { google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! } }
    : undefined,
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    // No cookie cache: every request re-validates the session in the database
    // so revocation is immediate.
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 8 },
      "/sign-up/email": { window: 60, max: 5 },
      "/two-factor/verify-totp": { window: 60, max: 6 },
      "/two-factor/verify-backup-code": { window: 60, max: 6 },
    },
  },
  advanced: {
    useSecureCookies: env.NODE_ENV === "production",
    database: { generateId: () => crypto.randomUUID() },
  },
  plugins: [
    // Authenticator-app (TOTP) MFA. Secrets and backup codes are stored
    // encrypted with BETTER_AUTH_SECRET; enabling requires the password and a
    // verified code. nextCookies must stay last.
    twoFactor({
      issuer: "LEXVYRA",
      backupCodeOptions: { amount: 10, length: 10, storeBackupCodes: "encrypted" },
      trustDeviceMaxAge: 60 * 60 * 24 * 30,
    }),
    nextCookies(),
  ],
});
