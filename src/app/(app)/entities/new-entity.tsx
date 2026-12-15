"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { EntityForm } from "./entity-forms";

export function NewEntity(props: { types: readonly string[]; jurisdictions: { code: string; name: string }[]; startOpen?: boolean }) {
  const [open, setOpen] = useState(Boolean(props.startOpen));
  if (!open) return <Button onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />Add entity</Button>;
  return (
    <Card className="p-6 w-full max-w-2xl">
      <div className="flex justify-between items-center mb-4"><h2 className="text-[17px]">New legal entity</h2><Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button></div>
      <EntityForm types={props.types} jurisdictions={props.jurisdictions} onDone={() => setOpen(false)} />
    </Card>
  );
}
