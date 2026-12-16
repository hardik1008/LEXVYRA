# Known limitations

Stated plainly so nobody relies on something that is not there.

## Legal coverage

- **No jurisdiction has validated legal coverage.** The registry lists 249 countries plus the EU so records can reference them; 0 packs are installed. VYRA is instructed never to state what the law requires.
- Playbooks and policies record your organisation's preferences; they are not legal advice.

## Accounts

- Email verification, password reset and emailed invitations work only when SMTP is configured (`EMAIL_PROVIDER=smtp`). Without it they are off, and invitation links are shown once in the app to send manually.
- TOTP two-factor is available per user but an organisation cannot yet require it. No SSO/SAML or SCIM.

## Documents

- Local filesystem storage only (single-server deployments). No cloud object storage adapter yet.
- No antivirus scanning. Files are checked by extension allowlist and content signature, stored privately, and downloaded as attachments.
- Text is extracted from PDFs with a text layer, DOCX and plain text. No OCR: scanned PDFs are marked unsupported and VYRA cannot use them.
- Documents can be archived and restored, not permanently deleted from the UI.

## VYRA

- Two workflows: questions over company knowledge, entities and document passages; and playbook-based contract review. No drafting, redlining or legal research.
- Retrieval is lexical (keyword overlap and PostgreSQL full-text search), not semantic.
- Contract reviews run in the web process after the request returns. If the server restarts mid-review the review stays RUNNING and must be started again; there is no durable job queue.
- Rate limit of 30 questions per user per hour; no organisation-level budget.

## Operations

- Email reminders and approval escalations run only when `pnpm jobs:reminders` and `pnpm jobs:escalations` are scheduled (cron or similar) with email configured. No calendar export.
- Escalation sends a notice to the escalation role; it does not reassign or auto-decide.
- Counsel spend totals are per currency; there is no currency conversion.
- Not started: compliance/regulatory tracking, legal research, document editor and redlining, enterprise integrations, billing and entitlements.
- No strict Content-Security-Policy on HTML pages yet (other security headers are set).
- English UI only; dates, times and currency follow the organisation's settings.
