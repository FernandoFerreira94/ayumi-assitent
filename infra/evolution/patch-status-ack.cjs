/* eslint-disable @typescript-eslint/no-require-imports -- script Node (CommonJS) rodado no build da imagem */
// Confirma (ack) as stanzas <status> no Baileys da Evolution 2.3.7. Falha o build se o arquivo mudou.
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const files = execSync("find / -path /proc -prune -o -path '*/node_modules/baileys/lib/Socket/messages-recv.js' -print", {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);
if (!files.length) throw new Error("messages-recv.js do Baileys não encontrado");

const ANCHOR = `    ws.on('CB:notification', async (node) => {
        await processNode('notification', node, 'handling notification', handleNotification);
    });
`;
const PATCH = `    // Correção (issue evolution-api #2778): confirma stanzas <status> para o WhatsApp não derrubar a conexão
    ws.on('CB:status', (node) => {
        sendMessageAck(node).catch(error => onUnexpectedError(error, 'acking status stanza'));
    });
`;

for (const file of files) {
  const pkg = JSON.parse(fs.readFileSync(path.join(file, "../../../package.json"), "utf8"));
  if (pkg.version !== "7.0.0-rc.9") throw new Error(`Baileys ${pkg.version} em ${file}: revisar a correção`);
  const src = fs.readFileSync(file, "utf8");
  if (src.includes("'CB:status'")) continue;
  if (!src.includes(ANCHOR)) throw new Error(`Âncora não encontrada em ${file}`);
  fs.writeFileSync(file, src.replace(ANCHOR, ANCHOR + PATCH));
  console.log(`corrigido: ${file}`);
}
