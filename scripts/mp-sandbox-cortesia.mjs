// Teste no SANDBOX do Mercado Pago: a cortesia pausa a assinatura e, ao acabar, a cobrança volta?
// Usa o token do vendedor de TESTE (MP_BILLING_ACCESS_TOKEN) e exige MP_BILLING_SANDBOX=1, para nunca rodar com o da conta real.
//   node --env-file=.env.test.local scripts/mp-sandbox-cortesia.mjs criar <e-mail do comprador de teste>
//   node --env-file=.env.test.local scripts/mp-sandbox-cortesia.mjs ver <id>
//   node --env-file=.env.test.local scripts/mp-sandbox-cortesia.mjs pausar <id>
//   node --env-file=.env.test.local scripts/mp-sandbox-cortesia.mjs retomar <id>
// Não imprime token nem dados do comprador: só status, datas e valores.
const API = "https://api.mercadopago.com";
const token = process.env.MP_BILLING_ACCESS_TOKEN;
if (process.env.MP_BILLING_SANDBOX !== "1") throw new Error("defina MP_BILLING_SANDBOX=1 (só sandbox)");
if (!token) throw new Error("MP_BILLING_ACCESS_TOKEN do vendedor de teste não definido");

const [cmd, arg] = process.argv.slice(2);
const ID = /^[A-Za-z0-9-]{1,64}$/;

async function call(path, method = "GET", body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await res.json().catch(() => ({}));
  // Só o código do erro: a mensagem do MP pode trazer e-mail
  if (!res.ok) throw new Error(`MP ${res.status} ${j?.error ?? ""} ${j?.message?.slice?.(0, 80) ?? ""}`);
  return j;
}

async function ver(id) {
  const p = await call(`/preapproval/${id}`);
  const pays = await call(`/authorized_payments/search?preapproval_id=${id}`).catch(() => ({ results: [] }));
  console.log({
    agora: new Date().toISOString(),
    status: p.status,
    proxima_cobranca: p.next_payment_date ?? null,
    valor: p.auto_recurring?.transaction_amount,
    cobrancas: (pays.results ?? []).map((r) => ({
      status: r.status,
      pagamento: r.payment?.status ?? null,
      data: r.debit_date ?? r.date_created ?? null,
      valor: r.transaction_amount,
    })),
  });
}

if (cmd === "criar") {
  if (!arg) throw new Error("informe o e-mail do comprador de teste");
  const j = await call("/preapproval", "POST", {
    reason: "Bubbly · teste de cortesia (sandbox)",
    external_reference: `sandbox-${Date.now()}`,
    payer_email: arg,
    back_url: "https://app.bubbly.app.br/ajustes/plano?voltou=1",
    status: "pending",
    auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: "5.00", currency_id: "BRL" },
  });
  console.log({ id: j.id, abrir_para_pagar: j.init_point });
} else if (["ver", "pausar", "retomar"].includes(cmd)) {
  if (!ID.test(arg ?? "")) throw new Error("id inválido");
  if (cmd === "pausar") await call(`/preapproval/${arg}`, "PUT", { status: "paused" });
  if (cmd === "retomar") await call(`/preapproval/${arg}`, "PUT", { status: "authorized" });
  await ver(arg);
} else {
  console.error("uso: criar <e-mail> | ver <id> | pausar <id> | retomar <id>");
  process.exit(1);
}
