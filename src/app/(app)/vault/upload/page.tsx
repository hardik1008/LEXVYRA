import type { Metadata } from "next";
import { loadPage } from "@/server/page";
import { readableMatterOptions } from "@/server/domain/matters";
import { DOCUMENT_TYPES } from "@/server/domain/documents";
import { env } from "@/server/env";
import { Card, PageHeader } from "@/components/ui/primitives";
import { Forbidden } from "@/components/forbidden";
import { UploadForm } from "./upload-form";

export const metadata: Metadata = { title: "Upload document" };

export default async function UploadPage({ searchParams }: { searchParams: Promise<{ matterId?: string }> }) {
  const { matterId } = await searchParams;
  const page = await loadPage("documents.upload", (tx, a) => readableMatterOptions(tx, a));
  if (!page.allowed) return <Forbidden what="uploading documents" />;
  return (
    <>
      <PageHeader eyebrow="Contracts & Vault" title="Upload a document" description="The file is validated, written to private storage, read back and fingerprinted before it becomes available." />
      <Card className="p-6 max-w-2xl"><UploadForm types={DOCUMENT_TYPES} matters={page.data} defaultMatterId={matterId} maxMb={Math.round(env.MAX_UPLOAD_BYTES / 1024 / 1024)} /></Card>
    </>
  );
}
