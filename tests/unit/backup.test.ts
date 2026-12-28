import { describe, expect, it } from "vitest";
import { gunzipSync } from "node:zlib";
import { backupKey, dumpStream, expiredKeys } from "@/lib/backup";

describe("backup", () => {
  it("monta a chave por ano/mês com horário UTC", () => {
    expect(backupKey(new Date("2026-11-05T03:00:00.123Z"))).toBe("backups/2026/11/assist-2026-11-05T03-00-00Z.sql.gz");
  });
  it("só expira o que passou da retenção e ignora nomes estranhos", () => {
    const now = new Date("2026-11-20T03:00:00Z");
    const keys = [
      "backups/2026/11/assist-2026-11-01T03-00-00Z.sql.gz", // 19 dias → expira
      "backups/2026/11/assist-2026-11-10T03-00-00Z.sql.gz", // 10 dias → fica
      "backups/manual-importante.sql.gz", // fora do padrão → fica
    ];
    expect(expiredKeys(keys, now, 14)).toEqual([keys[0]]);
  });
});

describe("dumpStream", () => {
  const read = async (s: NodeJS.ReadableStream) => {
    const chunks: Buffer[] = [];
    for await (const c of s) chunks.push(c as Buffer);
    return gunzipSync(Buffer.concat(chunks)).toString();
  };
  it("entrega a saída do comando em gzip", async () => {
    expect(await read(dumpStream("sh", ["-c", "printf 'select 1;'"]))).toBe("select 1;");
  });
  // Sem isso um dump cortado no meio vai para o bucket com cara de backup bom
  it("dá erro no stream quando o comando falha depois de escrever parte", async () => {
    await expect(read(dumpStream("sh", ["-c", "printf 'metade'; exit 3"]))).rejects.toThrow("sh falhou (3)");
  });
  it("dá erro no stream quando o comando não existe", async () => {
    await expect(read(dumpStream("pg_dump-que-nao-existe", []))).rejects.toThrow("ENOENT");
  });
});
