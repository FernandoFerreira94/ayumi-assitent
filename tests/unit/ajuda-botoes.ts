/** Lê os botões escritos nas telas do app: o nome que cada um mostra e o `data-ajuda`, se tiver. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

/** Fora: página do cliente, login, entrada, /admin e peças da biblioteca. */
const FORA =
  /\/admin|liquid-glass|app\/(s|p|c|login|convite|entrar|redefinir-senha|sem-acesso|assinar|primeiro-acesso|boas-vindas|mapa|\(print\))\/|global-error|not-found|features\/onboarding|team\/setup|AdminTicketSheet|SuggestionCard|NoticeComposer|SupportPhoneForm|suporte-ia|comandos-dono\/ui|PayClient|PayPage|features\/ajuda-acoes/;
const TAG = /^(button|\w*(Button|Botao|Trigger|Btn)\w*|Gatilho|GlassMenuItem)$/;

export type BotaoDoCodigo = { onde: string; nomes: string[]; ajuda: string | null };

const arquivos = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    const p = join(dir, f.name);
    return f.isDirectory() ? arquivos(p) : p.endsWith(".tsx") ? [p] : [];
  });

/** Os textos fixos de um trecho de JSX (os dois lados de um `?:`; o direito de um `&&`). */
function textos(n: ts.Node): string[] {
  const r: string[] = [];
  const anda = (x: ts.Node) => {
    if (ts.isJsxAttributes(x) || ts.isCallExpression(x) || ts.isTemplateExpression(x)) return;
    if (ts.isJsxElement(x) && x.openingElement.attributes.getText().includes("aria-hidden")) return;
    if (ts.isJsxText(x) || ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x)) {
      const t = x.text.replace(/\s+/g, " ").trim();
      // Sem letra é enfeite; com "…" no fim é o botão trabalhando
      if (/\p{L}{2}/u.test(t) && !t.endsWith("…")) r.push(t);
    } else if (ts.isConditionalExpression(x)) {
      anda(x.whenTrue);
      anda(x.whenFalse);
    } else if (ts.isBinaryExpression(x) && x.operatorToken.kind !== ts.SyntaxKind.PlusToken) anda(x.right);
    else ts.forEachChild(x, anda);
  };
  anda(n);
  return r;
}

export function botoesDoCodigo(raiz = "src"): BotaoDoCodigo[] {
  const achados: BotaoDoCodigo[] = [];
  for (const f of arquivos(raiz)) {
    if (FORA.test(f)) continue;
    const s = ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const anda = (n: ts.Node) => {
      const o = ts.isJsxElement(n) ? n.openingElement : ts.isJsxSelfClosingElement(n) ? n : null;
      // "Segure para…" já usa o segurar para executar
      const tag = o?.tagName.getText().split(".").pop() ?? "";
      if (o && TAG.test(tag) && !tag.includes("Hold")) {
        const attr = (nome: string) =>
          o.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === nome);
        const marca = attr("data-ajuda")?.initializer;
        const rotulo = attr("aria-label")?.initializer;
        let nomes = rotulo ? textos(rotulo) : [];
        if (!rotulo && ts.isJsxElement(n)) nomes = n.children.flatMap(textos);
        if (!rotulo && !nomes.length) {
          const label = attr("label")?.initializer;
          if (label) nomes = textos(label);
        }
        achados.push({
          onde: `${f}:${s.getLineAndCharacterOfPosition(o.getStart()).line + 1}`,
          nomes,
          ajuda: marca ? (ts.isStringLiteral(marca) ? marca.text : marca.getText()) : null,
        });
      }
      ts.forEachChild(n, anda);
    };
    anda(s);
  }
  return achados;
}
