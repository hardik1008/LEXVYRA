"use client";

import { ActionForm, F, Submit } from "@/components/ui/action-form";
import { Input, Select, Textarea } from "@/components/ui/field";
import { addRelationshipAction, createEntityAction, saveProfileAction, updateEntityAction } from "./actions";

type J = { code: string; name: string };
type EntityValues = {
  id?: string; legalName?: string; entityType?: string; jurisdictionCode?: string; registrationNumber?: string | null; taxIdentifier?: string | null;
  status?: string; incorporationDate?: string | null; registeredAddress?: string | null; isPrimary?: boolean;
};

export function EntityForm({ types, jurisdictions, values, onDone }: { types: readonly string[]; jurisdictions: J[]; values?: EntityValues; onDone?: () => void }) {
  const edit = Boolean(values?.id);
  return (
    <ActionForm action={edit ? updateEntityAction : createEntityAction} resetOnSuccess={!edit} onSuccess={onDone}>
      {edit && <input type="hidden" name="entityId" value={values!.id} />}
      <F label="Legal name" name="legalName" required>{(p) => <Input {...p} maxLength={200} defaultValue={values?.legalName} />}</F>
      <div className="grid sm:grid-cols-2 gap-4">
        <F label="Entity type" name="entityType" required>{(p) => <Select {...p} defaultValue={values?.entityType}>{types.map((t) => <option key={t}>{t}</option>)}</Select>}</F>
        <F label="Jurisdiction of incorporation" name="jurisdictionCode" required>{(p) => <Select {...p} defaultValue={values?.jurisdictionCode ?? ""}><option value="" disabled>Select…</option>{jurisdictions.map((j) => <option key={j.code} value={j.code}>{j.name}</option>)}</Select>}</F>
        <F label="Registration number" name="registrationNumber">{(p) => <Input {...p} maxLength={100} defaultValue={values?.registrationNumber ?? ""} />}</F>
        <F label="Tax identifier" name="taxIdentifier">{(p) => <Input {...p} maxLength={100} defaultValue={values?.taxIdentifier ?? ""} />}</F>
        <F label="Status" name="status" required>{(p) => <Select {...p} defaultValue={values?.status ?? "ACTIVE"}><option value="ACTIVE">Active</option><option value="DORMANT">Dormant</option><option value="IN_LIQUIDATION">In liquidation</option><option value="DISSOLVED">Dissolved</option></Select>}</F>
        <F label="Incorporation date" name="incorporationDate">{(p) => <Input {...p} type="date" defaultValue={values?.incorporationDate ?? ""} />}</F>
      </div>
      <F label="Registered address" name="registeredAddress">{(p) => <Textarea {...p} rows={2} maxLength={500} defaultValue={values?.registeredAddress ?? ""} />}</F>
      <label className="flex items-center gap-2 text-[13px] text-ink-2"><input type="checkbox" name="isPrimary" defaultChecked={values?.isPrimary} className="accent-forest" /> Primary (parent / main operating) entity</label>
      <div><Submit>{edit ? "Save entity" : "Add entity"}</Submit></div>
    </ActionForm>
  );
}

export function RelationshipForm({ entityId, others }: { entityId: string; others: { id: string; legalName: string }[] }) {
  if (!others.length) return <p className="text-xs text-muted">Add another entity to record group relationships.</p>;
  return (
    <ActionForm action={addRelationshipAction} className="gap-3">
      <input type="hidden" name="parentEntityId" value={entityId} />
      <input type="hidden" name="returnTo" value={entityId} />
      <F label="This entity owns / controls" name="childEntityId" required>{(p) => <Select {...p}>{others.map((o) => <option key={o.id} value={o.id}>{o.legalName}</option>)}</Select>}</F>
      <div className="grid grid-cols-2 gap-2">
        <F label="Relationship" name="relationshipType" required>{(p) => <Select {...p}><option value="SUBSIDIARY">Subsidiary</option><option value="BRANCH">Branch</option><option value="JOINT_VENTURE">Joint venture</option><option value="AFFILIATE">Affiliate</option></Select>}</F>
        <F label="Ownership %" name="ownershipPercentage">{(p) => <Input {...p} type="number" step="0.01" min="0.01" max="100" />}</F>
      </div>
      <div><Submit variant="secondary" size="sm">Add relationship</Submit></div>
    </ActionForm>
  );
}

export function ProfileForm({ values, jurisdictions, canEdit }: { values: Record<string, string | number | null>; jurisdictions: J[]; canEdit: boolean }) {
  const v = (k: string) => (values[k] ?? "") as string;
  return (
    <ActionForm action={saveProfileAction} resetOnSuccess={false}>
      <input type="hidden" name="version" value={String(values.version)} />
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <F label="Registered legal name" name="legalName">{(p) => <Input {...p} defaultValue={v("legalName")} maxLength={200} />}</F>
          <F label="Trading name" name="tradingName">{(p) => <Input {...p} defaultValue={v("tradingName")} maxLength={200} />}</F>
          <F label="Registration number" name="registrationNumber">{(p) => <Input {...p} defaultValue={v("registrationNumber")} maxLength={100} />}</F>
          <F label="Headquarters" name="headquartersJurisdiction">{(p) => <Select {...p} defaultValue={v("headquartersJurisdiction")}><option value="">Not specified</option>{jurisdictions.map((j) => <option key={j.code} value={j.code}>{j.name}</option>)}</Select>}</F>
          <F label="Industry" name="industry">{(p) => <Input {...p} defaultValue={v("industry")} maxLength={120} />}</F>
          <F label="Website" name="website">{(p) => <Input {...p} type="url" defaultValue={v("website")} placeholder="https://" maxLength={300} />}</F>
          <F label="Fiscal year ends" name="fiscalYearEndMonth">
            {(p) => <Select {...p} defaultValue={v("fiscalYearEndMonth")}><option value="">Not specified</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, i, 1)))}</option>)}</Select>}
          </F>
        </div>
        <F label="About the company" name="description">{(p) => <Textarea {...p} rows={4} defaultValue={v("description")} maxLength={2000} />}</F>
        {canEdit && <div><Submit>Save profile</Submit></div>}
      </fieldset>
    </ActionForm>
  );
}
