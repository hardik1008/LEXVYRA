import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/primitives";

export function SetupChecklist({ steps }: { steps: { key: string; label: string; done: boolean; href: string }[] }) {
  const done = steps.filter((s) => s.done).length;
  return (
    <Card className="overflow-hidden">
      <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-4">
        <div>
          <p className="font-serif text-[17px]">Set up your workspace</p>
          <p className="text-xs text-muted">{done} of {steps.length} complete</p>
        </div>
        <div className="h-1.5 w-32 rounded-full bg-sunken overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="Setup progress">
          <div className="h-full bg-forest" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
      </div>
      <ul className="border-t border-line divide-y divide-line">
        {steps.map((s) => (
          <li key={s.key}>
            <Link href={s.href} className="flex items-center gap-3 px-5 py-3 hover:bg-sunken/40">
              <span className={`size-5 rounded-full border flex items-center justify-center shrink-0 ${s.done ? "bg-forest border-forest text-white" : "border-line-strong"}`} aria-hidden>
                {s.done && <Check className="size-3" />}
              </span>
              <span className={`flex-1 ${s.done ? "text-muted" : ""}`}>{s.label}<span className="sr-only">{s.done ? " (done)" : " (to do)"}</span></span>
              <ChevronRight className="size-4 text-faint" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
