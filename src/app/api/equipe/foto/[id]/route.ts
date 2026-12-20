import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { professionals } from "@/db/schema";
import { imageType } from "@/features/team/photo";
import { requireTenant } from "@/lib/tenant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Foto do profissional, só para quem é do mesmo estabelecimento (RLS em `professionals`). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { tenantId } = await requireTenant();
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select({ photo: professionals.photo, at: professionals.photoUpdatedAt })
      .from(professionals)
      .where(eq(professionals.id, id)),
  );
  const type = row?.photo ? imageType(row.photo) : null;
  if (!row?.photo || !type) return new Response(null, { status: 404 });
  const etag = `"${row.at?.getTime() ?? 0}"`;
  const headers = { "Cache-Control": "private, max-age=86400", ETag: etag };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(row.photo), {
    headers: { ...headers, "Content-Type": type, "X-Content-Type-Options": "nosniff" },
  });
}
