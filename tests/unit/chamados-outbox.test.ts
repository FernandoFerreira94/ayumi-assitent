// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runTicketOutbox, type OutboxDeps, type OutboxStore } from "@/features/chamados/outbox";
import { noticeText } from "@/features/chamados/texts";
import { MessagingOfflineError,MessagingRejectedError, MessagingTransientError } from "@/features/messaging/port";

const log = vi.hoisted(() => vi.fn());
vi.mock("@/lib/log", () => ({ log, errCode: () => ({}) }));

const PHONE = "+5512992180001";
const NOW = new Date("2026-12-23T12:00:00Z");

type Row = {
  id: string;
  ticket: number;
  kind: "received" | "reply" | "ask" | "resolve" | "auto_close" | "check" | "nudge";
  body: string;
  status: "pending" | "sending" | "sent" | "failed" | "skipped";
  attempts: number;
  claimedAt: Date | null;
  createdAt: Date;
  inApp: boolean;
  waiting: boolean;
};

const row = (o: Partial<Row> = {}): Row => ({
  id: "m1",
  ticket: 1042,
  kind: "reply",
  body: "Já voltou",
  status: "pending",
  attempts: 0,
  claimedAt: null,
  createdAt: new Date(NOW.getTime() - 60_000),
  inApp: false,
  waiting: true,
  ...o,
});

/** Fila em memória: a ordem e a trava de verdade são do SQL, conferidas em tests/db/chamados-outbox. */
function memory(rows: Row[]) {
  const records: { phone: string; text: string; answers: string | null }[] = [];
  const store: OutboxStore = {
    async expire({ stuckBefore, oldBefore }) {
      const gone = rows.filter(
        (r) =>
          (r.status === "sending" && r.claimedAt! < stuckBefore) ||
          (r.status === "pending" && (r.claimedAt ?? r.createdAt) < oldBefore),
      );
      return gone.map((r) => {
        const reason = r.status === "sending" ? ("stuck" as const) : ("expired" as const);
        r.status = "failed";
        return { number: r.ticket, reason };
      });
    },
    async claim(now, tried) {
      if (rows.some((r) => r.status === "sending")) return null;
      const next = rows.find((r) => r.status === "pending" && !tried.includes(r.id));
      if (!next) return null;
      const retriedAt = next.claimedAt;
      next.status = "sending";
      next.claimedAt = now;
      const { id, kind, body, attempts, ticket, inApp, waiting } = next;
      const title = "Lembrete não sai";
      return { id, kind, body, attempts, retriedAt, number: ticket, title, phone: PHONE, inApp, waiting };
    },
    async settle(id, { status, attempts, claimedAt }) {
      Object.assign(rows.find((r) => r.id === id)!, { status, attempts, claimedAt });
    },
    async record(phone, text, answers) {
      records.push({ phone, text, answers });
    },
  };
  return { store, records };
}

const sendText = vi.fn(async () => ({ id: "wa" }));
const deps = (o: Partial<OutboxDeps> = {}): OutboxDeps => ({
  state: async () => "open",
  port: { sendText },
  optedOut: async () => false,
  now: () => NOW,
  pause: async () => {},
  ...o,
});

beforeEach(() => {
  vi.clearAllMocks();
  sendText.mockImplementation(async () => ({ id: "wa" }));
});

describe("fila de avisos do chamado", () => {
  it("número fora do ar por 60 rodadas e depois aberto: um envio, sem gastar tentativa", async () => {
    const rows = [row()];
    const { store } = memory(rows);
    for (let i = 0; i < 60; i++) await runTicketOutbox(deps({ state: async () => "close" }), store);
    await runTicketOutbox(deps({ port: null }), store);
    await runTicketOutbox(deps({ state: async () => Promise.reject(new Error("rede")) }), store);
    expect(sendText).not.toHaveBeenCalled();
    expect(rows[0]).toMatchObject({ status: "pending", attempts: 0 });

    for (let i = 0; i < 2; i++) await runTicketOutbox(deps(), store);
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(rows[0]).toMatchObject({ status: "sent", attempts: 0 });
  });

  it("duas rodadas em paralelo: um envio", async () => {
    const { store } = memory([row()]);
    await Promise.all([runTicketOutbox(deps(), store), runTicketOutbox(deps(), store)]);
    expect(sendText).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "received",
      "Recebemos o chamado #1042. A resposta vai chegar dentro do sistema, e eu te aviso quando chegar 🫧\nhttps://app.bubbly.app.br/ajustes/suporte?chamado=1042",
      null,
    ],
    ["reply", "Sobre o chamado #1042:\nJá voltou", "m1"],
    ["ask", "Sobre o chamado #1042:\nJá voltou\n\nMe responde por aqui que eu encaminho.", "m1"],
    ["resolve", "Chamado #1042 resolvido ✅\nJá voltou\n\nDeu certo por aí?", "m1"],
    ["check", "Sobre o chamado #1042:\nJá voltou\n\nDeu certo por aí?", "m1"],
    ["auto_close", "Encerrei o chamado #1042 porque ficou sem resposta. Se ainda precisar, é só me escrever 🫧", null],
  ] as const)("%s: texto certo, entra no histórico e só o envio do Admin devolve a conversa", async (kind, text, answers) => {
    const { store, records } = memory([row({ kind })]);
    expect(await runTicketOutbox(deps(), store)).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(sendText).toHaveBeenCalledWith(PHONE, text);
    expect(records).toEqual([{ phone: PHONE, text, answers }]);
  });

  it.each(["reply", "ask", "resolve", "check", "auto_close"] as const)(
    "%s de quem responde no sistema: só o aviso com link, sem o texto da equipe",
    async (kind) => {
      const { store } = memory([row({ kind, inApp: true })]);
      await runTicketOutbox(deps(), store);
      expect(sendText).toHaveBeenCalledWith(PHONE, noticeText(kind, 1042));
      expect(JSON.stringify(sendText.mock.calls)).not.toContain("Já voltou");
    },
  );

  it("lembrete: sai o aviso com link e não mexe no silêncio da conversa", async () => {
    const { store, records } = memory([row({ kind: "nudge", inApp: true })]);
    await runTicketOutbox(deps(), store);
    const text = noticeText("nudge", 1042);
    expect(sendText).toHaveBeenCalledWith(PHONE, text);
    expect(records).toEqual([{ phone: PHONE, text, answers: null }]);
  });

  it.each([
    ["o chamado já não espera resposta", { inApp: true, waiting: false }],
    ["o salão encerrou e o link não abre", { inApp: false, waiting: true }],
  ])("lembrete na fila quando %s: pulado, sem envio", async (_, over) => {
    const rows = [row({ kind: "nudge", ...over })];
    expect(await runTicketOutbox(deps(), memory(rows).store)).toEqual({ sent: 0, failed: 0, skipped: 1 });
    expect(sendText).not.toHaveBeenCalled();
    expect(rows[0]!.status).toBe("skipped");
  });

  it("falha ao gravar no histórico não volta para a fila", async () => {
    const rows = [row()];
    const { store } = memory(rows);
    store.record = async () => Promise.reject(new Error("banco"));
    for (let i = 0; i < 2; i++) await runTicketOutbox(deps(), store);
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(rows[0]!.status).toBe("sent");
  });

  it("offline no envio: volta para a fila sem contar e encerra a rodada", async () => {
    sendText.mockRejectedValue(new MessagingOfflineError("404"));
    const rows = [row(), row({ id: "m2", ticket: 1043 })];
    await runTicketOutbox(deps(), memory(rows).store);
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(rows.map((r) => [r.status, r.attempts, r.claimedAt])).toEqual([
      ["pending", 0, null],
      ["pending", 0, null],
    ]);
  });

  it("recusado: falha na hora, sem repetir; o log leva só número e motivo", async () => {
    sendText.mockRejectedValue(new MessagingRejectedError("400"));
    const rows = [row()];
    const { store, records } = memory(rows);
    for (let i = 0; i < 3; i++) await runTicketOutbox(deps(), store);
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(rows[0]!.status).toBe("failed");
    expect(records).toEqual([]);
    expect(log).toHaveBeenCalledWith("warn", "ticket_outbox_failed", { number: 1042, reason: "rejected:400" });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/55129|Já voltou|Lembrete/);
  });

  it("5 erros, um por rodada: falha", async () => {
    sendText.mockRejectedValue(new MessagingTransientError("500"));
    const rows = [row()];
    const { store } = memory(rows);
    for (let i = 1; i <= 4; i++) {
      await runTicketOutbox(deps(), store);
      expect(rows[0]).toMatchObject({ status: "pending", attempts: i });
    }
    await runTicketOutbox(deps(), store);
    await runTicketOutbox(deps(), store);
    expect(sendText).toHaveBeenCalledTimes(5);
    expect(rows[0]).toMatchObject({ status: "failed", attempts: 5 });
  });

  it("tempo esgotado pode ter saído: falha sem reenviar", async () => {
    sendText.mockRejectedValue(new MessagingTransientError("timeout"));
    const rows = [row()];
    const { store } = memory(rows);
    for (let i = 0; i < 3; i++) await runTicketOutbox(deps(), store);
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(rows[0]!.status).toBe("failed");
  });

  it("PARAR: pula sem enviar", async () => {
    const rows = [row()];
    expect(await runTicketOutbox(deps({ optedOut: async () => true }), memory(rows).store)).toEqual({
      sent: 0,
      failed: 0,
      skipped: 1,
    });
    expect(sendText).not.toHaveBeenCalled();
    expect(rows[0]!.status).toBe("skipped");
  });

  it("não conseguiu ler o PARAR: nada saiu, então volta para a fila", async () => {
    const rows = [row()];
    await runTicketOutbox(deps({ optedOut: async () => Promise.reject(new Error("banco")) }), memory(rows).store);
    expect(sendText).not.toHaveBeenCalled();
    expect(rows[0]).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("preso em envio há mais de 5 min e na fila há mais de 24 h: falham sem envio", async () => {
    const minutes = (n: number) => new Date(NOW.getTime() - n * 60_000);
    const rows = [
      row({ status: "sending", claimedAt: minutes(6) }),
      row({ id: "m2", createdAt: minutes(25 * 60) }),
    ];
    expect(await runTicketOutbox(deps(), memory(rows).store)).toEqual({ sent: 0, failed: 2, skipped: 0 });
    expect(sendText).not.toHaveBeenCalled();
  });

  it("no máximo 20 por rodada, com pausa entre um envio e outro", async () => {
    const pause = vi.fn(async () => {});
    const rows = Array.from({ length: 25 }, (_, i) => row({ id: `m${i}`, ticket: 1001 + i }));
    expect((await runTicketOutbox(deps({ pause }), memory(rows).store)).sent).toBe(20);
    expect(pause).toHaveBeenCalledTimes(19);
  });
});
