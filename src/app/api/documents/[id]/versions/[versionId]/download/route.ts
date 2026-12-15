import { NextResponse } from "next/server";
import { getOrgContext } from "@/server/tenancy/context";
import { readVersionForDownload } from "@/server/domain/documents";
import { NotFoundError, UserError } from "@/server/actions";
import { logger } from "@/server/observability/logger";

/** Authenticated, authorised, integrity-verified download. No public or permanent URLs exist. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; versionId: string }> }) {
  const ctx = await getOrgContext();
  if (!ctx) return new NextResponse("Unauthorised", { status: 401 });
  const { id, versionId } = await params;
  try {
    const f = await readVersionForDownload({ userId: ctx.user.id, role: ctx.role, orgId: ctx.orgId }, id, versionId);
    const ascii = f.filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    return new NextResponse(Buffer.from(f.bytes), {
      headers: {
        "Content-Type": f.mime,
        "Content-Length": String(f.bytes.byteLength),
        "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (e) {
    if (e instanceof NotFoundError) return new NextResponse("Not found", { status: 404 });
    if (e instanceof UserError) return new NextResponse(e.message, { status: 409 });
    logger.error("download_failed", { error: e });
    return new NextResponse("Download failed", { status: 500 });
  }
}
