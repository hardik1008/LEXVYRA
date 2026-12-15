import { EmptyState } from "@/components/ui/primitives";
import { ShieldOff } from "lucide-react";

export function Forbidden({ what = "this area" }: { what?: string }) {
  return (
    <EmptyState
      icon={<ShieldOff className="size-6" />}
      title="You don't have access"
      description={`Your role in this organisation does not include access to ${what}. Ask an administrator if you need it.`}
    />
  );
}
