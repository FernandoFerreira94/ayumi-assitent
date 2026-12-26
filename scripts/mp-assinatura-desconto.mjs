/*
 * Prova manual, com credenciais de TESTE do Mercado Pago, do desconto da proposta ao cancelar: baixar o valor de uma
 * assinatura já paga, pausar, tentar mudar pausada (o MP deve recusar com 400), retomar e conferir a cobrança seguinte.
 *   node --env-file=.env.local scripts/mp-assinatura-desconto.mjs ler <id>
 *   node --env-file=.env.local scripts/mp-assinatura-desconto.mjs baixar <id> [valor, padrão 33.91]
 *   node --env-file=.env.local scripts/mp-assinatura-desconto.mjs pausar <id>
 *   node --env-file=.env.local scripts/mp-assinatura-desconto.mjs retomar <id>
 * Passa se há UMA cobrança, com o valor baixado, não antes do fim dos 14 dias, e a seguinte é um mês depois.
 * Lê só MP_TEST_ACCESS_TOKEN, nunca o token de produção. Não imprime token nem e-mail.
 */
const API = "https://api.mercadopago.com";
/** 39,90 com 15% em uma mensalidade, arredondado para baixo. */
const VALOR_COM_DESCONTO = "33.91";
/** Mesmo formato aceito pelo app: o id nunca pode montar outro caminho na URL. */
const MP_ID = /^[A-Za-z0-9-]{1,64}$/;
const VALOR = /^\d{1,5}(\.\d{1,2})?$/;
const USO = `Uso: node --env-file=.env.local scripts/mp-assinatura-desconto.mjs <ler|baixar|pausar|retomar> <id> [valor]`;

const token = process.env.MP_TEST_ACCESS_TOKEN?.trim();
/** Tira da tela o token e qualquer e-mail que a API repita numa mensagem de erro. */
const limpar = (texto) => {
  const semToken = token ? String(texto).split(token).join("[oculto]") : String(texto);
  return semToken.replace(/[^\s@"']+(@|%40)[^\s@"']+/gi, "[oculto]");
};

async function chamar(path, { method = "GET", body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${token}` },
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

async function ler(id) {
  const a = await chamar(`/preapproval/${id}`);
  console.log(`status: ${a.status}`);
  console.log(`valor: ${a.auto_recurring?.transaction_amount ?? "-"}`);
  console.log(`next_payment_date: ${a.next_payment_date ?? "-"}`);

  const { results } = await chamar(`/authorized_payments/search?preapproval_id=${id}`);
  // Sem a lista não dá para afirmar quantas cobranças houve
  if (!Array.isArray(results)) throw new Error("Resposta fora do padrão: a busca de cobranças veio sem a lista results.");
  console.log(`cobranças: ${results.length}`);
  for (const c of results) {
    console.log(
      `  id=${c.id} status=${c.status} valor=${c.transaction_amount} debit_date=${c.debit_date ?? "-"} ` +
        `pagamento=${c.payment?.status ?? "-"} (${c.payment?.status_detail ?? "-"})`,
    );
  }
}

/** Mesmo corpo que o adaptador do app envia; depois relê, para mostrar como o MP ficou. */
async function mudar(id, body) {
  await chamar(`/preapproval/${id}`, { method: "PUT", body });
  await ler(id);
}

/** Devolve a ação pedida, ou null quando os argumentos não fecham. */
function acao([comando, id, valor, ...resto]) {
  if (!id || !MP_ID.test(id) || resto.length > 0) return null;
  if (comando === "baixar") {
    const novo = valor ?? VALOR_COM_DESCONTO;
    if (!VALOR.test(novo)) return null;
    return () => mudar(id, { auto_recurring: { transaction_amount: novo, currency_id: "BRL" } });
  }
  if (valor !== undefined) return null;
  if (comando === "ler") return () => ler(id);
  if (comando === "pausar") return () => mudar(id, { status: "paused" });
  if (comando === "retomar") return () => mudar(id, { status: "authorized" });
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
