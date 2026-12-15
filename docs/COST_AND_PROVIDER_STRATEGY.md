# Cost and provider strategy

## Principles

- No paid service is enabled without the owner's explicit approval. The default configuration makes no paid calls.
- Every external capability sits behind an interface (`AIProvider`, `StorageProvider`) so vendors can be swapped or self-hosted.
- Capabilities that are not configured are reported as "Not configured" in Settings, never simulated.

## AI

| Item | Current approach |
| --- | --- |
| Default | `AI_PROVIDER=none`: questions are recorded and matched records shown; no model call |
| Adapter | Anthropic official SDK; suggested model `claude-opus-5-5` ($4 / $20 per million input/output tokens at the time of writing; check current pricing) |
| Reliability | Server-side refusal fallback on supported models; typed errors map to user-visible states |
| Spend controls | Max 4,000 output tokens per answer, 20 context records, 30 questions per user per hour, tokens recorded per execution |
| Planned | Per-organisation monthly budgets, prompt caching for the stable system prompt, cheaper models for low-risk routes after measurement |

## Infrastructure

| Component | Current | Cost note |
| --- | --- | --- |
| Database | PostgreSQL 16 (any managed or self-hosted) | Main fixed cost |
| Storage | Local disk | Object storage adapter planned for scale |
| Auth | better-auth (self-hosted) | No per-user fees |
| Email | Not integrated | Needed for verification, resets and reminders |
