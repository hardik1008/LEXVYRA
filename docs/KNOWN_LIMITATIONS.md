# Known limitations

Stated plainly so nobody relies on something that is not there.

## Legal coverage

- **No jurisdiction has validated legal coverage.** The registry lists 249 countries plus the EU so records can reference them; 0 packs are installed. VYRA is instructed never to state what the law requires.
- Playbooks and policies record your organisation's preferences; they are not legal advice.

## Accounts

- Email verification is not enforced and password reset is unavailable: both need an email provider, which is not integrated. An administrator can invite a person again if they lose access.
- No MFA, SSO/SAML or SCIM yet.
- Invitation links are shown once in the app and must be sent manually.

## Documents

- Local filesystem storage only (single-server deployments). No cloud object storage adapter yet.
- No antivirus scanning. Files are checked by extension allowlist and content signature, stored privately, and downloaded as attachments.
- No text extraction or OCR, so VYRA cannot yet answer from document contents.
- Documents can be archived and restored, not permanently deleted from the UI.

## VYRA

- One workflow: questions about recorded company knowledge, entities and profile. No tools, no drafting, no research.
- Retrieval is lexical (keyword overlap), not semantic.
- Rate limit of 30 questions per user per hour; no organisation-level budget.

## Operations

- Obligation reminders appear in the app only (no email or calendar).
- Approvals have no delegation, escalation or SLA timers.
- No strict Content-Security-Policy on HTML pages yet (other security headers are set).
- English UI only; dates, times and currency follow the organisation's settings.
