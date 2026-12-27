import { describe, expect, it } from "vitest";
import { bellChangeFor, bellItems, changeText, netChangeFor, SCHEDULE_KINDS, sinceOwnChange } from "@/features/appointment-history/changes";
import type { EventRow } from "@/features/appointment-history/text";
import type { Member } from "@/features/push/recipients";

const at = (iso: string) => new Date(`${iso}:00-03:00`);
const h14 = at("2026-12-24T14:00");
const h15 = at("2026-12-24T15:00");
const h16 = at("2026-12-24T16:00");
const names = new Map([
  ["ana", "Ana"],
  ["bia", "Bia"],
]);

const base: EventRow = {
  id: 1,
  appointmentId: "a1",
  kind: "created",
  authorKind: "staff",
  authorUserId: "u-carla",
  authorName: "Carla",
  fromStartsAt: null,
  toStartsAt: h14,
  fromProfessionalId: null,
  toProfessionalId: "ana",
  fromStatus: null,
  toStatus: "confirmed",
  createdAt: at("2026-12-23T10:00"),
};
const change = (over: Partial<EventRow>): EventRow => ({
  ...base,
  fromStartsAt: over.toStartsAt ?? h14,
  fromProfessionalId: "ana",
  fromStatus: "confirmed",
  ...over,
});
const created = (to: Date, over: Partial<EventRow> = {}): EventRow => ({ ...base, toStartsAt: to, ...over });
const moved = (from: Date, to: Date, over: Partial<EventRow> = {}) =>
  change({ kind: "moved", fromStartsAt: from, toStartsAt: to, ...over });
const cancelled = (over: Partial<EventRow> = {}) => change({ kind: "cancelled", toStatus: "cancelled", ...over });
const reopened = () => change({ kind: "reopened", fromStatus: "cancelled" });
const passed = (over: Partial<EventRow> = {}) =>
  change({ kind: "professional_changed", toProfessionalId: "bia", ...over });
const refused = () =>
  change({ kind: "refused", fromStatus: "pending_confirmation", toStatus: "cancelled" });

const net = (pro: string | null, rows: EventRow[]) => netChangeFor(pro, rows);

describe("netChangeFor", () => {
  it("horário novo entra", () => {
    expect(net("ana", [created(h14)])).toMatchObject({ effect: "added", from: null, to: h14 });
  });

  it("o que foi desfeito não conta", () => {
    expect(net("ana", [moved(h14, h15), moved(h15, h14)])).toBeNull();
    expect(net("ana", [cancelled(), reopened()])).toBeNull();
    expect(net("ana", [created(h14), cancelled()])).toBeNull();
  });

  it("vale o resultado final", () => {
    expect(net("ana", [created(h14), moved(h14, h16)])).toMatchObject({ effect: "added", to: h16 });
    expect(net("ana", [moved(h14, h15)])).toMatchObject({ effect: "moved", from: h14, to: h15 });
  });

  it("passar de profissional sai de uma e entra na outra", () => {
    expect(net("ana", [passed()])).toMatchObject({ effect: "removed", from: h14, to: null, passedTo: "bia" });
    expect(net("bia", [passed()])).toMatchObject({ effect: "added", to: h14 });
  });

  it("recusado sai sem ir para ninguém", () => {
    expect(net("ana", [refused()])).toMatchObject({ effect: "removed", passedTo: null });
  });

  it("na agenda do salão todo, trocar só de profissional não é mudança", () => {
    expect(net(null, [passed()])).toBeNull();
  });

  it("horário de outra profissional não aparece; sem linhas não há mudança", () => {
    expect(net("bia", [moved(h14, h15)])).toBeNull();
    expect(net("ana", [])).toBeNull();
  });

  it("tipos que mudam a agenda", () => {
    expect(SCHEDULE_KINDS).toEqual(["created", "moved", "professional_changed", "cancelled", "refused", "reopened"]);
  });

  it("concluir, faltar e reabrir um concluído ficam calados no sino e no celular", () => {
    for (const k of ["done", "no_show", "resumed"]) expect(SCHEDULE_KINDS).not.toContain(k);
  });
});

describe("bellChangeFor", () => {
  const ana: Member = { userId: "u-ana", role: "professional", professionalId: "ana" };
  const bia: Member = { userId: "u-bia", role: "professional", professionalId: "bia" };
  const owner: Member = { userId: "u-dona", role: "owner", professionalId: null };
  const admin: Member = { userId: "u-gerente", role: "admin", professionalId: null };
  const whatsapp = { authorKind: "client_whatsapp", authorUserId: null, authorName: null } as const;
  const link = { authorKind: "client_link", authorUserId: null, authorName: null } as const;
  const system = { authorKind: "system", authorUserId: null, authorName: null } as const;

  it("quem fez a última mudança não vê", () => {
    expect(bellChangeFor(ana, [moved(h14, h15, { authorUserId: "u-ana" })])).toBeNull();
  });

  it("compara com o que a pessoa já sabe: o que ela mesma fez é o ponto de partida", () => {
    const own = created(h14, { authorUserId: "u-ana" });
    expect(bellChangeFor(ana, [own, cancelled()])).toMatchObject({ effect: "removed", from: h14 });
    expect(bellChangeFor(ana, [own, moved(h14, h15)])).toMatchObject({ effect: "moved", from: h14, to: h15 });
    const booked = created(h14, { authorUserId: "u-dona" });
    expect(bellChangeFor(owner, [booked, moved(h14, h15, whatsapp)])).toMatchObject({
      effect: "moved",
      from: h14,
      to: h15,
    });
    expect(bellChangeFor(ana, [moved(h14, h15), moved(h15, h16, { authorUserId: "u-ana" })])).toBeNull();
  });

  it("mudança própria no meio: só conta o que veio depois", () => {
    const mine = moved(h14, h15, { authorUserId: "u-ana" });
    const after = moved(h15, h16);
    const rows = [created(h14), mine, after];
    expect(sinceOwnChange("u-ana", rows)).toEqual([after]);
    expect(sinceOwnChange("u-bia", rows)).toEqual(rows);
    expect(sinceOwnChange("u-ana", [created(h14), mine])).toEqual([]);
    expect(bellChangeFor(ana, rows)).toMatchObject({ effect: "moved", from: h15, to: h16 });
  });

  it("mudança da equipe aparece só para a agenda afetada", () => {
    const rows = [moved(h14, h15, { authorUserId: "u-gerente" })];
    expect(bellChangeFor(ana, rows)).toMatchObject({ effect: "moved" });
    expect(bellChangeFor(owner, rows)).toBeNull();
    expect(bellChangeFor(bia, rows)).toBeNull();
    expect(bellChangeFor({ ...owner, professionalId: "ana" }, rows)).toMatchObject({ effect: "moved" });
  });

  it("aceite pelo WhatsApp: a profissional, a dona e a gerente veem", () => {
    const rows = [moved(h14, h15, whatsapp)];
    for (const viewer of [ana, owner, admin]) {
      expect(bellChangeFor(viewer, rows)).toMatchObject({ effect: "moved" });
    }
    expect(bellChangeFor(bia, rows)).toBeNull();
  });

  it("marcado pelo link ou pelo sistema já teve aviso próprio; o sistema por último esconde tudo", () => {
    expect(bellChangeFor(ana, [created(h14, link), moved(h14, h15)])).toMatchObject({ effect: "moved", from: h14 });
    expect(bellChangeFor(ana, [created(h14, link)])).toBeNull();
    expect(bellChangeFor(owner, [created(h14, link)])).toBeNull();
    expect(bellChangeFor(ana, [created(h14, system)])).toBeNull();
    expect(bellChangeFor(ana, [moved(h14, h15), moved(h15, h16, system)])).toBeNull();
  });

  it("remarcado pelo link: a profissional, a dona e a gerente veem", () => {
    for (const viewer of [ana, owner, admin]) {
      expect(bellChangeFor(viewer, [moved(h14, h15, link)])).toMatchObject({ effect: "moved", from: h14, to: h15 });
    }
    expect(bellChangeFor(bia, [moved(h14, h15, link)])).toBeNull();
    // A marcação pelo link fica de fora; a comparação parte da remarcação
    expect(bellChangeFor(ana, [created(h14, link), moved(h14, h15, link)])).toMatchObject({
      effect: "moved",
      from: h14,
      to: h15,
    });
    expect(bellChangeFor(ana, [moved(h14, h15), moved(h15, h16, link)])).toMatchObject({ from: h14, to: h16 });
  });

  it("horário que já tem a linha do agendamento pelo link não ganha outra quando o link remarca", () => {
    const group = { appointmentId: "a1", client: { id: "c1", name: "Lia" }, rows: [moved(h14, h15, link)] };
    expect(bellItems(ana, [group], new Set())).toMatchObject([{ group, net: { effect: "moved" } }]);
    expect(bellItems(ana, [group], new Set(["a1"]))).toEqual([]);
    // Mudança de outra pessoa continua com a linha própria
    const team = { ...group, rows: [moved(h14, h15)] };
    expect(bellItems(ana, [team], new Set(["a1"]))).toHaveLength(1);
  });

  it("recepção nunca vê", () => {
    const reception: Member = { userId: "u-rec", role: "reception", professionalId: "ana" };
    expect(bellChangeFor(reception, [moved(h14, h15)])).toBeNull();
    expect(bellChangeFor(reception, [moved(h14, h15, whatsapp)])).toBeNull();
  });
});

describe("changeText", () => {
  const text = (pro: string, rows: EventRow[]) => changeText(netChangeFor(pro, rows)!, "Ana", names);
  const h25 = at("2026-12-25T10:00");

  it("novo, mudou, passou e cancelado", () => {
    expect(text("ana", [created(h14)])).toEqual({ title: "Novo horário: Ana", body: "qui 24/12 · 14h. Por Carla." });
    expect(text("ana", [moved(h14, h25)])).toEqual({
      title: "Horário de Ana mudou",
      body: "De qui 24/12 · 14h para sex 25/12 · 10h. Por Carla.",
    });
    expect(text("ana", [passed()])).toEqual({
      title: "Horário de Ana saiu da sua agenda",
      body: "qui 24/12 · 14h passou para Bia. Por Carla.",
    });
    expect(text("ana", [cancelled()])).toEqual({
      title: "Horário de Ana foi cancelado",
      body: "qui 24/12 · 14h. Por Carla.",
    });
  });

  it("pedido recusado não é chamado de cancelado", () => {
    expect(text("ana", [refused()])).toEqual({ title: "Pedido de Ana foi recusado", body: "qui 24/12 · 14h. Por Carla." });
  });

  it("quem fez, pelo WhatsApp e pela IA", () => {
    const by = (authorKind: EventRow["authorKind"]) =>
      text("ana", [created(h14, { authorKind, authorUserId: null, authorName: null })]).body;
    expect(by("client_whatsapp")).toBe("qui 24/12 · 14h. Pelo WhatsApp.");
    expect(by("client_link")).toBe("qui 24/12 · 14h. Pelo link.");
    expect(by("ai")).toBe("qui 24/12 · 14h. Pela IA.");
    expect(by("staff")).toBe("qui 24/12 · 14h. Por alguém da equipe.");
  });
});
