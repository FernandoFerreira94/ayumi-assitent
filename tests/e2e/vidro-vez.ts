import type { Fixtures } from "@playwright/test";
import postgres from "postgres";

/**
 * Um teste de vidro por vez, entre arquivos e projetos. No CI o WebGL roda em software: dois ao mesmo tempo deixam a
 * página tão lenta que o aviso some (6 s) antes de o teste tocar nele. A espera tem tempo próprio e não gasta o do teste.
 */
export const umPorVez: Fixtures<{ vezDoVidro: void }> = {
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
