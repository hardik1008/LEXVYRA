import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { getReview } from "@/server/domain/reviews";
import { Badge, Card, DefinitionList, Notice, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { formatDateTime, humanize } from "@/lib/format";
import { DecideFinding, SignOff } from "../review-forms";

export const metadata: Metadata = { title: "Contract review" };

const assessmentTone = {
  MEETS_PREFERRED: "forest", WITHIN_FALLBACK: "info", OUTSIDE_FALLBACK: "warning", BEYOND_WALK_AWAY: "danger", NOT_FOUND: "warning", UNCLEAR: "neutral",
} as const;
const assessmentLabel: Record<string, string> = {
  MEETS_PREFERRED: "Meets preferred", WITHIN_FALLBACK: "Within fallback", OUTSIDE_FALLBACK: "Outside fallback",
  BEYOND_WALK_AWAY: "Beyond walk-away", NOT_FOUND: "Not found", UNCLEAR: "Unclear",
};
const failure: Record<string, string> = {
  NO_PROVIDER_CONFIGURED: "No AI provider is configured for this deployment, so no model was called. An administrator can configure one; nothing was generated.",
  INVALID_OUTPUT: "The model's response did not match the required format, so nothing from it was stored.",
  REFUSED: "The model declined this request.", TRUNCATED: "The model's response was cut off before completion.",
  RATE_LIMITED: "The AI provider is rate limiting requests. Try again shortly.", AUTH: "The AI provider rejected the configured credentials.",
  ACCESS_CHANGED: "Access to the document changed before the review ran.",
};

export default async function ReviewPage({ params }: { params: Promise<{ id: string; reviewId: string }> }) {
  const { reviewId } = await params;
  const page = await loadPage("documents.read", (tx, a) => getReview(tx, a, reviewId));
  if (!page.allowed) return null;
  const { ctx, data } = page;
  const { review: r, findings } = data;
  const fmt = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const decided = findings.filter((f) => f.decision !== "PENDING").length;
  const counts = findings.reduce<Record<string, number>>((m, f) => ({ ...m, [f.assessment]: (m[f.assessment] ?? 0) + 1 }), {});

  return (
    <>
      <PageHeader
        eyebrow={<Link href={`/vault/${data.document.id}`} className="hover:text-ink">{data.document.title}</Link>}
        title="Playbook review"
        description={<span className="flex flex-wrap items-center gap-2">
          <StatusBadge value={r.stale ? "FAILED" : r.status} label={r.stale ? "Interrupted" : undefined} />
          <span className="text-[13px]">against {data.playbook.name} v{data.playbook.version}</span>
        </span>}
        actions={data.canDecide && findings.length > 0 && decided === findings.length ? <SignOff documentId={data.document.id} reviewId={r.id} /> : undefined}
      />
      {!data.document.isCurrentVersion && <div className="mb-6"><Notice tone="warning">This review is of an earlier version of the document.</Notice></div>}
      {r.status === "RUNNING" && !r.stale && <div className="mb-6"><Notice title="Review in progress">The model is reading the contract. This usually takes one to three minutes. Refresh this page to see the result.</Notice></div>}
      {r.stale && <div className="mb-6"><Notice tone="warning" title="Interrupted">This review did not finish. Start a new review from the document page.</Notice></div>}
      {(r.status === "BLOCKED" || r.status === "FAILED") && <div className="mb-6"><Notice tone={r.status === "BLOCKED" ? "warning" : "danger"} title={r.status === "BLOCKED" ? "Not run" : "Review failed"}>{failure[r.blockedReason ?? r.errorCode ?? ""] ?? "The AI provider returned an error. Nothing was generated."}</Notice></div>}

      <div className="grid lg:grid-cols-[1fr_300px] gap-8">
        <div className="flex flex-col gap-6 min-w-0">
          {r.summary && (
            <Card className="p-6">
              <SectionTitle>Summary</SectionTitle>
              <p className="text-[14.5px] text-ink-2 whitespace-pre-wrap">{r.summary}</p>
              <p className="mt-4 text-xs text-muted">AI-generated against your playbook preferences. Not legal advice. Each finding below needs a lawyer&apos;s decision.</p>
            </Card>
          )}
          {findings.map((f) => (
            <Card key={f.id} className="p-5">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <h2 className="font-medium text-[15px] mr-1">{f.clauseType}</h2>
                <Badge tone={assessmentTone[f.assessment]}>{assessmentLabel[f.assessment]}</Badge>
                {f.decision !== "PENDING" && <StatusBadge value={f.decision} />}
              </div>
              <p className="text-[14px] text-ink-2 whitespace-pre-wrap">{f.explanation}</p>
              {f.passages.length > 0 && (
                <div className="mt-3 flex flex-col gap-2">
                  {f.passages.map((p) => (
                    <blockquote key={p.ordinal} className="border-l-2 border-forest-100 pl-3 text-[13px] text-ink-2">
                      <Link href={`/vault/${data.document.id}#P${p.ordinal}`} className="text-[11px] font-mono text-muted hover:text-forest block mb-0.5">
                        P{p.ordinal}{p.page ? ` · page ${p.page}` : ""}{p.clauseRef ? ` · clause ${p.clauseRef}` : ""}
                      </Link>
                      <span className="whitespace-pre-wrap break-words">{p.text}</span>
                    </blockquote>
                  ))}
                </div>
              )}
              {f.suggestedLanguage && (
                <div className="mt-3 rounded-md bg-sunken/60 p-3">
                  <p className="text-[11px] uppercase tracking-[0.06em] text-muted mb-1">Suggested language (AI draft)</p>
                  <p className="text-[13.5px] whitespace-pre-wrap">{f.suggestedLanguage}</p>
                </div>
              )}
              <details className="mt-3 text-[13px]">
                <summary className="cursor-pointer text-muted hover:text-ink">Playbook position</summary>
                <DefinitionList items={[
                  { label: "Preferred", value: f.preferred },
                  { label: "Fallback", value: f.fallback },
                  { label: "Walk-away", value: f.walkAway },
                ]} />
              </details>
              {f.decision !== "PENDING" && (
                <p className="mt-3 text-xs text-muted">{humanize(f.decision)} by {f.decidedByName} · {formatDateTime(f.decidedAt, fmt)}{f.decisionNote ? ` — ${f.decisionNote}` : ""}</p>
              )}
              {data.canDecide && <div className="mt-4 max-w-lg"><DecideFinding documentId={data.document.id} reviewId={r.id} findingId={f.id} decision={f.decision} /></div>}
            </Card>
          ))}
        </div>
        <aside className="flex flex-col gap-6">
          <Card className="p-5">
            <SectionTitle>Review record</SectionTitle>
            <DefinitionList items={[
              { label: "Requested by", value: data.requestedByName },
              { label: "Requested", value: formatDateTime(r.createdAt, fmt) },
              { label: "Findings", value: findings.length ? `${findings.length} · ${decided} decided` : "—" },
              ...Object.entries(counts).map(([k, n]) => ({ label: assessmentLabel[k], value: String(n) })),
              { label: "Prompt version", value: <span className="font-mono text-xs">{r.promptVersion}</span> },
              { label: "Model", value: r.model ?? "—" },
              { label: "Tokens", value: r.inputTokens != null ? `${r.inputTokens} in · ${r.outputTokens} out` : "—" },
              { label: "Signed off", value: r.signedOffAt ? `${data.signedOffByName} · ${formatDateTime(r.signedOffAt, fmt)}` : "—" },
            ]} />
          </Card>
        </aside>
      </div>
    </>
  );
}
