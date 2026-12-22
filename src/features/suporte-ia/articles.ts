import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

export type ArticleAudience = "dono" | "staff" | "interessado";
export type ArticleHit = { slug: string; title: string; body: string };

/** Palavras que não dizem o assunto (já sem acento). */
const STOPWORDS = new Set(
  ("a o as os e de do da dos das em no na nos nas um uma uns umas para pra pro por com sem que se " +
    "eu me meu minha voce vc ele ela isso esse essa este esta aqui ai la ja nao sim mais muito " +
    "como faco faz fazer onde quando qual quais porque pq ou tem ter tenho quero queria preciso " +
    "consigo posso pode oi ola bom boa dia tarde noite obrigada obrigado tudo bem gente favor e e ate")
    .split(/\s+/),
);

/** Jeito que a usuária escreve → termo que está nos artigos. */
const SYNONYMS: Record<string, string[]> = {
  marcar: ["agendar"],
  marco: ["marcar", "agendar"],
  agendo: ["agendar"],
  conecto: ["conectar"],
  conecta: ["conectar"],
  ligar: ["conectar"],
  zap: ["whatsapp"],
  whats: ["whatsapp"],
  wpp: ["whatsapp"],
  custa: ["preco", "valor"],
  pagar: ["plano", "cobranca"],
  desmarcar: ["cancelar"],
  funcionaria: ["equipe", "profissional"],
  entrar: ["login", "senha"],
};

export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Termos do assunto: só [a-z0-9], sem palavras vazias, com sinônimos, sem repetir. */
export function normalizeQuery(q: string): string[] {
  const out = new Set<string>();
  for (const w of normalizeText(q).split(" ")) {
    if (!w || w.length < 2 || STOPWORDS.has(w)) continue;
    out.add(w);
    for (const s of SYNONYMS[w] ?? []) out.add(s);
  }
  return [...out];
}

const AUDIENCES: Record<ArticleAudience, string[]> = {
  dono: ["todos", "dono"],
  staff: ["todos"],
  // Número não reconhecido também é de quem já tem conta em outro telefone: o passo a passo é público
  interessado: ["todos", "interessado", "dono"],
};

/**
 * Ordena por quantas palavras-chave do artigo casaram (palavra ou frase inteira) e depois por ts_rank.
 * Tudo vai parametrizado; o tsquery só recebe termos [a-z0-9] unidos por "|".
 */
export async function searchArticles(query: string, audience: ArticleAudience, limit = 3): Promise<ArticleHit[]> {
  const terms = normalizeQuery(query);
  if (!terms.length) return [];
  const padded = ` ${normalizeText(query)} ${terms.join(" ")} `;
  const tsq = terms.join(" | ");
  // lista vai como um texto só: o drizzle abriria um array JS em vários parâmetros
  const audiences = AUDIENCES[audience].join(",");
  const rows = await getDb().execute<ArticleHit & { hits: number; rank: number }>(sql`
    select slug, title, body, hits, rank from (
      select a.slug, a.title, a.body,
        (select count(*)::int from unnest(a.keywords) k
          where ${padded}::text like '% ' || lower(support_unaccent(k)) || ' %') as hits,
        ts_rank(to_tsvector('portuguese', support_unaccent(a.title || ' ' || a.body)),
                to_tsquery('portuguese', ${tsq}::text)) as rank
      from support_articles a
      where a.active and a.audience = any(string_to_array(${audiences}::text, ','))
    ) s
    where hits > 0 or rank > 0
    order by hits desc, rank desc, slug
    limit ${Math.max(1, Math.min(limit, 10))}::int`);
  return rows.map(({ slug, title, body }) => ({ slug, title, body }));
}
