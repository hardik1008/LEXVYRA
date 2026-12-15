# Product requirements

## Mission

Give in-house legal teams one trustworthy system for their work and their organisation's legal knowledge, with an AI layer (VYRA) that is grounded, permission-aware, cited and reviewed by humans.

## Users

General counsel and legal admins; lawyers; legal operations; business requesters; viewers; external counsel with time-boxed, matter-scoped access; organisation owners and administrators.

## Principles

No fake data. Fail closed. Restricted by default. Humans decide consequential actions. AI never claims legal coverage it has not been validated for.

## Journeys implemented

| Journey | Implementation |
| --- | --- |
| A. Organisation onboarding | Sign-up → create organisation (time zone, currency, locale) → capability summary → five-step setup checklist (profile, entities, members, playbook, approval policy) |
| B. Contract intake and review | Matter intake, document upload with integrity, playbook positions as reference. Automated clause review is **not** implemented (Increment 08). |
| C. Legal research | Jurisdiction registry with explicit "no validated coverage" state. Research workflows are **not** implemented (Increment 09). |
| D. Company memory | Record facts with sources → contradictions become disputes → human resolution → four-eyes verification → VYRA answers with citations |
| E. Approval | Declarative policy → request with stated facts → fail-closed routing → independent decisions with reasons → permanent record |

## Non-functional requirements

Tenant isolation in the database; audit of security-relevant actions; accessible, keyboard-usable UI; responsive layout; no third-party tracking; AI optional and off by default.
