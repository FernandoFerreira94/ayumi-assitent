import { spawn } from "node:child_process";
import { PassThrough, type Readable } from "node:stream";
import { createGzip } from "node:zlib";

/** Nome do arquivo de backup: backups/2026/11/assist-2026-11-05T03-00-00Z.sql.gz */
export function backupKey(now: Date): string {
  const iso = now
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z")
    .replace(/:/g, "-");
  return `backups/${iso.slice(0, 4)}/${iso.slice(5, 7)}/assist-${iso}.sql.gz`;
}

/** Chaves mais velhas que `keepDays` (pela data no nome). Nomes fora do padrão nunca são apagados. */
export function expiredKeys(keys: string[], now: Date, keepDays: number): string[] {
  const limit = now.getTime() - keepDays * 86_400_000;
  return keys.filter((k) => {
    const m = /assist-(\d{4}-\d{2}-\d{2})T/.exec(k);
    return m ? new Date(`${m[1]}T00:00:00Z`).getTime() < limit : false;
  });
}

/**
 * Saída do comando em gzip. O stream só termina bem se o comando sair com 0: quem envia para o bucket
 * recebe o erro e aborta, em vez de guardar um dump cortado como se fosse backup bom.
 */
export function dumpStream(command: string, args: string[]): Readable {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "inherit"] });
  const gzip = createGzip();
  const out = new PassThrough();
  child.on("error", (e) => out.destroy(e));
  gzip.on("error", (e) => out.destroy(e));
  child.stdout.pipe(gzip).pipe(out, { end: false });
  const gzipDone = new Promise<void>((res) => gzip.on("end", () => res()));
  child.on("close", async (code) => {
    if (code !== 0) return void out.destroy(new Error(`${command} falhou (${code})`));
    await gzipDone;
    out.end();
  });
  return out;
}
