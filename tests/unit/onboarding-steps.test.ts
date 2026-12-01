import { describe, expect, it } from "vitest";
import {
  canSkip,
  dotStates,
  isSkipped,
  nextStep,
  resolveStep,
  summaryRows,
  type EntryFacts,
} from "@/features/onboarding/steps";

const fresh: EntryFacts = { push: "ask", googleConnected: false, locationOn: false, profileComplete: false };

describe("ordem da entrada", () => {
  it("segue Você → Seu salão → Horários → Avisos → Agenda → Localização → Tudo pronto", () => {
    expect(nextStep("you", fresh)).toBe("salon");
    expect(nextStep("salon", fresh)).toBe("hours");
    expect(nextStep("hours", fresh)).toBe("push");
    expect(nextStep("push", fresh)).toBe("calendar");
    expect(nextStep("calendar", fresh)).toBe("location");
    expect(nextStep("location", fresh)).toBe("done");
    expect(nextStep("done", fresh)).toBe("done");
  });

  it("pula Você e Seu salão quando o perfil já está completo", () => {
    const done = { ...fresh, profileComplete: true };
    expect(resolveStep("you", done)).toBe("hours");
    expect(nextStep("you", done)).toBe("hours");
    expect(isSkipped("you", done)).toBe(true);
    expect(isSkipped("salon", done)).toBe(true);
  });

  it("pula Avisos quando a permissão já está dada ou o aparelho não recebe aviso", () => {
    expect(nextStep("hours", { ...fresh, push: "on" })).toBe("calendar");
    expect(nextStep("hours", { ...fresh, push: "none" })).toBe("calendar");
  });

  it("mantém Avisos quando bloqueado antes ou quando só falta instalar o app", () => {
    expect(nextStep("hours", { ...fresh, push: "denied" })).toBe("push");
    expect(nextStep("hours", { ...fresh, push: "install" })).toBe("push");
  });

  it("pula a Agenda quando o Google já está conectado (quem entrou com Google)", () => {
    expect(nextStep("push", { ...fresh, googleConnected: true })).toBe("location");
  });

  it("pula a Localização já ligada e vai direto ao resumo", () => {
    expect(nextStep("calendar", { ...fresh, locationOn: true })).toBe("done");
  });

  it("com tudo resolvido só Horários e o resumo aparecem", () => {
    const all: EntryFacts = { push: "on", googleConnected: true, locationOn: true, profileComplete: true };
    expect(resolveStep("push", all)).toBe("done");
    expect(isSkipped("hours", all)).toBe(false);
    expect(isSkipped("done", all)).toBe(false);
  });

  it("voltar do Google: com a agenda concedida segue para a Localização, sem ela fica na Agenda", () => {
    expect(resolveStep("calendar", { ...fresh, googleConnected: true })).toBe("location");
    expect(resolveStep("calendar", fresh)).toBe("calendar");
  });
});

describe("Pular e pontinhos", () => {
  it("só permissões têm Pular; Você, Seu salão, Horários e o resumo não", () => {
    expect(canSkip("you")).toBe(false);
    expect(canSkip("salon")).toBe(false);
    expect(canSkip("hours")).toBe(false);
    expect(canSkip("done")).toBe(false);
    expect(canSkip("push")).toBe(true);
    expect(canSkip("calendar")).toBe(true);
    expect(canSkip("location")).toBe(true);
  });

  it("são 6 pontinhos: o da tela atual acende e os de trás contam como feitos", () => {
    expect(dotStates("you")).toEqual(["now", "next", "next", "next", "next", "next"]);
    expect(dotStates("salon")).toEqual(["done", "now", "next", "next", "next", "next"]);
    expect(dotStates("hours")).toEqual(["done", "done", "now", "next", "next", "next"]);
    expect(dotStates("calendar")).toEqual(["done", "done", "done", "done", "now", "next"]);
    expect(dotStates("done")).toEqual(["done", "done", "done", "done", "done", "done"]);
  });

  it("conta antiga (só o perfil) tem 2 pontinhos", () => {
    const two = ["you", "salon"] as const;
    expect(dotStates("you", two)).toEqual(["now", "next"]);
    expect(dotStates("salon", two)).toEqual(["done", "now"]);
    expect(dotStates("done", two)).toEqual(["done", "done"]);
  });
});

describe("summaryRows", () => {
  it("mostra o que ficou ligado e o que foi pulado", () => {
    const rows = summaryRows(
      { push: "on", calendar: "google", location: "skipped" },
      { push: "on", googleConnected: true, locationOn: false, profileComplete: true },
    );
    expect(rows.map((r) => [r.label, r.status, r.ok])).toEqual([
      ["Avisos", "Ligados", true],
      ["Google Agenda", "Conectado", true],
      ["Localização", "Pulada", false],
    ]);
  });

  it("avisos bloqueados e calendário do iPhone", () => {
    const rows = summaryRows(
      { push: "denied", calendar: "iphone", location: "denied" },
      { push: "denied", googleConnected: false, locationOn: false, profileComplete: true },
    );
    expect(rows.map((r) => r.status)).toEqual(["Bloqueados", "Calendário do iPhone", "Bloqueada"]);
  });

  it("usar só a agenda do Bubbly é escolha feita, não pendência", () => {
    const rows = summaryRows(
      { push: "skipped", calendar: "bubbly", location: "skipped" },
      { push: "ask", googleConnected: false, locationOn: false, profileComplete: true },
    );
    expect(rows[1]).toMatchObject({ label: "Agenda", status: "Só a do Bubbly", ok: true });
  });

  it("telas puladas por já estarem resolvidas contam como ligadas", () => {
    const rows = summaryRows(
      { push: "skipped", calendar: "skipped", location: "skipped" },
      { push: "on", googleConnected: true, locationOn: true, profileComplete: true },
    );
    expect(rows.every((r) => r.ok)).toBe(true);
  });
});
