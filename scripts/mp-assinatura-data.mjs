/*
 * Prova manual, com credenciais de TESTE do Mercado Pago, de que uma data de início futura não cobra antes.
 *   node --env-file=.env.local scripts/mp-assinatura-data.mjs criar <email-do-comprador-de-teste> [--gratis]
 *   node --env-file=.env.local scripts/mp-assinatura-data.mjs ler <id>
 * --gratis troca a data de início por 3 dias de período grátis (auto_recurring.free_trial).
 * Lê só MP_TEST_ACCESS_TOKEN, nunca o token de produção. Não imprime token nem e-mail.
 */
import { randomUUID } from "node:crypto";

const API = "https://api.mercadopago.com";
/** Mesma volta que o app monta a partir de BETTER_AUTH_URL; fixa porque o MP não aceita localhost. */
const BACK_URL = "https://app.bubbly.app.br/ajustes/plano?voltou=1";
const DIAS = 3;
/** Mesmo formato aceito pelo app: o id nunca pode montar outro caminho na URL. */
const MP_ID = /^[A-Za-z0-9-]{1,64}$/;
const USO = `Uso:
  node --env-file=.env.local scripts/mp-assinatura-data.mjs criar <email-do-comprador-de-teste> [--gratis]
  node --env-file=.env.local scripts/mp-assinatura-data.mjs ler <id>`;

const token = process.env.MP_TEST_ACCESS_TOKEN?.trim();
/** Valores que nunca podem sair na tela, mesmo que a API os repita numa mensagem de erro. */
const segredos = [token];
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Sem diferenciar maiúsculas e também na forma codificada para URL, como a API pode devolver. */
const limpar = (texto) =>
  segredos
    .filter(Boolean)
    .flatMap((s) => [s, encodeURIComponent(s)])
    .reduce((t, s) => t.replace(new RegExp(escapar(s), "gi"), "[oculto]"), String(texto));

async function chamar(path, { method = "GET", body, idempotency } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      ...(idempotency ? { "X-Idempotency-Key": idempotency } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch((e) => {
    if (e.name === "TimeoutError") throw e;
    return null;
  });
  if (!res.ok) throw new Error(`Mercado Pago respondeu HTTP ${res.status}: ${json?.message ?? "sem mensagem"}`);
  if (!json) throw new Error(`Mercado Pago respondeu HTTP ${res.status} sem JSON`);
  return json;
}

/** Corpo igual ao de createMercadoPagoBilling().createPreapproval (plano Individual mensal). */
async function criar(email, gratis) {
  segredos.push(email);
  const id = randomUUID();
  const inicio = new Date(Date.now() + DIAS * 24 * 60 * 60 * 1000).toISOString();
  const j = await chamar("/preapproval", {
    method: "POST",
    idempotency: id,
    body: {
      reason: "Bubbly Individual",
      external_reference: id,
      payer_email: email,
      back_url: BACK_URL,
      status: "pending",
      auto_recurring: {
        frequency: 1,
        frequency_type: "months",
        transaction_amount: "39.90",
        currency_id: "BRL",
        ...(gratis ? { free_trial: { frequency: DIAS, frequency_type: "days" } } : { start_date: inicio }),
      },
    },
  });
  console.log(gratis ? `período grátis: ${DIAS} dias` : `start_date enviada: ${inicio}`);
  console.log(`id: ${j.id}`);
  console.log(`init_point: ${j.init_point}`);
}

async function ler(id) {
  const a = await chamar(`/preapproval/${id}`);
  console.log(`status: ${a.status}`);
  console.log(`next_payment_date: ${a.next_payment_date ?? "-"}`);
  console.log(`auto_recurring.start_date: ${a.auto_recurring?.start_date ?? "-"}`);
  if (a.auto_recurring?.free_trial) console.log(`auto_recurring.free_trial: ${JSON.stringify(a.auto_recurring.free_trial)}`);

  const { results } = await chamar(`/authorized_payments/search?preapproval_id=${id}`);
  // Sem a lista não dá para afirmar que não houve cobrança: "0" aqui aprovaria a prova à toa
  if (!Array.isArray(results)) throw new Error("Resposta fora do padrão: a busca de cobranças veio sem a lista results.");
  console.log(`cobranças: ${results.length}`);
  for (const c of results) {
    console.log(
      `  id=${c.id} status=${c.status} valor=${c.transaction_amount} debit_date=${c.debit_date ?? "-"} ` +
        `pagamento=${c.payment?.status ?? "-"} (${c.payment?.status_detail ?? "-"})`,
    );
  }
}

/** Devolve a ação pedida, ou null quando os argumentos não fecham. */
function acao([comando, alvo, ...resto]) {
  if (comando === "criar" && alvo?.includes("@") && resto.every((r) => r === "--gratis"))
    return () => criar(alvo, resto.length > 0);
  if (comando === "ler" && alvo && MP_ID.test(alvo) && resto.length === 0) return () => ler(alvo);
  return null;
}

const executar = acao(process.argv.slice(2));
if (!executar) {
  console.error(USO);
  process.exitCode = 1;
} else if (!token) {
  console.error("Falta MP_TEST_ACCESS_TOKEN (token de TESTE do Mercado Pago) no .env.local.");
  process.exitCode = 1;
} else {
  try {
    await executar();
  } catch (e) {
    console.error(limpar(e.name === "TimeoutError" ? "Mercado Pago não respondeu em 15 s." : e.message));
    process.exitCode = 1;
  }
}
