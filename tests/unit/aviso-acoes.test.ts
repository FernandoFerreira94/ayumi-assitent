import { describe, expect, it } from "vitest";
import { avisoAcoes, avisoFatos } from "@/features/notifications/acoes";
import type { Aviso } from "@/features/notifications/core";
import type { AvisoDetail } from "@/features/notifications/detail";
import type { AppointmentView } from "@/features/recent-actions/store";
import { addDays, todayStr } from "@/lib/dates";

const NOW = new Date("2030-03-10T08:00:00-03:00");
const appt = (over: Partial<AppointmentView> = {}): AppointmentView => ({
  id: "a1",
  clientId: "c1",
  clientName: "Bia Souza",
  hasPhone: true,
  serviceId: "s1",
  serviceName: "Gel",
  date: "2030-03-10",
  start: "10:00",
  minutes: 40,
  status: "pending_confirmation",
  statusText: "Aguardando",
  statusTone: "wait",
  dueCents: 5000,
  ...over,
});
const detail = (over: Partial<AvisoDetail> = {}): AvisoDetail => ({
  appointment: appt(),
  toldAt: null,
  message: null,
  asked: null,
  durationMin: 40,
  readOnly: false,
  ...over,
});
const aviso = (id: Aviso["id"], over: Partial<Aviso> = {}): Aviso => ({
  id,
  title: "t",
  hint: "h",
  href: "/agenda",
  icon: "message",
  tone: "info",
  ...over,
});

describe("ações de cada card", () => {
  it("não respondeu: confirmar e as outras; sem telefone somem as de WhatsApp", () => {
    expect(avisoAcoes(aviso("noreply-a1"), detail())).toEqual({
      principal: { id: "confirmar", label: "Confirmar horário" },
      outras: ["pedir", "remarcar", "whatsapp", "cancelar"],
    });
    expect(avisoAcoes(aviso("noreply-a1"), detail({ appointment: appt({ hasPhone: false }) })).outras).toEqual(["remarcar", "cancelar"]);
  });

  it("quer remarcar: aceita o horário pedido se livre; senão escolhe", () => {
    const tomorrow = addDays(todayStr(), 1);
    const a = aviso("message-c1", { intent: "reschedule" });
    const status = appt({ status: "reschedule_requested" });
    const yes = avisoAcoes(a, detail({ appointment: status, asked: { date: tomorrow, time: "15:00" } }));
    expect(yes.principal).toEqual({ id: "aceitar", label: "Aceitar amanhã, 15h" });
    expect(yes.outras).toEqual(["remarcar", "whatsapp", "cancelar"]);
    const no = avisoAcoes(a, detail({ appointment: status }));
    expect(no.principal).toEqual({ id: "escolher", label: "Escolher horário" });
    expect(no.outras).not.toContain("remarcar");
  });

  it("quer cancelar e confirmou", () => {
    expect(avisoAcoes(aviso("message-c1", { intent: "cancel" }), detail())).toEqual({
      principal: { id: "cancelar", label: "Cancelar horário" },
      outras: ["remarcar", "whatsapp"],
    });
    expect(avisoAcoes(aviso("message-c1", { intent: "confirm" }), detail({ appointment: appt({ status: "confirmed" }) }))).toEqual({
      principal: null,
      outras: ["editar", "remarcar", "whatsapp", "cancelar"],
    });
  });

  it("pedido pelo link, agenda mudada, espera, parabéns e avisos do app", () => {
    expect(avisoAcoes(aviso("public-a1", { approval: { appointmentId: "a1" } }), detail())).toEqual({
      principal: { id: "aprovar", label: "Aprovar" },
      outras: ["whatsapp", "recusar"],
    });
    expect(avisoAcoes(aviso("agenda-a1-3"), detail()).principal).toEqual({ id: "ir", label: "Ver na agenda" });
    const waitlist = { entryId: "e", clientId: "c1", date: "2030-03-10", time: "10:00", serviceIds: [], chatText: "", entries: [] };
    expect(avisoAcoes(aviso("waitlist-x", { waitlist }), null)).toEqual({
      principal: { id: "oferecer", label: "Oferecer" },
      outras: ["agendar"],
    });
    expect(avisoAcoes(aviso("birthday-b"), null).principal).toEqual({ id: "whatsapp", label: "Abrir conversa" });
    expect(avisoAcoes(aviso("whatsapp"), null).principal?.label).toBe("Conectar de novo");
    expect(avisoAcoes(aviso("joined-x"), null).principal?.label).toBe("Ver equipe");
    expect(avisoAcoes(aviso("share-request"), null).principal?.label).toBe("Escolher clientes");
    expect(avisoAcoes(aviso("holiday-2027-01-01"), null).principal?.label).toBe("Decidir o feriado");
  });

  it("conta só para consulta não age, menos para ir a uma tela", () => {
    expect(avisoAcoes(aviso("noreply-a1"), detail({ readOnly: true }))).toEqual({ principal: null, outras: [] });
    expect(avisoAcoes(aviso("whatsapp"), detail({ readOnly: true })).principal?.id).toBe("ir");
  });

  it("mensagem sem horário ligado: só a conversa", () => {
    expect(avisoAcoes(aviso("message-c1", { intent: "reschedule" }), detail({ appointment: null }))).toEqual({
      principal: { id: "whatsapp", label: "Abrir conversa" },
      outras: [],
    });
  });

  it("cancelado só conversa; concluído edita ou conversa", () => {
    expect(avisoAcoes(aviso("noreply-a1"), detail({ appointment: appt({ status: "cancelled" }) }))).toEqual({ principal: null, outras: ["whatsapp"] });
    expect(avisoAcoes(aviso("noreply-a1"), detail({ appointment: appt({ status: "done" }) })).outras).toEqual(["editar", "whatsapp"]);
  });
});

describe("informações do card", () => {
  it("na ordem, sem o que está vazio", () => {
    const facts = avisoFatos(detail({ toldAt: "2030-03-10T07:29:00-03:00", message: "posso outro dia?" }), NOW);
    expect(facts.map((f) => f.label)).toEqual(["Serviço", "Horário", "Valor", "Aviso enviado", "Mensagem"]);
    expect(facts[1].value).toBe("hoje, 10h às 10h40");
    expect(facts[2].value.replace(/\s/g, " ")).toBe("R$ 50,00 a receber");
    expect(avisoFatos(detail({ appointment: appt({ dueCents: 0 }) }), NOW).map((f) => f.label)).toEqual(["Serviço", "Horário"]);
  });
});
