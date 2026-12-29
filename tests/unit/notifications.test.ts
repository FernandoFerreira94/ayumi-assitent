import { describe, expect, it } from "vitest";
import type { NetChange } from "@/features/appointment-history/changes";
import { keepSlotTogether } from "@/features/appointment-history/text";
import {
  agendaChangeAvisos,
  agendaChangeUrl,
  AVATAR_COLORS,
  avatarColor,
  buildAvisos,
  joinedAvisos,
  messageAvisos,
  publicBookingAvisos,
  publicBookingText,
  shareAvisos,
  noReplyAvisos,
  pendenciaAvisos,
} from "@/features/notifications/core";

describe("avisos do app", () => {
  it("tudo conectado não gera aviso", () => {
    expect(buildAvisos({ whatsapp: "open", google: true })).toEqual([]);
  });
  it("WhatsApp fora do ar e Google desconectado geram um aviso cada", () => {
    expect(buildAvisos({ whatsapp: "other", google: false }).map((a) => a.id)).toEqual(["whatsapp", "google"]);
  });
  it("WhatsApp indisponível para consulta não alarma", () => {
    expect(buildAvisos({ whatsapp: "unavailable", google: true })).toEqual([]);
  });
});

describe("pedido dos contatos no sino", () => {
  it("só aparece enquanto o pedido espera resposta, e abre a folha", () => {
    expect(shareAvisos("requested")).toEqual([
      expect.objectContaining({ title: "O salão pediu seus clientes", href: "/clientes?trazer=1" }),
    ]);
    for (const s of ["none", "shared", "declined", "stopped"] as const) expect(shareAvisos(s)).toEqual([]);
  });
});

describe("pendências no sino", () => {
  it("sem pendência não gera linha", () => {
    expect(pendenciaAvisos({ toClose: 0, toConfirm: 0, unsynced: 0, toReschedule: 0 })).toEqual([]);
  });
  it("pedido de cancelar aparece à parte do de remarcar", () => {
    const titles = pendenciaAvisos({ toClose: 0, toConfirm: 0, unsynced: 0, toReschedule: 1, toCancel: 2 }).map(
      (a) => a.title,
    );
    expect(titles).toEqual(["2 clientes querem cancelar", "1 cliente quer remarcar"]);
  });
  it("gera só os tipos com algo a resolver, no singular e no plural", () => {
    const titles = pendenciaAvisos({ toClose: 1, toConfirm: 0, unsynced: 3, toReschedule: 2 }).map((a) => a.title);
    expect(titles).toEqual([
      "2 clientes querem remarcar",
      "1 atendimento para fechar",
      "3 atendimentos fora do Google Agenda",
    ]);
  });
});

describe("mensagens novas no sino", () => {
  it("só confirmou, cancelar e remarcar viram aviso, e o toque abre a conversa", () => {
    const avisos = messageAvisos([
      { clientId: "c1", clientName: "Maria Silva", count: 1, lastBody: "1", lastIntent: "confirm" },
      { clientId: "c2", clientName: "Bia", count: 2, lastBody: "Oi, tudo bem?", lastIntent: null },
      { clientId: "c3", clientName: "Ana Lima", count: 2, lastBody: "3", lastIntent: "reschedule" },
    ]);
    expect(avisos.map((a) => a.title)).toEqual(["Maria confirmou o horário", "Ana quer remarcar"]);
    expect(avisos[0]).toMatchObject({ id: "message-c1", href: "?conversa=c1" });
    expect(avisos[1].hint).toContain("2 mensagens novas");
    expect(avisos.map((a) => a.intent)).toEqual(["confirm", "reschedule"]);
  });
  it("mensagem depois da confirmação muda o título e a cor", () => {
    const [a] = messageAvisos([{ clientId: "c1", clientName: "Nora Reis", count: 2, lastBody: "queria trocar pra sexta", lastIntent: "confirm", followUp: true }]);
    expect(a).toMatchObject({ title: "Nora confirmou e escreveu de novo", tone: "warning" });
    expect(a.hint).toContain("queria trocar");
  });
  it("quem não respondeu aparece com o horário", () => {
    const [a] = noReplyAvisos([{ id: "a1", clientId: "c9", clientName: "Bia Souza", time: "14:30", startsAt: new Date("2026-12-28T14:30:00-03:00") }]);
    expect(a).toMatchObject({ id: "noreply-a1", title: "Bia não respondeu", href: "?conversa=c9" });
    expect(a.hint).toContain("14:30");
    expect(a.appointmentId).toBe("a1");
  });
});

describe("ícone e cor dos avisos", () => {
  it("WhatsApp desconectado é vermelho e o Google é laranja", () => {
    const [w, g] = buildAvisos({ whatsapp: "other", google: false });
    expect(w).toMatchObject({ icon: "wifiOff", tone: "danger" });
    expect(g).toMatchObject({ icon: "google", tone: "warning" });
  });

  it("resposta da cliente pinta pelo pedido", () => {
    const tones = messageAvisos([
      { clientId: "a", clientName: "Ana", count: 1, lastBody: "ok", lastIntent: "confirm" },
      { clientId: "b", clientName: "Bia", count: 1, lastBody: "não vou", lastIntent: "cancel" },
      { clientId: "c", clientName: "Cris", count: 1, lastBody: "outro dia", lastIntent: "reschedule" },
    ]).map((a) => a.tone);
    expect(tones).toEqual(["success", "danger", "warning"]);
  });

  it("todo aviso de pendência tem ícone e tom", () => {
    const avisos = pendenciaAvisos({ toClose: 1, toConfirm: 1, unsynced: 1, toReschedule: 1 });
    for (const a of avisos) expect(a.icon && a.tone).toBeTruthy();
    expect(avisos.find((a) => a.id === "to-close")?.tone).toBe("info");
  });
});

describe("avatar da cliente", () => {
  it("aviso de cliente leva nome e id para as iniciais", () => {
    const [a] = noReplyAvisos([{ id: "a1", clientId: "c9", clientName: "Bia Souza", time: "14:30", startsAt: new Date("2026-12-28T14:30:00-03:00") }]);
    expect(a.client).toEqual({ id: "c9", name: "Bia Souza" });
    expect(buildAvisos({ whatsapp: "other", google: true })[0].client).toBeUndefined();
  });

  it("cor fixa por cliente", () => {
    expect(avatarColor("c9")).toBe(avatarColor("c9"));
    expect(AVATAR_COLORS).toContain(avatarColor("qualquer-id"));
  });

  it("agendamento pelo link: texto com dia da semana e hora (fuso do estúdio)", () => {
    // quinta, 14h em São Paulo
    expect(publicBookingText("Ana Souza", new Date("2030-05-16T14:00:00-03:00"))).toBe("Novo agendamento pelo link: Ana, quinta 14h");
    expect(publicBookingText("Bia", new Date("2030-05-18T09:30:00-03:00"))).toBe("Novo agendamento pelo link: Bia, sábado 9h30");
  });

  it("agendamento pelo link: aviso de sucesso com id estável", () => {
    const [a] = publicBookingAvisos([{ id: "p1", clientId: "c1", clientName: "Ana Souza", startsAt: new Date("2030-05-16T14:00:00-03:00") }]);
    expect(a).toMatchObject({ id: "public-p1", tone: "success", title: "Novo agendamento pelo link: Ana, quinta 14h", hint: "Marcou pelo link.", appointmentId: "p1" });
    expect(a.approval).toBeUndefined();
  });

  it("agendamento do link que espera o ok: aviso de ação com Aprovar/Recusar", () => {
    const [a] = publicBookingAvisos([
      { id: "p2", clientId: "c1", clientName: "Ana Souza", startsAt: new Date("2030-05-16T14:00:00-03:00"), awaitingOwner: true },
    ]);
    expect(a).toMatchObject({ id: "public-p2", tone: "warning", title: "Pedido pelo link: Ana, quinta 14h", approval: { appointmentId: "p2" } });
  });
});

describe("entrou na equipe no sino", () => {
  const now = new Date("2030-05-10T15:00:00Z");
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000);
  it("usado há 1 h vira aviso com o primeiro nome; há 73 h some", () => {
    const avisos = joinedAvisos(
      [
        { id: "a", name: "Bia Souza", usedAt: ago(1) },
        { id: "b", name: "Carla Lima", usedAt: ago(73) },
      ],
      now,
    );
    expect(avisos).toEqual([
      expect.objectContaining({ id: "joined-a", title: "Bia entrou na equipe", href: "/equipe", tone: "success" }),
    ]);
  });
});

describe("mudança de agenda", () => {
  const at = (iso: string) => new Date(`${iso}:00-03:00`);
  const net: NetChange = {
    effect: "moved",
    from: at("2026-12-24T14:00"),
    to: at("2026-12-25T10:00"),
    passedTo: null,
    last: {
      id: 7,
      appointmentId: "a1",
      kind: "moved",
      authorKind: "client_link",
      authorUserId: null,
      authorName: null,
      fromStartsAt: at("2026-12-24T14:00"),
      toStartsAt: at("2026-12-25T10:00"),
      fromProfessionalId: "ana",
      toProfessionalId: "ana",
      fromStatus: "confirmed",
      toStatus: "confirmed",
      createdAt: at("2026-12-23T10:00"),
    },
  };

  it("leva ao dia novo; quem saiu, ao dia que era", () => {
    expect(agendaChangeUrl(net)).toBe("/agenda?d=2026-12-25");
    expect(agendaChangeUrl({ ...net, to: null })).toBe("/agenda?d=2026-12-24");
  });

  it("a linha do sino não quebra o dia e a hora", () => {
    const group = { appointmentId: "a1", client: { id: "c1", name: "Lia Souza" }, rows: [net.last] };
    const [aviso] = agendaChangeAvisos([{ group, net }], new Map());
    expect(aviso!.hint).toBe(keepSlotTogether("De qui 24/12 · 14h para sex 25/12 · 10h. Pelo link."));
  });
});
