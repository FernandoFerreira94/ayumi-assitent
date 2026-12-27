import type { BrowserContext, Fixtures } from "@playwright/test";
import postgres from "postgres";
import { comPlaca } from "./sem-webgl2";

/**
 * Um teste de vidro por vez, entre arquivos e projetos. No CI o WebGL roda em software: dois ao mesmo tempo deixam a
 * página tão lenta que o aviso some (6 s) antes de o teste tocar nele. A espera tem tempo próprio e não gasta o do teste.
 */
export const umPorVez: Fixtures<{ vezDoVidro: void }, object, { context: BrowserContext }> = {
  // Sem isto o app vê que o CI não tem placa de vídeo e deixa o vidro no fundo do CSS
  context: async ({ context }, usar) => {
    await comPlaca(context);
    await usar(context);
  },
  vezDoVidro: [
    async ({}, use) => {
      const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
      await sql`select pg_advisory_lock(hashtext('e2e-vidro-vez'))`;
      await use();
      await sql.end(); // fechar a conexão solta a vez
    },
    { auto: true, timeout: 240_000 },
  ],
};
