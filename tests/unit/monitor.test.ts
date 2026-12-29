// @vitest-environment node
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";

describe("scripts/monitor.sh", () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  /** Servidor que responde a saúde com os status da lista (o último se repete) e anota os avisos. */
  async function rodar(statuses: number[]) {
    const avisos: string[] = [];
    server = createServer((req, res) => {
      if (req.method !== "POST") return void res.writeHead(statuses.length > 1 ? statuses.shift()! : statuses[0]).end();
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        avisos.push(body);
        res.end();
      });
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const env = { PATH: process.env.PATH, ESPERA: "0", NTFY_TOPIC_URL: `${base}/topico`, NO_PROXY: "127.0.0.1" };
    const code = await new Promise<number>((r) =>
      execFile("sh", ["scripts/monitor.sh", `${base}/api/health`], { env: env as unknown as NodeJS.ProcessEnv }, (e) => r(e ? Number(e.code) : 0)),
    );
    return { code, avisos };
  }

  it("app respondendo: sai 0 sem aviso", async () => {
    expect(await rodar([200])).toEqual({ code: 0, avisos: [] });
  });
  it("app fora nas 3 tentativas: sai 1 e avisa uma vez", async () => {
    expect(await rodar([503])).toEqual({ code: 1, avisos: ["O app da Bubbly não está respondendo."] });
  });
  it("queda curta (deploy) não gera alarme", async () => {
    expect(await rodar([503, 200])).toEqual({ code: 0, avisos: [] });
  });
});
