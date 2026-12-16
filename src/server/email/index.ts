import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { capabilities, env } from "@/server/env";
import { logger } from "@/server/observability/logger";

export interface EmailMessage {
  to: string;
  subject: string;
  /** Plain text body. HTML is generated from it with escaping; no user HTML is ever sent. */
  text: string;
  action?: { label: string; url: string };
}
export type EmailResult = { delivered: true } | { delivered: false; reason: "NOT_CONFIGURED" | "FAILED" };

let transport: Transporter | null | undefined;
function getTransport(): Transporter | null {
  if (transport !== undefined) return transport;
  transport = capabilities.emailDelivery ? nodemailer.createTransport(env.SMTP_URL!) : null;
  return transport;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderEmail(m: EmailMessage) {
  const paras = m.text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const button = m.action
    ? `<p style="margin:22px 0"><a href="${esc(m.action.url)}" style="background:#1f4d3a;color:#fff;text-decoration:none;padding:10px 16px;border-radius:6px;display:inline-block">${esc(m.action.label)}</a></p><p style="font-size:12px;color:#6b706a">Or paste this link into your browser:<br>${esc(m.action.url)}</p>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f8f6f0;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1c1f1d"><div style="max-width:560px;margin:0 auto;padding:32px 24px"><p style="letter-spacing:.2em;font-size:12px;color:#1f4d3a;margin:0 0 24px">LEXVYRA</p>${paras}${button}<p style="font-size:12px;color:#6b706a;margin-top:28px">You received this because of activity in your LEXVYRA workspace.</p></div></body></html>`;
  const text = m.action ? `${m.text}\n\n${m.action.label}: ${m.action.url}` : m.text;
  return { html, text };
}

/** Send a transactional email. Returns NOT_CONFIGURED when no provider is set; never pretends delivery. */
export async function sendEmail(m: EmailMessage): Promise<EmailResult> {
  const t = getTransport();
  if (!t) return { delivered: false, reason: "NOT_CONFIGURED" };
  const { html, text } = renderEmail(m);
  try {
    await t.sendMail({ from: env.EMAIL_FROM, to: m.to, subject: m.subject, text, html });
    return { delivered: true };
  } catch (error) {
    logger.error("email_send_failed", { subject: m.subject, error });
    return { delivered: false, reason: "FAILED" };
  }
}
