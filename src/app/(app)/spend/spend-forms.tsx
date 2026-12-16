"use client";

import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Input, Select, Textarea } from "@/components/ui/field";
import { addFirmAction, recordInvoiceAction, reviewInvoiceAction, setBudgetAction } from "./actions";

type Opt = { id: string; label: string };

export function FirmForm() {
  return (
    <ActionForm action={addFirmAction} className="gap-3">
      <F label="Firm name" name="name" required>{(p) => <Input {...p} maxLength={200} />}</F>
      <div><Submit variant="secondary" size="sm">Add firm</Submit></div>
    </ActionForm>
  );
}

export function InvoiceForm({ firms, matters, currency }: { firms: Opt[]; matters: Opt[]; currency: string }) {
  return (
    <ActionForm action={recordInvoiceAction} className="gap-3">
      <div className="grid sm:grid-cols-2 gap-3">
        <F label="Firm" name="firmId" required>{(p) => <Select {...p}>{firms.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</Select>}</F>
        <F label="Matter" name="matterId">{(p) => <Select {...p}><option value="">Not matter-specific</option>{matters.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</Select>}</F>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <F label="Invoice no." name="invoiceNumber" required>{(p) => <Input {...p} maxLength={100} />}</F>
        <F label="Date" name="invoiceDate" required>{(p) => <Input {...p} type="date" />}</F>
        <F label="Amount" name="amount" required>{(p) => <Input {...p} inputMode="decimal" placeholder="0.00" />}</F>
        <F label="Currency" name="currency" required>{(p) => <Input {...p} defaultValue={currency} maxLength={3} className="uppercase" />}</F>
      </div>
      <F label="Notes" name="notes">{(p) => <Textarea {...p} rows={2} maxLength={2000} />}</F>
      <div><Submit variant="secondary" size="sm">Record invoice</Submit></div>
    </ActionForm>
  );
}

export function InvoiceActions({ id, status, mine }: { id: string; status: string; mine: boolean }) {
  if (status === "APPROVED") return <ActionButton action={reviewInvoiceAction} fields={{ invoiceId: id, status: "PAID" }} variant="ghost">Mark paid</ActionButton>;
  if (mine || (status !== "RECEIVED" && status !== "DISPUTED")) return null;
  return (
    <div className="flex flex-col gap-1.5 items-end">
      <ActionButton action={reviewInvoiceAction} fields={{ invoiceId: id, status: "APPROVED" }} variant="secondary">Approve</ActionButton>
      {status === "RECEIVED" && (
        <ActionForm action={reviewInvoiceAction} className="gap-1.5">
          <input type="hidden" name="invoiceId" value={id} />
          <input type="hidden" name="status" value="DISPUTED" />
          <Input name="note" aria-label="What is disputed" placeholder="What is disputed" maxLength={1000} className="h-8 text-[13px]" />
          <Submit variant="ghost" size="sm">Dispute</Submit>
        </ActionForm>
      )}
    </div>
  );
}

export function BudgetForm({ matters, currency }: { matters: Opt[]; currency: string }) {
  return (
    <ActionForm action={setBudgetAction} className="gap-3">
      <F label="Matter" name="matterId" required>{(p) => <Select {...p}>{matters.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</Select>}</F>
      <div className="grid grid-cols-2 gap-3">
        <F label="Budget" name="amount" required>{(p) => <Input {...p} inputMode="decimal" placeholder="0.00" />}</F>
        <F label="Currency" name="currency" required>{(p) => <Input {...p} defaultValue={currency} maxLength={3} className="uppercase" />}</F>
      </div>
      <div><Submit variant="secondary" size="sm">Set budget</Submit></div>
    </ActionForm>
  );
}
