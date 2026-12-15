import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenCheck } from "lucide-react";
import { loadPage } from "@/server/page";
import { CONTRACT_TYPES, listPlaybooks } from "@/server/domain/playbooks";
import { hasPermission } from "@/server/permissions/policy";
import { EmptyState, Notice, PageHeader, Table, td, th } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { NewPlaybook } from "./playbook-forms";

export const metadata: Metadata = { title: "Playbooks" };

export default async function Playbooks() {
  const page = await loadPage("playbooks.read", (tx, a) => listPlaybooks(tx, a));
  if (!page.allowed) return <Forbidden what="playbooks" />;
  const { ctx, data } = page;
  const canEdit = hasPermission(ctx.role, "playbooks.edit");
  return (
    <>
      <PageHeader title="Playbooks" description="Your organisation's negotiation positions, clause by clause. Activated versions are locked; changes go through a new revision." actions={canEdit && <NewPlaybook contractTypes={CONTRACT_TYPES} />} />
      <div className="mb-6"><Notice>Playbooks record internal preferences. They are not statements of law and are not legal advice.</Notice></div>
      {data.length === 0 ? (
        <EmptyState icon={<BookOpenCheck className="size-6" />} title="No playbooks yet" description={canEdit ? "Create a playbook for the contract type you negotiate most often." : "Your legal team has not published any playbooks yet."} />
      ) : (
        <Table label="Playbooks">
          <thead><tr><th className={th}>Playbook</th><th className={th}>Contract type</th><th className={th}>Active version</th><th className={th}>Positions</th></tr></thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.id} className="hover:bg-sunken/40">
                <td className={td}><Link href={`/playbooks/${p.id}`} className="font-medium hover:text-forest">{p.name}</Link>{p.hasDraft && <span className="ml-2"><StatusBadge value="DRAFT" label="Draft pending" /></span>}</td>
                <td className={td}>{p.contractType}</td>
                <td className={td}>{p.activeVersion ? `v${p.activeVersion}` : <span className="text-muted">None</span>}</td>
                <td className={td}>{p.positions}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
