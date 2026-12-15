# Threat model

| # | Threat | Mitigation | Status |
| --- | --- | --- | --- |
| T1 | Cross-tenant data access via a missing `org_id` filter | RLS with FORCE on all tenant tables; non-owner runtime role; integration test | Mitigated, tested |
| T2 | Forged organisation id in cookie or form | Org resolved from active membership; client org ids never trusted | Mitigated |
| T3 | Privileged insider (OWNER/ADMIN) reading restricted matters | No implicit access by role; SQL predicates mirror policy; test | Mitigated, tested |
| T4 | Existence leaks of restricted records | Uniform not-found; conflict detection only against readable records; aggregate counts only in reports | Mitigated |
| T5 | Self-approval / approval tampering | Requester excluded in routing and decision; advisory lock; requirements snapshot; immutable decisions | Mitigated, tested |
| T6 | Audit log tampering | Trigger + grants make it append-only | Mitigated, tested |
| T7 | Malicious upload (disguised executable, HTML) | Allowlist + magic bytes; served as attachment with nosniff and sandbox CSP; private storage | Partially mitigated (no antivirus) |
| T8 | Silent file corruption / tampering at rest | SHA-256 at upload with read-back; re-verified on download | Mitigated |
| T9 | Prompt injection via stored records | Data escaping and isolation; instruction hierarchy; citation validation; human review; no tools | Mitigated for current workflow |
| T10 | AI leaking content across users | Permission-filtered retrieval; per-user execution history | Mitigated, tested |
| T11 | Credential stuffing / brute force | DB-backed rate limits; 12-character minimum | Partially mitigated (no MFA, no lockout) |
| T12 | Invitation hijack | 256-bit token, hashed at rest, email must match, 7-day expiry, revocable | Mitigated |
| T13 | Open redirect after sign-in | `safeNext` allows same-origin paths only; unit tested | Mitigated |
| T14 | Clickjacking | `X-Frame-Options: DENY` | Mitigated |
| T15 | XSS | React escaping; model output rendered as text only; no `dangerouslySetInnerHTML` | Mitigated (no strict CSP yet) |
| T16 | Runaway AI spend | Provider off by default; 30 questions/user/hour; token usage recorded | Partially mitigated (no org budget) |
