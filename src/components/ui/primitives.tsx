import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-lg border border-line bg-surface shadow-soft", className)} {...rest} />;
}

export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 mb-3">
      <h2 id={id} className="text-[17px]">{children}</h2>
      {action}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-6 mb-8 border-b border-line">
      <div className="min-w-0">
        {eyebrow && <div className="text-xs font-medium uppercase tracking-[0.08em] text-muted mb-2">{eyebrow}</div>}
        <h1 className="text-[28px] leading-tight">{title}</h1>
        {description && <p className="mt-2 text-muted max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
    </header>
  );
}

type Tone = "neutral" | "forest" | "warning" | "danger" | "info";
const tones: Record<Tone, string> = {
  neutral: "bg-sunken text-ink-2 border-line",
  forest: "bg-forest-50 text-forest border-forest-100",
  warning: "bg-warning-50 text-warning border-warning/20",
  danger: "bg-danger-50 text-danger border-danger/20",
  info: "bg-info-50 text-info border-info/20",
};
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-sm border px-1.5 py-px text-[11.5px] font-medium leading-5 whitespace-nowrap", tones[tone], className)}>
      {children}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-14 rounded-lg border border-dashed border-line-strong bg-surface/60">
      {icon && <div className="mb-3 text-faint" aria-hidden>{icon}</div>}
      <p className="font-serif text-[17px] text-ink">{title}</p>
      {description && <p className="mt-1.5 text-muted max-w-md text-[13.5px]">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  return (
    <div role="note" className={cn("rounded-md border px-4 py-3 text-[13.5px]", tones[tone])}>
      {title && <p className="font-medium mb-0.5">{title}</p>}
      <div className="opacity-90">{children}</div>
    </div>
  );
}

export function DefinitionList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-x-6 gap-y-3 text-sm">
      {items.map((i) => (
        <div key={i.label} className="contents">
          <dt className="text-muted">{i.label}</dt>
          <dd className="text-ink min-w-0 break-words">{i.value ?? <span className="text-faint">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Responsive table wrapper: scrolls inside its container, never the page. */
export function Table({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table aria-label={label} className="w-full text-sm border-collapse">
        {children}
      </table>
    </div>
  );
}
export const th = "text-left font-medium text-muted text-xs uppercase tracking-[0.06em] px-4 py-2.5 border-b border-line bg-sunken/50 whitespace-nowrap";
export const td = "px-4 py-3 border-b border-line align-top";
