import { normalize } from "@/features/search/match";
import { umaLetra } from "./leitor";

type Nome = { id: string; name: string };
export type Achado<T> = { tipo: "um"; quem: T } | { tipo: "varios" | "parecidos"; quem: T[] } | { tipo: "nenhum" };

/**
 * O cliente pelo nome dito. Do mais certo ao menos: nome inteiro, todas as palavras iguais, começo das palavras e, por
 * fim, uma letra trocada. Parado no primeiro nível que achou alguém; o último sempre pergunta, mesmo com um só.
 */
export function acharPessoa<T extends Nome>(dito: string, lista: readonly T[]): Achado<T> {
  const d = normalize(dito);
  const ditas = d.split(" ").filter((w) => w && !/^(da|de|do|das|dos)$/.test(w));
  if (!ditas.length) return { tipo: "nenhum" };
  const nomes = lista.map((c) => ({ c, n: normalize(c.name), p: normalize(c.name).split(" ") }));
  const niveis = [
    nomes.filter((x) => x.n === d),
    nomes.filter((x) => ditas.every((w) => x.p.includes(w))),
    nomes.filter((x) => ditas.every((w) => w.length >= 3 && x.p.some((y) => y.startsWith(w)))),
  ];
  for (const nivel of niveis) {
    if (nivel.length === 1) return { tipo: "um", quem: nivel[0]!.c };
    if (nivel.length) return { tipo: "varios", quem: nivel.map((x) => x.c) };
  }
  const quase = nomes.filter((x) => ditas.every((w) => w.length >= 3 && x.p.some((y) => y === w || umaLetra(y, w))));
  return quase.length ? { tipo: "parecidos", quem: quase.map((x) => x.c) } : { tipo: "nenhum" };
}

const CATEGORIAS: [RegExp, string][] = [
  [/\b(aluguel|condominio|iptu)\b/, "aluguel"],
  [/\b(luz|energia|agua|internet|telefone|celular|gas|conta|contas|boleto|imposto|das|sistema|assinatura)\b/, "contas"],
  [/\b(salario|comissao|funcionari\w*|equipe|diaria|ajudante|vale)\b/, "equipe"],
  [/\b(anuncio|anuncios|trafego|marketing|panfleto|cartao de visita|instagram|divulgacao|fotos?)\b/, "marketing"],
  [/\b(produtos?|esmaltes?|tintas?|shampoo|creme|laminas?|toalhas?|algodao|luvas?|agulhas?|material|materiais|acetona|cera|cilios|gel|po|oleo|estoque|descartave(l|is))\b/, "produtos"],
];
/** Categoria padrão pela descrição; sem pista, "outros". */
export const categoriaDe = (descricao: string): string => CATEGORIAS.find(([re]) => re.test(normalize(descricao)))?.[1] ?? "outros";
