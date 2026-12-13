// Preenche os preços dos HTML estáticos do site a partir de src/features/billing/plans.json.
// Uso: `node scripts/site-planos.mjs` reescreve os dois HTML; `--check` só compara (sai com 1 se divergem).
// O site é servido sem build, então o preço fica escrito no HTML (legível sem JS) e este script o mantém igual ao JSON.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const NBSP = " ";

/** @param {number} cents inteiro em centavos; "R$ 39,90", e "R$ 399" quando não há centavos. */
export function formatPrice(cents) {
  const reais = Math.floor(cents / 100);
  const rest = cents % 100;
  const int = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$${NBSP}${int}${rest ? `,${String(rest).padStart(2, "0")}` : ""}`;
}

/** Chaves aceitas em data-price="...". Falha alto se o HTML pedir uma que não existe. */
function priceTable(data) {
  /** @type {Record<string, number>} */
  const t = { extra: data.extraProfessionalCents };
  for (const p of data.plans) {
    t[`${p.id}.month`] = p.monthCents;
    t[`${p.id}.year`] = p.yearCents;
    t[`${p.id}.monthEq`] = Math.round(p.yearCents / 12);
    t[`${p.id}.save`] = p.monthCents * 12 - p.yearCents;
    t[`${p.id}.ia.month`] = p.autoAgenda.monthCents;
    t[`${p.id}.ia.year`] = p.autoAgenda.yearCents;
  }
  for (const k of data.packs) t[`pack.${k.messages}`] = k.cents;
  return t;
}

/**
 * @param {string} html
 * @param {{ launchFree: boolean, extraProfessionalCents: number,
 *   plans: { id: string, name: string, available: boolean, monthCents: number, yearCents: number,
 *     autoAgenda: { monthCents: number, yearCents: number } }[],
 *   packs: { messages: number, cents: number }[] }} data
 */
export function applyPlans(html, data) {
  const table = priceTable(data);

  // <b data-price="individual.month">R$ 39,90</b>
  let out = html.replace(
    /(<([a-z0-9]+)\b[^>]*\bdata-price="([^"]+)"[^>]*>)([^<]*)(<\/\2>)/g,
    (_m, open, _tag, key, _old, close) => {
      if (!(key in table)) throw new Error(`data-price desconhecido: ${key}`);
      return `${open}${formatPrice(table[key])}${close}`;
    },
  );

  // Botão Contratar: com link para o app quando o plano está disponível no site; senão "Em breve", sem link.
  // Reescreve a partir de data-base, então ligar e desligar `available` no JSON é idempotente nos dois sentidos.
  out = out.replace(/<a\b([^>]*\bdata-plan="([^"]+)"[^>]*)>[^<]*<\/a>/g, (_m, attrs, id) => {
    const plan = data.plans.find((p) => p.id === id);
    if (!plan) throw new Error(`data-plan desconhecido: ${id}`);
    const base = attrs.match(/\bdata-base="([^"]*)"/)?.[1];
    if (base === undefined) throw new Error(`data-plan="${id}" sem data-base`);
    const clean = attrs.replace(/\s+(href="[^"]*"|aria-disabled="true"|tabindex="-1")/g, "");
    return plan.available
      ? `<a${clean} href="${base}&amp;plano=${id}&amp;ia=0&amp;periodo=m">Contratar</a>`
      : `<a${clean} aria-disabled="true" tabindex="-1">Em breve</a>`;
  });

  // Texto que só vale no lançamento grátis.
  out = out.replace(/<[a-z0-9]+\b[^>]*\bdata-launch-free\b[^>]*>/g, (tag) => {
    const clean = tag.replace(/\shidden(?=[\s>])/, "");
    return data.launchFree ? clean : clean.replace(/>$/, " hidden>");
  });

  const individual = data.plans.find((p) => p.id === "individual");
  if (!individual) throw new Error("plans.json sem o plano individual");

  // "A partir de R$ 39,90/mês" na meta description.
  out = out.replace(
    /A partir de R\$[\s ][\d.,]+\/mês/g,
    `A partir de ${formatPrice(individual.monthCents).replace(NBSP, " ")}/mês`,
  );

  // JSON-LD: oferta do Individual.
  out = out.replace(
    /(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/,
    (_m, open, body, close) => {
      const ld = JSON.parse(body);
      ld.offers = {
        "@type": "Offer",
        name: individual.name,
        price: (individual.monthCents / 100).toFixed(2),
        priceCurrency: "BRL",
        description: "Plano mensal do Bubbly",
      };
      return `${open}${JSON.stringify(ld)}${close}`;
    },
  );

  return out;
}

const PAGES = ["index.html", "barbearia.html"];

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const data = JSON.parse(readFileSync(resolve(root, "src/features/billing/plans.json"), "utf8"));
  const check = process.argv.includes("--check");
  let stale = false;
  for (const page of PAGES) {
    const file = resolve(root, "site/public", page);
    const before = readFileSync(file, "utf8");
    const after = applyPlans(before, data);
    if (before === after) continue;
    if (check) {
      stale = true;
      console.error(`site/public/${page} está desatualizado: rode node scripts/site-planos.mjs`);
    } else {
      writeFileSync(file, after);
      console.log(`site/public/${page} atualizado`);
    }
  }
  if (stale) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
