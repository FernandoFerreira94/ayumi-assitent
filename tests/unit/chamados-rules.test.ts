import { describe, expect, it } from "vitest";
import {
  canReopen,
  defaultTitle,
  joinTarget,
  nextStatus,
  askSeenAt,
  saysItWorked,
  STATUS_LABEL,
  titleFrom,
  type TicketEvent,
  type TicketReason,
  type TicketRef,
  type TicketStatus,
} from "@/features/chamados/rules";

const now = new Date("2026-12-23T15:00:00Z");
const DAY = 86_400_000;

describe("chamados: situações", () => {
  // Tabela inteira: situação x evento (null = não permitido).
  const table: Record<TicketEvent, Record<TicketStatus, TicketStatus | null>> = {
    customer_message: { open: "open", in_progress: "in_progress", waiting: "open", resolved: null },
    team_reply: { open: "in_progress", in_progress: "in_progress", waiting: "in_progress", resolved: null },
    team_ask: { open: "waiting", in_progress: "waiting", waiting: "waiting", resolved: null },
    team_resolve: { open: "resolved", in_progress: "resolved", waiting: "resolved", resolved: null },
    reopen: { open: null, in_progress: null, waiting: null, resolved: "open" },
    auto_close: { open: null, in_progress: null, waiting: "resolved", resolved: null },
    team_check: { open: "waiting", in_progress: "waiting", waiting: "waiting", resolved: null },
    customer_confirm: { open: null, in_progress: null, waiting: "resolved", resolved: null },
  };
  const pairs = Object.entries(table).flatMap(([e, row]) =>
    Object.entries(row).map(([s, to]) => [s as TicketStatus, e as TicketEvent, to] as const),
  );

  it.each(pairs)("%s + %s = %s", (s, e, to) => {
    expect(nextStatus(s, e)).toBe(to);
  });

  it("nomes na tela", () => {
    expect(STATUS_LABEL).toEqual({
      open: "Aberto",
      in_progress: "Em andamento",
      waiting: "Esperando você",
      resolved: "Resolvido",
    });
  });

  it("reabre até 7 dias depois de resolvido", () => {
    const at = (ms: number) => ({ status: "resolved" as const, resolvedAt: new Date(now.getTime() - ms) });
    expect(canReopen(at(7 * DAY - 1000), now)).toBe(true);
    expect(canReopen(at(7 * DAY + 1000), now)).toBe(false);
    expect(canReopen({ status: "open", resolvedAt: null }, now)).toBe(false);
  });
});

describe("chamados: título", () => {
  it("só a primeira linha, até 60, sem partir palavra", () => {
    const body = `\n${"lembrete ".repeat(15)}\n${"segunda linha ".repeat(5)}`;
    expect(body.length).toBeGreaterThan(200);
    const title = titleFrom(body);
    expect(title.length).toBeLessThanOrEqual(61);
    expect(title).toBe(`${"lembrete ".repeat(6).trim()}…`);
    expect(titleFrom("não sai lembrete\ndesde ontem")).toBe("não sai lembrete");
  });

  it("todo motivo tem título padrão", () => {
    const titles: Record<TicketReason, string> = {
      dinheiro: "Dúvida de pagamento",
      cancelamento: "Pedido de cancelamento",
      exclusao: "Apagar conta ou dados",
      reembolso: "Pedido de reembolso",
      bug: "Problema no app",
      reclamacao: "Reclamação",
      pediu_pessoa: "Quer falar com uma pessoa",
      nao_sei: "Dúvida",
      complicou: "Precisa de ajuda da equipe",
    };
    for (const [reason, title] of Object.entries(titles)) expect(defaultTitle(reason as TicketReason)).toBe(title);
  });
});

describe("chamados: juntar ou abrir", () => {
  const ticket = (number: number, minutesAgo: number, reason: TicketReason | null): TicketRef => ({
    number,
    title: "x",
    status: "open",
    reason,
    resolvedAt: null,
    createdAt: new Date(now.getTime() - minutesAgo * 60_000),
  });

  it("usa o número sugerido se está na lista", () => {
    expect(joinTarget([ticket(1001, 60, "bug"), ticket(1002, 2, "bug")], "bug", 1001, now)).toBe(1001);
  });

  it("ignora número fora da lista", () => {
    expect(joinTarget([ticket(1001, 60, "bug")], "bug", 9999, now)).toBeNull();
    expect(joinTarget([ticket(1001, 2, "bug")], "bug", 9999, now)).toBe(1001);
  });

  it("junta o mesmo motivo aberto há menos de 10 minutos", () => {
    expect(joinTarget([ticket(1001, 9, "bug")], "bug", null, now)).toBe(1001);
    expect(joinTarget([ticket(1001, 10, "bug")], "bug", null, now)).toBeNull();
    expect(joinTarget([ticket(1001, 2, "dinheiro")], "bug", null, now)).toBeNull();
  });

  it("com 3 não resolvidos, entra no mais recente", () => {
    const open = [ticket(1001, 90, "bug"), ticket(1003, 20, null), ticket(1002, 40, "dinheiro")];
    expect(joinTarget(open, "nao_sei", null, now)).toBe(1003);
    expect(joinTarget(open.slice(0, 2), "nao_sei", null, now)).toBeNull();
  });
});

describe("chamados: deu certo", () => {
  it.each(["Sim!", "deu certo 💜", "Funcionou, obrigada", "  SIM, DEU CERTO. ", "Agora foi 🙌🏽", "Sim! 👍"])("encerra: %s", (t) =>
    expect(saysItWorked(t)).toBe(true),
  );
  it.each([
    "Sim, mas agora não aparece o nome", "não deu certo", "não", "sim e outra coisa", "ok", "", "💜",
    "deu certo?", "sim 👎", "sim 👎🏽", "funcionou 😢", "sim 😕", "sim 🙁", "sim ☹️", "sim 😞", "sim 😭", "sim 😡", "sim 😠",
    "sim 😔", "sim 🙄", "sim 💔", "deu certo ❌", "deu certo ❓", "sim？", "sim ❔", "sim ⁉️", "sim 💜🔥", "sim ❤️‍🔥",
  ])(
    "não encerra: %s",
    (t) => expect(saysItWorked(t)).toBe(false),
  );
});

describe("chamados: emoji no sim", () => {
  const positive = ["💜", "❤", "❤️", "💖", "👍", "👍🏽", "👏", "🙌", "🙏", "😊", "😄", "😁", "😃", "🥰", "😍", "🎉", "✅", "✨", "🫧"];

  it.each(positive)("sim %s encerra", (e) => expect(saysItWorked(`Sim ${e}`)).toBe(true));
});

describe("chamados: desde quando a pessoa pode ter visto a pergunta", () => {
  const created = new Date("2026-12-20T10:00:00Z");
  const later = new Date("2026-12-21T10:00:00Z");
  const ask = (wa_status: string, o: { wa_claimed_at?: Date; read_at?: Date } = {}) =>
    askSeenAt({ wa_status, wa_claimed_at: null, read_at: null, created_at: created, ...o });

  it("enviada, só no app ou lida no app depois de o envio falhar", () => {
    expect(ask("sent", { wa_claimed_at: later })).toEqual(later);
    expect(ask("none")).toEqual(created);
    expect(ask("failed", { read_at: later })).toEqual(later);
    expect(ask("skipped", { read_at: later })).toEqual(later);
  });

  it.each(["pending", "sending", "failed", "skipped"])("%s sem leitura: não chegou", (status) =>
    expect(ask(status)).toBeNull(),
  );
});
