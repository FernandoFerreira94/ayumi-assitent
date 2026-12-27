import { describe, expect, it } from "vitest";
import type { EventRow } from "@/features/appointment-history/text";
import {
  actionTitle,
  asksNotice,
  blockReason,
  groupActions,
  primaryKind,
  REASON_TEXT,
  returnSpan,
  UNDO_WINDOW_MS,
  undoCancels,
  undoKind,
  undoMessage,
  wholeWindow,
  type ActionEvent,
  type ApptState,
  type PaymentRow,
  type RawAction,
} from "@/features/recent-actions/rules";
import { formatBRL } from "@/lib/dates";

const at = (s: string) => new Date(`2026-12-24T${s}:00-03:00`);
const T0 = new Date("2026-12-20T09:00:00-03:00");
const now = new Date(T0.getTime() + 60_000);

const ev = (o: Partial<EventRow> = {}): EventRow => ({
  id: 1,
  appointmentId: "A1",
  kind: "created",
  authorKind: "staff",
  authorUserId: "u-carla",
  authorName: "Carla",
  fromStartsAt: null,
  toStartsAt: at("10:00"),
  fromProfessionalId: null,
  toProfessionalId: "ana",
  fromStatus: null,
  toStatus: "pending_confirmation",
  createdAt: T0,
  ...o,
});
const pay = (o: Partial<PaymentRow> = {}): PaymentRow => ({
  id: "L1",
  appointmentId: "A1",
  amountCents: 12000,
  method: "pix",
  createdAt: T0,
  reversed: false,
  corrected: false,
  later: [],
  paidLater: false,
  ...o,
});
const state: ApptState = {
  id: "A1",
  clientId: "C1",
  clientName: "Ana Souza",
  hasPhone: true,
  serviceId: "S1",
  serviceName: "Gel",
  professionalId: "ana",
  startsAt: at("10:00"),
  endsAt: at("11:00"),
  blockedUntil: at("11:00"),
  status: "pending_confirmation",
  lastEventId: 1,
  lastToldAt: null,
  depositRequestedCents: null,
  paidCents: 0,
  viaLink: false,
  creditSpent: false,
};
const one = (events: ActionEvent[], payments: PaymentRow[] = []): RawAction => groupActions(events, payments)[0]!;

const created = one([ev()]);
const movedEv = ev({
  id: 2,
  kind: "moved",
  fromStartsAt: at("10:00"),
  toStartsAt: at("15:00"),
  fromProfessionalId: "ana",
  fromStatus: "confirmed",
});
const moved = one([movedEv]);
const stMoved: ApptState = { ...state, startsAt: at("15:00"), endsAt: at("16:00"), blockedUntil: at("16:00"), lastEventId: 2 };
const cancelled = one([
  ev({ id: 3, kind: "cancelled", fromStartsAt: at("10:00"), fromProfessionalId: "ana", fromStatus: "confirmed", toStatus: "cancelled" }),
]);
const stCancelled: ApptState = { ...state, status: "cancelled", lastEventId: 3 };
const names = new Map([
  ["ana", "Ana"],
  ["bia", "Bia"],
]);

describe("groupActions", () => {
  it("eventos do mesmo horário e instante viram uma ação", () => {
    const actions = groupActions([ev({ id: 5, kind: "confirmed" }), ev({ id: 4, kind: "moved" })], []);
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({ id: "e:5", appointmentId: "A1", payment: null });
    expect(actions[0]!.events.map((e) => e.id)).toEqual([4, 5]);
  });

  it("sinal que confirmou o horário é uma ação só", () => {
    const [a, ...rest] = groupActions([ev({ id: 7, kind: "confirmed", createdAt: T0 })], [pay({ id: "L1", createdAt: T0 })]);
    expect(rest).toEqual([]);
    expect(a!.id).toBe("p:L1");
  });

  it("pagamento sozinho é uma ação com id p:", () => {
    expect(groupActions([], [pay()])).toEqual([{ id: "p:L1", at: T0, appointmentId: "A1", events: [], payment: pay() }]);
  });

  it("marcou já pago são duas ações, o agendamento antes do pagamento", () => {
    const actions = groupActions([ev({ id: 4 })], [pay()]);
    expect(actions.map((a) => a.id)).toEqual(["e:4", "p:L1"]);
    expect(actions[0]).toMatchObject({ payment: null });
    expect(actions[1]).toMatchObject({ events: [], payment: pay() });
    expect(actionTitle(actions[0]!, state, names).title).toBe("Marcou Ana Souza");
  });

  it("concluiu e marcou o pagamento à mão são duas ações", () => {
    expect(groupActions([ev({ id: 4, kind: "done" })], [pay()]).map((a) => a.id)).toEqual(["e:4", "p:L1"]);
  });

  it("confirmação junto de outro evento não puxa o pagamento", () => {
    const actions = groupActions([ev({ id: 4, kind: "moved" }), ev({ id: 5, kind: "confirmed" })], [pay()]);
    expect(actions.map((a) => a.id)).toEqual(["e:5", "p:L1"]);
  });

  it("no mesmo instante, o pagamento fica logo depois do agendamento dele", () => {
    const actions = groupActions([ev({ id: 1, kind: "cancelled", appointmentId: "A2" }), ev({ id: 2 })], [pay()]);
    expect(actions.map((a) => a.id)).toEqual(["e:2", "p:L1", "e:1"]);
  });

  it("a mais nova vem primeiro", () => {
    const later = new Date(T0.getTime() + 1000);
    expect(groupActions([ev(), ev({ id: 2, appointmentId: "A2", createdAt: later })], []).map((a) => a.id)).toEqual(["e:2", "e:1"]);
  });

  it("mesmo instante, mesmo tipo e horários diferentes viram um lote", () => {
    const list = groupActions(
      [ev({ id: 1, kind: "done" }), ev({ id: 2, kind: "done", appointmentId: "A2" })],
      [],
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "e:2", payment: null });
    expect(blockReason(list[0]!, state, [], now)).toBe("batch");
    expect(actionTitle(list[0]!, state, names)).toEqual({ title: "Concluiu 2 atendimentos", detail: "" });
    const booked = one([ev({ id: 1 }), ev({ id: 2, appointmentId: "A2" })]);
    expect(actionTitle(booked, state, names).title).toBe("Marcou 2 horários");
  });

  it("tipos diferentes no mesmo instante não são lote (reserva cancelada para marcar outra)", () => {
    expect(groupActions([ev({ id: 1, kind: "cancelled" }), ev({ id: 2, appointmentId: "A2" })], [])).toHaveLength(2);
  });
});

describe("returnSpan", () => {
  it("mudança volta ao dia e à profissional de antes, com a duração atual", () => {
    expect(returnSpan(moved, { ...stMoved, endsAt: at("16:30"), blockedUntil: at("16:30"), professionalId: "bia" })).toEqual({
      start: at("10:00"),
      end: at("11:30"),
      professionalId: "ana",
      appointmentId: "A1",
    });
  });

  it("cancelamento volta para o horário atual", () => {
    expect(returnSpan(cancelled, stCancelled)).toEqual({ start: at("10:00"), end: at("11:00"), professionalId: "ana", appointmentId: "A1" });
  });

  it("o alvo vai até o fim do intervalo depois do atendimento", () => {
    expect(returnSpan(moved, { ...stMoved, blockedUntil: at("16:15") })!.end).toEqual(at("11:15"));
    expect(returnSpan(cancelled, { ...stCancelled, blockedUntil: at("11:15") })!.end).toEqual(at("11:15"));
  });

  it("marcar e pagar não mudam de lugar", () => {
    expect(returnSpan(created, state)).toBeNull();
    expect(returnSpan(one([], [pay()]), state)).toBeNull();
  });
});

describe("blockReason", () => {
  it("sem impedimento", () => {
    expect(blockReason(created, state, [], now)).toBeNull();
    expect(blockReason(moved, stMoved, [], now)).toBeNull();
  });

  it("pedido respondido", () => {
    expect(blockReason(one([ev({ kind: "approved" })]), state, [], now)).toBe("answered");
    expect(blockReason(one([ev({ kind: "refused" })]), state, [], now)).toBe("answered");
  });

  it("pagamento corrigido vem antes do prazo", () => {
    const a = one([], [pay({ corrected: true })]);
    expect(blockReason(a, state, [], new Date(T0.getTime() + 2 * UNDO_WINDOW_MS))).toBe("corrected");
  });

  it("24 h em ponto ainda vale; 1 ms depois não", () => {
    expect(blockReason(created, state, [], new Date(T0.getTime() + UNDO_WINDOW_MS))).toBeNull();
    expect(blockReason(created, state, [], new Date(T0.getTime() + UNDO_WINDOW_MS + 1))).toBe("expired");
  });

  it.each(["cancelled", "no_show"] as const)("crédito de %s já usado pelo cliente: não volta para a agenda", (status) => {
    const kind = status === "cancelled" ? "cancelled" : "no_show";
    const a = one([ev({ kind, fromStatus: "confirmed", toStatus: status })]);
    const now2 = { ...state, status, creditSpent: true };
    expect(blockReason(a, now2, [], now)).toBe("spent");
    expect(blockReason(a, { ...now2, creditSpent: false }, [], now)).toBeNull();
    expect(REASON_TEXT.spent).toBe("Crédito já usado");
  });

  it("entre cancelado e falta o crédito não sai do lugar: não trava", () => {
    const a = one([ev({ kind: "no_show", fromStatus: "cancelled", toStatus: "no_show" })]);
    expect(blockReason(a, { ...state, status: "no_show", creditSpent: true }, [], now)).toBeNull();
  });

  it("alguém mexeu depois", () => expect(blockReason(moved, { ...stMoved, lastEventId: 99 }, [], now)).toBe("changed"));

  it("status mudou sem registro (pediu para remarcar)", () =>
    expect(blockReason(created, { ...state, status: "reschedule_requested" }, [], now)).toBe("changed"));

  it("início ou profissional diferentes do registrado", () => {
    expect(blockReason(created, { ...state, startsAt: at("12:00") }, [], now)).toBe("changed");
    expect(blockReason(created, { ...state, professionalId: "bia" }, [], now)).toBe("changed");
  });

  it("pagamento anulado, ou sem evento em horário cancelado ou falta", () => {
    expect(blockReason(one([], [pay({ reversed: true })]), state, [], now)).toBe("changed");
    expect(blockReason(one([], [pay()]), { ...state, status: "cancelled" }, [], now)).toBe("changed");
    expect(blockReason(one([], [pay()]), { ...state, status: "no_show" }, [], now)).toBe("changed");
    expect(blockReason(one([], [pay()]), { ...state, status: "done", lastEventId: 99 }, [], now)).toBeNull();
  });

  it("anular só o pagamento não impede desfazer o agendamento", () => {
    const [booked, payment] = groupActions([ev()], [pay({ reversed: true })]);
    expect(blockReason(booked!, state, [], now)).toBeNull();
    expect(blockReason(payment!, state, [], now)).toBe("changed");
  });

  it("arraste de confirmado continua desfazível depois que o aviso volta a aguardar confirmação", () => {
    const drag = one([{ ...movedEv, toStatus: "confirmed" }]);
    expect(blockReason(drag, { ...stMoved, status: "pending_confirmation" }, [], now)).toBeNull();
    expect(blockReason(drag, { ...stMoved, status: "cancelled" }, [], now)).toBe("changed");
    const booked = one([ev({ toStatus: "confirmed" })]);
    expect(blockReason(booked, { ...state, status: "pending_confirmation" }, [], now)).toBe("changed");
  });

  it("o intervalo depois do atendimento também não pode encostar", () =>
    expect(
      blockReason(cancelled, { ...stCancelled, blockedUntil: at("11:15") }, [{ start: at("11:00"), end: at("12:00"), professionalId: "ana" }], now),
    ).toBe("busy"));

  it("bloqueio do salão todo ocupa", () =>
    expect(blockReason(cancelled, stCancelled, [{ start: at("10:00"), end: at("11:00"), professionalId: null }], now)).toBe("busy"));

  it("outro cliente na mesma profissional ocupa; em outra agenda não", () => {
    const busy = { start: at("10:30"), end: at("11:30"), appointmentId: "A9" };
    expect(blockReason(moved, stMoved, [{ ...busy, professionalId: "ana" }], now)).toBe("busy");
    expect(blockReason(moved, stMoved, [{ ...busy, professionalId: "bia" }], now)).toBeNull();
  });

  it("o próprio horário não conta", () =>
    expect(blockReason(moved, stMoved, [{ start: at("10:00"), end: at("11:00"), professionalId: "ana", appointmentId: "A1" }], now)).toBeNull());

  it("encostar no fim do outro não é ocupado", () => {
    const busy = [
      { start: at("09:00"), end: at("10:00"), professionalId: "ana" },
      { start: at("11:00"), end: at("12:00"), professionalId: "ana" },
    ];
    expect(blockReason(cancelled, stCancelled, busy, now)).toBeNull();
  });

  it("textos dos motivos", () =>
    expect(REASON_TEXT).toEqual({
      busy: "Horário já ocupado",
      changed: "Mudou de novo depois",
      expired: "Mais de 24 h",
      answered: "Pedido já respondido",
      batch: "Vários de uma vez",
      corrected: "Pagamento corrigido",
      spent: "Crédito já usado",
    }));
});

describe("blockReason · pagamento com coisa depois", () => {
  const confirmedBy = (authorKind: PaymentRow["later"][number]["authorKind"]) => [{ kind: "confirmed" as const, authorKind }];
  const signal = (later: PaymentRow["later"], o: Partial<PaymentRow> = {}) =>
    one([], [pay({ amountCents: 5000, later, ...o })]);
  const system = confirmedBy("system");
  const covered: ApptState = { ...state, status: "confirmed", lastEventId: 9, depositRequestedCents: 5000, paidCents: 5000 };

  it("sinal confirmado depois pelo sistema (envio do recibo) continua podendo desfazer", () =>
    expect(blockReason(signal(system), covered, [], now)).toBeNull());

  it("qualquer outra mudança depois do pagamento trava", () => {
    for (const later of [
      confirmedBy("client_whatsapp"),
      confirmedBy("staff"),
      [{ kind: "done" as const, authorKind: "system" as const }],
      [{ kind: "moved" as const, authorKind: "staff" as const }],
      [...system, ...system],
    ])
      expect(blockReason(signal(later), covered, [], now)).toBe("changed");
  });

  it("confirmação do sistema que não foi consequência deste sinal trava", () => {
    const action = signal(system);
    // Sem sinal pedido, com outro dinheiro que já cobria, sem cobrir, ou com o horário já em outra situação
    expect(blockReason(action, { ...covered, depositRequestedCents: null }, [], now)).toBe("changed");
    expect(blockReason(action, { ...covered, paidCents: 10000 }, [], now)).toBe("changed");
    expect(blockReason(action, { ...covered, paidCents: 4000 }, [], now)).toBe("changed");
    expect(blockReason(action, { ...covered, status: "pending_confirmation" }, [], now)).toBe("changed");
    expect(blockReason(signal(system, { paidLater: true }), covered, [], now)).toBe("changed");
  });

  it("pedido do link: aprovado depois, ou confirmado sozinho (podia esperar aprovação), é pedido respondido", () => {
    const approved = signal([{ kind: "approved", authorKind: "staff" }]);
    expect(blockReason(approved, covered, [], now)).toBe("answered");
    expect(blockReason(signal(system), { ...covered, viaLink: true }, [], now)).toBe("answered");
    expect(blockReason(signal([]), { ...covered, viaLink: true }, [], now)).toBeNull();
  });

});

describe("blockReason · pedido de troca do cliente", () => {
  it("mover um horário com pedido de troca não desfaz (as preferências já se perderam)", () => {
    const action = one([{ ...movedEv, fromStatus: "reschedule_requested" }]);
    expect(blockReason(action, stMoved, [], now)).toBe("answered");
  });

  it("vale só para quem moveu o horário", () => {
    const passed = one([ev({ kind: "professional_changed", fromStatus: "reschedule_requested" })]);
    expect(blockReason(passed, state, [], now)).toBeNull();
  });
});

describe("voltar a aguardar confirmação", () => {
  const back = one([ev({ kind: "resumed", fromStatus: "confirmed", toStatus: "pending_confirmation" })]);

  it("o título diz a situação, não que reabriu", () => {
    expect(actionTitle(back, state, names).title).toBe("Ana Souza voltou para Aguardando confirmação");
    expect(actionTitle(one([ev({ kind: "resumed", fromStatus: "done" })]), state, names).title).toBe("Reabriu Ana Souza");
  });

  it("desfazer confirma de novo", () => expect(undoMessage(back, state, names)).toBe("Ana Souza voltou para Confirmado"));
});

describe("blockReason · voltou a aguardar por um pagamento desfeito", () => {
  const resumed = ev({ kind: "resumed", fromStatus: "confirmed", toStatus: "pending_confirmation" });
  const pending: ApptState = { ...state, status: "pending_confirmation" };

  it("não dá para desfazer: confirmaria o horário sem o dinheiro", () =>
    expect(blockReason(one([{ ...resumed, undidPayment: true }]), pending, [], now)).toBe("corrected"));

  it("voltar a aguardar sem anulação continua desfazendo", () =>
    expect(blockReason(one([resumed]), pending, [], now)).toBeNull());

  it("confirmou e depois voltou a aguardar sem registro (troca de cliente): mudou de novo", () =>
    expect(blockReason(one([ev({ kind: "confirmed", fromStatus: "pending_confirmation", toStatus: "confirmed" })]), pending, [], now)).toBe(
      "changed",
    ));
});

describe("asksNotice", () => {
  const told = { lastToldAt: T0 };
  it("marcou, mudou ou cancelou com mensagem enviada depois", () => {
    expect(asksNotice(created, { ...state, ...told }, now)).toBe(true);
    expect(asksNotice(moved, { ...stMoved, ...told }, now)).toBe(true);
    expect(asksNotice(cancelled, { ...stCancelled, ...told }, now)).toBe(true);
  });

  it("não pergunta sem mensagem depois, sem telefone, no passado, nas outras ações ou no pagamento", () => {
    expect(asksNotice(created, state, now)).toBe(false);
    expect(asksNotice(created, { ...state, lastToldAt: new Date(T0.getTime() - 1) }, now)).toBe(false);
    expect(asksNotice(created, { ...state, ...told, hasPhone: false }, now)).toBe(false);
    expect(asksNotice(created, { ...state, ...told }, at("10:00"))).toBe(false);
    expect(asksNotice(one([ev({ kind: "confirmed" })]), { ...state, ...told }, now)).toBe(false);
    expect(asksNotice(one([ev({ kind: "confirmed" })], [pay()]), { ...state, ...told }, now)).toBe(false);
    expect(asksNotice(one([], [pay()]), { ...state, ...told }, now)).toBe(false);
  });
});

describe("undoCancels", () => {
  it("só quando desfazer cancela o horário", () => {
    expect(undoCancels(created)).toBe(true);
    expect(undoCancels(one([ev({ kind: "reopened", fromStatus: "cancelled" })]))).toBe(true);
    expect(undoCancels(moved)).toBe(false);
    expect(undoCancels(cancelled)).toBe(false);
    expect(undoCancels(one([], [pay()]))).toBe(false);
  });
});

describe("primaryKind", () => {
  it("mudança vale mais que a confirmação gravada junto", () => {
    expect(primaryKind(one([movedEv, ev({ id: 3, kind: "confirmed" })]))).toBe("moved");
  });
});

describe("actionTitle", () => {
  const title = (o: Partial<EventRow>) => actionTitle(one([ev(o)]), state, names);

  it("um título por tipo", () => {
    expect(title({})).toEqual({ title: "Marcou Ana Souza", detail: "" });
    expect(title({ kind: "confirmed" }).title).toBe("Confirmou Ana Souza");
    expect(title({ kind: "cancelled" }).title).toBe("Cancelou Ana Souza");
    expect(title({ kind: "done" }).title).toBe("Concluiu Ana Souza");
    expect(title({ kind: "no_show" }).title).toBe("Marcou falta de Ana Souza");
    expect(title({ kind: "reopened" }).title).toBe("Reabriu Ana Souza");
    expect(title({ kind: "resumed" }).title).toBe("Reabriu Ana Souza");
    expect(title({ kind: "approved" }).title).toBe("Aprovou Ana Souza");
    expect(title({ kind: "refused" }).title).toBe("Recusou Ana Souza");
  });

  it("reabrir direto para concluído ou falta usa o verbo do que ficou", () => {
    const done = one([ev({ kind: "reopened", fromStatus: "cancelled", toStatus: "done" })]);
    const missed = one([ev({ kind: "reopened", fromStatus: "cancelled", toStatus: "no_show" })]);
    expect(actionTitle(done, state, names).title).toBe("Concluiu Ana Souza");
    expect(actionTitle(missed, state, names).title).toBe("Marcou falta de Ana Souza");
    expect([primaryKind(done), primaryKind(missed)]).toEqual(["done", "no_show"]);
    // Desfazer ainda cancela o horário
    expect([undoCancels(done), undoCancels(missed)]).toEqual([true, true]);
  });

  it("mudança no mesmo dia mostra só as horas", () => {
    expect(actionTitle(moved, stMoved, names)).toEqual({ title: "Mudou Ana Souza", detail: "De 10h para 15h" });
  });

  it("mudança de dia mostra o dia", () => {
    const next = new Date("2026-12-25T15:30:00-03:00");
    expect(title({ kind: "moved", fromStartsAt: at("10:00"), toStartsAt: next }).detail).toBe(
      "De qui 24/12 · 10h para sex 25/12 · 15h30",
    );
  });

  it("troca de profissional", () => {
    expect(title({ kind: "professional_changed", fromProfessionalId: "ana", toProfessionalId: "bia" })).toEqual({
      title: "Passou Ana Souza",
      detail: "De Ana para Bia",
    });
  });

  it("pagamento com valor e forma", () => {
    const p = (o: Partial<PaymentRow>) => actionTitle(one([], [pay(o)]), { ...state, clientName: "Carla Dias" }, names);
    expect(p({})).toEqual({ title: "Recebeu de Carla Dias", detail: `${formatBRL(12000)} no Pix` });
    expect(p({ method: "dinheiro" }).detail).toBe(`${formatBRL(12000)} em dinheiro`);
    expect(p({ method: "cartao" }).detail).toBe(`${formatBRL(12000)} no cartão`);
    expect(p({ method: null }).detail).toBe(formatBRL(12000));
  });
});

describe("wholeWindow", () => {
  // As consultas trazem inteiro o instante do corte; aqui as duas listas passam a valer a partir do mesmo ponto
  const rows = (...seconds: number[]) => seconds.map((n) => ({ createdAt: new Date(T0.getTime() + n * 1000) }));

  it("sem corte, nada sai", () => {
    expect(wholeWindow(rows(3, 2), rows(1), 3)).toEqual([rows(3, 2), rows(1)]);
  });

  it("um lote maior que o limite fica inteiro", () => {
    expect(wholeWindow(rows(5, 5, 5, 5), rows(), 3)).toEqual([rows(5, 5, 5, 5), rows()]);
  });

  it("a outra lista é cortada no mesmo instante, para nenhuma ação aparecer pela metade", () => {
    expect(wholeWindow(rows(5, 4, 3), rows(4, 3, 2), 3)).toEqual([rows(5, 4, 3), rows(4, 3)]);
    expect(wholeWindow(rows(9, 1), rows(5, 4, 3), 3)).toEqual([rows(9), rows(5, 4, 3)]);
  });
});

describe("undoKind", () => {
  it("escolhe o que fazer pela ação", () => {
    expect(undoKind(one([], [pay()]))).toBe("payment");
    expect(undoKind(one([ev({ kind: "confirmed" })], [pay()]))).toBe("payment");
    expect(undoKind(created)).toBe("cancel");
    expect(undoKind(moved)).toBe("move");
    expect(undoKind(one([ev({ kind: "professional_changed" })]))).toBe("move");
    expect(undoKind(one([movedEv, ev({ id: 3, kind: "confirmed" })]))).toBe("move");
    expect(undoKind(cancelled)).toBe("status");
    expect(undoKind(one([ev({ kind: "reopened", fromStatus: "cancelled", toStatus: "done" })]))).toBe("status");
  });
});

describe("undoMessage", () => {
  const msg = (a: RawAction, s: ApptState = state) => undoMessage(a, s, names);
  const status = (o: Partial<EventRow>) => msg(one([ev({ fromStatus: "confirmed", ...o })]));

  it("um texto por ação", () => {
    expect(msg(created)).toBe("Agendamento de Ana Souza cancelado");
    expect(msg(moved, stMoved)).toBe("Ana Souza voltou para 10h");
    expect(msg(cancelled, stCancelled)).toBe("Ana Souza voltou para a agenda");
    expect(status({ kind: "confirmed" })).toBe("Confirmação de Ana Souza desfeita");
    expect(status({ kind: "done" })).toBe("Atendimento de Ana Souza reaberto");
    expect(status({ kind: "no_show" })).toBe("Falta de Ana Souza desfeita");
    expect(msg(one([], [pay()]))).toBe("Pagamento de Ana Souza anulado");
  });

  it("reaberto volta para a situação de antes, mesmo quando aparece como concluído", () => {
    expect(status({ kind: "resumed", fromStatus: "done" })).toBe("Ana Souza voltou para Concluído");
    expect(status({ kind: "reopened", fromStatus: "cancelled", toStatus: "done" })).toBe("Ana Souza voltou para Cancelado");
  });

  it("mudança de outro dia diz o dia; troca de profissional diz de quem é a agenda", () => {
    const next = one([{ ...movedEv, fromStartsAt: new Date("2026-12-23T15:30:00-03:00") }]);
    expect(msg(next, stMoved)).toBe("Ana Souza voltou para qua 23/12 · 15h30");
    const passed = one([ev({ kind: "professional_changed", fromProfessionalId: "bia", toProfessionalId: "ana" })]);
    expect(msg(passed)).toBe("Ana Souza voltou para a agenda de Bia");
  });
});
