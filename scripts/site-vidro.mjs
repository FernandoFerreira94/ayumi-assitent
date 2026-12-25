/*
 * Gera site/public/js/vidro.js (Liquid Glass do site) a partir de site/src/vidro e da biblioteca do app.
 *   pnpm site:vidro            grava o arquivo
 *   pnpm site:vidro --check    sai com 1 se o arquivo gravado estiver diferente do gerado
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ENTRADA = "site/src/vidro/entrada.tsx";
const SAIDA = "site/public/js/vidro.js";

/** Um arquivo só (IIFE), sem comentários de licença, para o Caddy servir como asset comum. */
export async function buildBundle() {
  const r = await build({
    entryPoints: [ENTRADA],
    bundle: true,
    minify: true,
    format: "iife",
    target: "es2022",
    write: false,
    legalComments: "none",
    jsx: "automatic",
    alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  return r.outputFiles[0].text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const codigo = await buildBundle();
  if (process.argv.includes("--check")) {
    let atual = "";
    try {
      atual = readFileSync(SAIDA, "utf8");
    } catch {}
    if (atual !== codigo) {
      console.error(`${SAIDA} está diferente da fonte: rode pnpm site:vidro`);
      process.exit(1);
    }
    console.log(`${SAIDA} em dia`);
  } else {
    writeFileSync(SAIDA, codigo);
    console.log(`${SAIDA} (${codigo.length} bytes)`);
  }
}
