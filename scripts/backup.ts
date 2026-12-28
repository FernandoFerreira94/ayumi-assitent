// Backup diário: pg_dump → gzip → Bucket S3 (Railway). Rodar como cron do Railway: `pnpm backup`.
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { sendNtfy } from "../src/features/admin/ntfy";
import { backupKey, dumpStream, expiredKeys } from "../src/lib/backup";
import { log } from "../src/lib/log";

const need = (n: string) => {
  const v = process.env[n];
  if (!v) throw new Error(`${n} não configurada`);
  return v;
};

async function main() {
  const db = need("DATABASE_URL");
  const bucket = need("BACKUP_BUCKET");
  const keepDays = Number(process.env.BACKUP_KEEP_DAYS ?? 14);
  const s3 = new S3Client({
    region: process.env.BACKUP_REGION ?? "auto",
    endpoint: need("BACKUP_ENDPOINT"),
    forcePathStyle: true,
    credentials: { accessKeyId: need("BACKUP_ACCESS_KEY_ID"), secretAccessKey: need("BACKUP_SECRET_ACCESS_KEY") },
  });

  const now = new Date();
  const key = backupKey(now);
  // Com os GRANTs (sem --no-privileges): sem eles o app_user não lê nada no banco restaurado
  const body = dumpStream("pg_dump", ["--no-owner", db]);
  await new Upload({ client: s3, params: { Bucket: bucket, Key: key, Body: body } }).done();
  log("info", "backup_ok", { key });

  // retenção
  const listed = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: "backups/" }));
  const old = expiredKeys((listed.Contents ?? []).map((o) => o.Key!).filter(Boolean), now, keepDays);
  if (old.length) {
    await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: old.map((Key) => ({ Key })) } }));
    log("info", "backup_pruned", { removed: old.length });
  }
}

main().catch(async (e) => {
  log("error", "backup_failed", { err: String(e) });
  // Backup que falha calado só é descoberto no dia em que precisa dele
  await sendNtfy(
    { title: "Bubbly Admin · atenção", body: "O backup diário do banco falhou. Confira o serviço de backup no Railway.", url: "/admin" },
    undefined,
    undefined,
    { tags: "floppy_disk", priority: "high" },
  );
  process.exit(1);
});
