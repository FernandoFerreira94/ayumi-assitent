/* eslint-disable @typescript-eslint/no-require-imports -- script Node (CommonJS) rodado no build da imagem */
// Devolve as notificações do celular com o número conectado. Falha o build se o arquivo mudou.
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const files = execSync("find / -path /proc -prune -o -path '*/node_modules/baileys/lib/Socket/socket.js' -print", {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);
if (!files.length) throw new Error("socket.js do Baileys não encontrado");

// O Baileys 7.0.0-rc.9 manda <presence> sem `type` em todo creds.update (mesmo sem `me`), e o WhatsApp lê isso
// como "online": o celular para de notificar. Só anunciar quando há nome novo, sem marcar online.
const PATCHES = [
  ["        if (creds.me?.name !== name) {\n", "        if (name && creds.me?.name !== name) {\n"],
  ["                attrs: { name: name }\n", "                attrs: { name: name, type: config.markOnlineOnConnect ? 'available' : 'unavailable' }\n"],
];

for (const file of files) {
  const pkg = JSON.parse(fs.readFileSync(path.join(file, "../../../package.json"), "utf8"));
  if (pkg.version !== "7.0.0-rc.9") throw new Error(`Baileys ${pkg.version} em ${file}: revisar a correção`);
  let src = fs.readFileSync(file, "utf8");
  if (src.includes(PATCHES[0][1])) continue;
  for (const [from, to] of PATCHES) {
    if (!src.includes(from)) throw new Error(`Âncora não encontrada em ${file}`);
    src = src.replace(from, to);
  }
  fs.writeFileSync(file, src);
  console.log(`corrigido: ${file}`);
}
