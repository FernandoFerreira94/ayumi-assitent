/*
 * Gera site/public/js/m3.js (motor 3D dos mascotes e cenas) a partir de site/src/3d.
 *   pnpm site:3d            grava o arquivo
 *   pnpm site:3d --check    sai com 1 se o arquivo gravado estiver diferente do gerado
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ENTRADA = "site/src/3d/entry.js";
const SAIDA = "site/public/js/m3.js";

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
    loader: { ".json": "json" },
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
      console.error(`${SAIDA} está diferente da fonte: rode pnpm site:3d`);
      process.exit(1);
    }
    console.log(`${SAIDA} em dia`);
  } else {
    writeFileSync(SAIDA, codigo);
    console.log(`${SAIDA} (${codigo.length} bytes)`);
  }
}
