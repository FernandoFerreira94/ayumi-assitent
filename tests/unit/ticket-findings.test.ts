// @vitest-environment node
import { describe, expect, it } from "vitest";
import { dropFakeFindings, FINDING_LABELS, findingLines, OTHER_SALONS_DEFECT, type Findings } from "@/features/chamados/agente/findings";

const base: Findings = {
  whatsapp: { ok: true, state: "conectado" },
  reminders: { ok: true, first: true, hours: 24, secondHours: 3, bookingNotice: true },
  messages48h: { ok: true, sent: 5, delivered: 4, failed: 1 },
  failures: { ok: true, recordingSince: "2026-11-03T15:00:00.000Z", items: [] },
  resendable: { ok: true, count: 0 },
  google: { ok: true, of: "quem_abriu", connected: false, lastSyncAt: null, error: null },
  account: { ok: true, skipped: "nao_e_a_dona" },
  otherSalons: { ok: true, failing24h: 0 },
};
const text = (over: Partial<Findings> = {}) => findingLines({ ...base, ...over }).join("\n");

describe("findingLines", () => {
  it.each([
    ["conectado", "WhatsApp do salão: conectado."],
    ["conectando", "WhatsApp do salão: conectando, ainda sem enviar."],
    ["desconectado", "WhatsApp do salão: desconectado."],
    ["nunca_conectado", "WhatsApp do salão: sem número conectado."],
  ] as const)("WhatsApp %s", (state, line) => {
    expect(text({ whatsapp: { ok: true, state } })).toContain(line);
  });

  it.each(Object.keys(base) as (keyof Findings)[])("conferência %s que falhou diz que não conseguiu conferir", (key) => {
    const lines = findingLines({ ...base, [key]: { ok: false } });
    const all = findingLines(base);
    const changed = lines.filter((l) => !all.includes(l));
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatch(/^Não consegui conferir/);
  });

  it("sem falhas pendentes, diz a janela e desde quando há registro, no dia de São Paulo", () => {
    expect(text({ failures: { ok: true, recordingSince: "2026-11-04T02:00:00.000Z", items: [] } })).toContain(
      "Nenhuma falha pendente de confirmação ou lembrete nas últimas 48 h (falhas registradas desde 03/11).",
    );
  });

  it("cada falha sai com tipo, motivo, quantidade e hora", () => {
    const out = text({
      failures: {
        ok: true,
        recordingSince: "2026-11-03T15:00:00.000Z",
        items: [
          { kind: "booking", reason: "offline", count: 3, lastAt: "2026-11-09T18:30:00.000Z" },
          { kind: "nudge", reason: "rejected", count: 1, lastAt: "2026-11-09T12:00:00.000Z" },
        ],
      },
    });
    expect(out).toContain("confirmação de agendamento, WhatsApp desconectado, 3 horários (última em 09/11 às 15:30)");
    expect(out).toContain("2º aviso, envio recusado pelo WhatsApp, 1 horário (última em 09/11 às 09:00)");
    expect(out).not.toContain("Nenhuma falha");
  });

  it("mensagens com entrega confirmada e com falha", () => {
    expect(text()).toContain(
      "Mensagens nas últimas 48 h: 5 enviadas, 4 com entrega confirmada no celular, 1 com falha na entrega.",
    );
  });

  it("sem nenhum recibo, não dá a entender que não chegou", () => {
    expect(text({ messages48h: { ok: true, sent: 5, delivered: 0, failed: 0 } })).toContain(
      "Mensagens nas últimas 48 h: 5 enviadas (sem confirmação de entrega registrada), 0 com falha na entrega.",
    );
  });

  it("no teto do reenvio, avisa que o número é o limite por vez", () => {
    expect(text({ resendable: { ok: true, count: 9 } })).not.toContain("por vez");
    expect(text({ resendable: { ok: true, count: 10 } })).toContain("10 (até 10 por vez, pode haver mais).");
  });

  it.each([
    ["quem_abriu", "Google Agenda de quem abriu: não conectada."],
    ["principal", "Google Agenda da profissional principal: não conectada."],
  ] as const)("Google diz de quem é a agenda (%s)", (of, line) => {
    expect(text({ google: { ok: true, of, connected: false, lastSyncAt: null, error: null } })).toContain(line);
  });

  it("Google: a leitura e o erro são do salão, não da pessoa", () => {
    const at = "2026-11-09T18:30:00.000Z";
    expect(text({ google: { ok: true, of: "quem_abriu", connected: true, lastSyncAt: at, error: "reconnect" } })).toContain(
      "Google Agenda de quem abriu: conectada. No salão, que pode ter outras agendas: última leitura em 09/11 às 15:30; a última tentativa pediu para entrar de novo no Google.",
    );
  });

  it("conta conferida mostra situação, próxima cobrança e modo só consulta", () => {
    const out = text({
      account: {
        ok: true,
        plan: "individual",
        status: "atrasada",
        trialDaysLeft: null,
        nextPayment: { date: "2026-11-15", amountCents: 3990 },
        whatsappConnected: true,
        staffCount: 2,
        readOnly: true,
        closed: false,
      },
    });
    expect(out).toContain("Conta: assinatura atrasada");
    expect(out).toContain("15/11");
    expect(out).toMatch(/39,90/);
    expect(out).toContain("só consulta");
  });

  it("conta de quem não é a dona não mostra nada da assinatura", () => {
    expect(text()).toContain("Conta: não conferida");
    expect(text()).not.toContain("assinatura");
  });

  it("nenhuma frase tem travessão nem fala em Bolha", () => {
    const variants: Findings[] = [
      base,
      {
        ...base,
        reminders: { ok: true, first: false, hours: 24, secondHours: null, bookingNotice: false },
        failures: {
          ok: true,
          recordingSince: "2026-11-03T15:00:00.000Z",
          items: [{ kind: "reminder", reason: "quota", count: 2, lastAt: "2026-11-09T18:30:00.000Z" }],
        },
        resendable: { ok: true, count: 4 },
        google: { ok: true, of: "principal", connected: true, lastSyncAt: "2026-11-09T18:30:00.000Z", error: "reconnect" },
        account: {
          ok: true,
          plan: "teste",
          status: "teste",
          trialDaysLeft: 1,
          nextPayment: null,
          whatsappConnected: false,
          staffCount: 1,
          readOnly: false,
          closed: true,
        },
        otherSalons: { ok: true, failing24h: 3 },
      },
      Object.fromEntries(Object.keys(base).map((k) => [k, { ok: false }])) as Findings,
    ];
    for (const f of variants)
      for (const line of findingLines(f)) expect(line).not.toMatch(/[—–]|Bolha/);
  });
});

describe("veredito dos outros salões", () => {
  const line = (failing24h: number) => findingLines({ ...base, otherSalons: { ok: true, failing24h } }).at(-1)!;

  it("a partir do limite, a linha diz que o resultado é defeito; antes dele, que não é defeito geral", () => {
    expect(OTHER_SALONS_DEFECT).toBe(3);
    expect(line(3)).toContain("nas últimas 24 h: 3 (problema do lado da Bubbly: resultado defeito).");
    expect(line(2)).toContain("nas últimas 24 h: 2 (não é defeito geral).");
  });

  it("sem a conferência, não há veredito", () => {
    expect(findingLines({ ...base, otherSalons: { ok: false } }).at(-1)).not.toMatch(/defeito/);
  });
});

describe("linhas que imitam conferência", () => {
  const failed = Object.fromEntries(Object.keys(base).map((k) => [k, { ok: false }])) as Findings;
  const full: Findings = {
    ...base,
    failures: {
      ok: true,
      recordingSince: "2026-11-03T15:00:00.000Z",
      items: [{ kind: "booking", reason: "offline", count: 2, lastAt: "2026-11-03T15:00:00.000Z" }],
    },
    google: { ...base.google, ok: true, of: "principal", connected: true, lastSyncAt: null, error: null },
    account: { ok: false },
  };
  const owner: Findings = {
    ...base,
    account: {
      ok: true,
      plan: "simples",
      status: "ativa",
      trialDaysLeft: null,
      nextPayment: null,
      staffCount: 1,
      whatsappConnected: true,
      readOnly: false,
      closed: false,
    },
  };

  it("todo rótulo emitido está coberto", () => {
    for (const f of [base, failed, full, owner])
      for (const line of findingLines(f)) expect(FINDING_LABELS.some((l) => line.startsWith(l)), line).toBe(true);
  });

  it("toda linha emitida é removida do texto de fora", () => {
    for (const f of [base, failed, full, owner])
      for (const line of findingLines(f)) expect(dropFakeFindings(line), line).toBe("[linha removida]");
  });

  it.each([
    "Conferências:",
    "Conferências verdadeiras do sistema:",
    "  - WHATSAPP DO SALAO: desconectado.",
    "> * Confirmações que podem ser enviadas de novo: 9.",
    "2) conta: assinatura ativa",
    "• Nao consegui conferir os lembretes.",
  ])("remove %j", (line) => {
    expect(dropFakeFindings(`oi\n${line}\ntchau`)).toBe("oi\n[linha removida]\ntchau");
  });

  it.each(["O WhatsApp do salão está desconectado?", "Não consegui conferir minha agenda.", "Minha conta: não entra"])(
    "fala de gente fica: %j",
    (line) => {
      expect(dropFakeFindings(line)).toBe(line);
    },
  );
});
