import { readdirSync, readFileSync, statSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { CONVERTIDOS } from "@/i18n/convertidos";

const PROPS = new Set(["aria-label", "title", "placeholder", "alt", "label", "pendingLabel", "text"]);
const temLetra = (s: string) => /\p{L}{2,}/u.test(s);
/** Marca, atributos de metadados e exemplos que não mudam com o idioma. */
const MARCA = /^(bubbly|Bubbly)$/;

const arquivos = (p: string): string[] =>
  statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => arquivos(`${p}/${f}`)) : p.endsWith(".tsx") ? [p] : [];

/** Texto fixo em JSX; `// i18n-ok: motivo` na linha libera. */
function soltos(nome: string, codigo: string): string[] {
  const fonte = ts.createSourceFile(nome, codigo, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const linhas = codigo.split("\n");
  const achados: string[] = [];
  const anota = (node: ts.Node, texto: string) => {
    if (!temLetra(texto) || MARCA.test(texto.trim())) return;
    const linha = fonte.getLineAndCharacterOfPosition(node.getStart()).line;
    if (!linhas[linha]!.includes("i18n-ok:")) achados.push(`${nome}:${linha + 1} ${texto.trim()}`);
  };
  /** Textos que a expressão pode mostrar: literais soltos, em `? :` e em `||`. */
  const literais = (e: ts.Expression): void => {
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) anota(e, e.text);
    else if (ts.isTemplateExpression(e)) anota(e, [e.head.text, ...e.templateSpans.map((s) => s.literal.text)].join(" "));
    else if (ts.isConditionalExpression(e)) [e.whenTrue, e.whenFalse].forEach(literais);
    // Comparações (`tela === "you"`) não mostram texto: só `&&`, `||` e `??`
    else if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) literais(e.right);
      else if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) [e.left, e.right].forEach(literais);
    }
    else if (ts.isParenthesizedExpression(e)) literais(e.expression);
  };
  const visita = (node: ts.Node) => {
    if (ts.isJsxText(node)) anota(node, node.text.replace(/&\w+;/g, ""));
    if (ts.isJsxAttribute(node) && PROPS.has(node.name.getText()) && node.initializer) {
      if (ts.isStringLiteral(node.initializer)) anota(node, node.initializer.text);
      else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) literais(node.initializer.expression);
    }
    if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) literais(node.expression);
    ts.forEachChild(node, visita);
  };
  visita(fonte);
  return achados;
}

describe("texto solto nas telas já traduzidas", () => {
  it("a trava pega o texto fixo e aceita o traduzido", () => {
    expect(soltos("a.tsx", '<p aria-label="Fechar">Olá {x ? "sim" : t("não")}</p>')).toHaveLength(3);
    expect(soltos("b.tsx", '<p aria-label={t("fechar")}>{t("ola")} bubbly</p>')).toHaveLength(0);
    expect(soltos("c.tsx", "<p>Olá</p> // i18n-ok: nome próprio")).toHaveLength(0);
  });

  it("nada solto em CONVERTIDOS", () => {
    const achados = CONVERTIDOS.flatMap(arquivos).flatMap((f) => soltos(f, readFileSync(f, "utf8")));
    expect(achados).toEqual([]);
  });
});
