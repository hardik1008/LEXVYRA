import { Badge } from "@/components/ui/primitives";
import { humanize } from "@/lib/format";
import { Lock } from "lucide-react";

const classTone = { PUBLIC: "neutral", INTERNAL: "neutral", CONFIDENTIAL: "warning", RESTRICTED: "danger" } as const;
export function ClassificationBadge({ value }: { value: keyof typeof classTone }) {
  return (
    <Badge tone={classTone[value]}>
      {(value === "RESTRICTED" || value === "CONFIDENTIAL") && <Lock className="size-3" aria-hidden />}
      {humanize(value)}
    </Badge>
  );
}

const statusTone: Record<string, "neutral" | "forest" | "warning" | "danger" | "info"> = {
  INTAKE: "info", OPEN: "forest", ON_HOLD: "warning", CLOSED: "neutral",
  PENDING: "warning", APPROVED: "forest", REJECTED: "danger", CANCELLED: "neutral",
  ACTIVE: "forest", DRAFT: "info", SUPERSEDED: "neutral",
  VERIFIED: "forest", UNVERIFIED: "warning", DISPUTED: "danger",
  COMPLETED: "forest", WAIVED: "neutral", AVAILABLE: "forest", ARCHIVED: "neutral",
  BLOCKED: "warning", FAILED: "danger", AWAITING_REVIEW: "info", RUNNING: "info",
  DORMANT: "neutral", IN_LIQUIDATION: "warning", DISSOLVED: "neutral",
  REVOKED: "neutral", SUSPENDED: "warning", ACCEPTED: "forest",
  UPLOAD_FAILED: "danger", INTEGRITY_FAILED: "danger", RECOVERY_REQUIRED: "danger", STAGING: "info", INTEGRITY_CHECK: "info",
  PROCESSING: "info", SUCCEEDED: "forest", UNSUPPORTED: "neutral", DOCUMENT_TEXT: "info",
  URGENT: "danger", HIGH: "warning", NORMAL: "neutral", LOW: "neutral",
};
export function StatusBadge({ value, label }: { value: string; label?: string }) {
  return <Badge tone={statusTone[value] ?? "neutral"}>{label ?? humanize(value)}</Badge>;
}
