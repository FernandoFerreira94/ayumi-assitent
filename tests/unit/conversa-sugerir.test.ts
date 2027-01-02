import { describe, expect, it } from "vitest";
import { sugestaoDe } from "@/features/conversa/sugerir";
import type { Aviso } from "@/features/notifications/core";
import type { AvisoDetail } from "@/features/notifications/detail";

const now = new Date("2031-03-12T09:00:00-03:00");
const aviso = (p: Partial<Aviso>): Aviso => ({ id: "noreply-1", title: "t", hint: "h", href: "/", icon: "message", tone: "warning", ...p });
const det = (p: Partial<NonNullable<AvisoDetail["appointment"]>> = {}, d: Partial<AvisoDetail> = {}): AvisoDetail => ({
  appointment: { id: "a", clientId: "c", clientName: "Ana Lima", hasPhone: true, serviceId: "s", serviceName: "Corte", date: "2031-03-12", start: "15:00", minutes: 60, status: "pending_confirmation", statusText: "", statusTone: "wait", dueCents: 0, ...p },
  toldAt: null, message: null, durationMin: 60, asked: null, readOnly: false, ...d,
});
const vaga = (stage?: "offered" | "expired"): Aviso =>
  aviso({ id: "waitlist-x", waitlist: { entryId: "e", clientId: "c", date: "2031-03-12", time: "10:00", serviceIds: ["s"], chatText: "", entries: [{ id: "e", clientId: "c", clientName: "Bruna Reis", days: 3, chatText: "" }], offer: stage ? { stage: stage as never, at: now.toISOString() } : null } });

const casos: [string, Aviso, AvisoDetail | null, string][] = [
  ["não respondeu, falta muito", aviso({}), det(), "Sugiro pedir de novo."],
  ["não respondeu, falta pouco", aviso({}), det({ start: "11:00" }), "Falta pouco. Sugiro chamar no WhatsApp."],
  ["não respondeu, sem WhatsApp", aviso({}), det({ hasPhone: false }), "Está sem WhatsApp no cadastro. Sugiro ligar."],
  ["não respondeu, já cancelado", aviso({}), det({ status: "cancelled" }), "Esse horário já foi resolvido. Não precisa fazer nada."],
  ["quer cancelar", aviso({ id: "message-c", intent: "cancel" }), det(), "Dá para oferecer outro horário antes de cancelar."],
  ["quer remarcar, livre", aviso({ id: "message-c", intent: "reschedule" }), det({}, { asked: { date: "2031-03-13", time: "10:00" } }), "O horário pedido está livre. Sugiro aceitar."],
  ["quer remarcar, sem horário", aviso({ id: "message-c", intent: "reschedule" }), det(), "Sugiro escolher um horário novo agora."],
  ["vaga", vaga(), null, "Sugiro oferecer para Bruna, que espera há mais tempo."],
  ["para fechar", aviso({ id: "close-a" }), det({ start: "08:00" }), "Já passou. Foi atendido ou faltou?"],
  ["WhatsApp caiu", aviso({ id: "whatsapp" }), null, "Sem ele os lembretes não saem. Sugiro conectar agora."],
  ["marcou pelo link", aviso({ id: "public-a" }), det(), "Só para você saber. Já está na agenda."],
  ["pedido do link", aviso({ id: "public-a", approval: { appointmentId: "a" } }), det(), "Sugiro responder logo: o horário só vale com a sua aprovação."],
  ["confirmou", aviso({ id: "message-c", intent: "confirm", tone: "success" }), det({ status: "confirmed" }), "Está tudo certo. Não precisa fazer nada."],
  ["feriado", aviso({ id: "holiday-x" }), null, "Sugiro decidir logo, antes de alguém pedir esse dia."],
];
describe("sugestão da novidade", () => {
  it.each(casos)("%s", (_, a, d, diz) => {
    const s = sugestaoDe(a, d, now);
    expect(s).toBe(diz);
    expect(s.length).toBeLessThanOrEqual(90);
    expect(s).not.toMatch(/[—–]/);
  });
});
