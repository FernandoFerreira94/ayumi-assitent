import { describe, expect, it } from "vitest";
import {
  canSkip,
  dotStates,
  isSkipped,
  nextStep,
  prevStep,
  resolveStep,
  summaryRows,
  type EntryFacts,
} from "@/features/onboarding/steps";

const base = { isProfessional: false, soloSalon: false };
const fresh: EntryFacts = { ...base, push: "ask", googleConnected: false, locationOn: false, profileComplete: false };

describe("ordem da entrada", () => {
  it("segue Seu assistente → Você → Seu salão → Horários → Mensagens → Avisos → Agenda → Localização → O que o Bubbly faz → Tudo pronto", () => {
    expect(nextStep("assistant", fresh)).toBe("you");
    expect(nextStep("you", fresh)).toBe("salon");
    expect(nextStep("salon", fresh)).toBe("hours");
    expect(nextStep("hours", fresh)).toBe("messages");
    expect(nextStep("messages", fresh)).toBe("push");
    expect(nextStep("push", fresh)).toBe("calendar");
    expect(nextStep("calendar", fresh)).toBe("location");
    expect(nextStep("location", fresh)).toBe("intro");
    expect(nextStep("intro", fresh)).toBe("done");
    expect(nextStep("done", fresh)).toBe("done");
  });

  it("pula Você e Seu salão quando o perfil já está completo", () => {
    const done = { ...fresh, profileComplete: true };
    expect(resolveStep("assistant", done)).toBe("assistant");
    expect(nextStep("assistant", done)).toBe("hours");
    expect(isSkipped("messages", done)).toBe(false);
    expect(isSkipped("you", done)).toBe(true);
    expect(isSkipped("salon", done)).toBe(true);
  });

  it("pula Avisos quando a permissão já está dada ou o aparelho não recebe aviso", () => {
    expect(nextStep("messages", { ...fresh, push: "on" })).toBe("calendar");
    expect(nextStep("messages", { ...fresh, push: "none" })).toBe("calendar");
  });

  it("mantém Avisos quando bloqueado antes ou quando só falta instalar o app", () => {
    expect(nextStep("messages", { ...fresh, push: "denied" })).toBe("push");
    expect(nextStep("messages", { ...fresh, push: "install" })).toBe("calendar");
  });

  it("pula a Agenda quando o Google já está conectado (quem entrou com Google)", () => {
    expect(nextStep("push", { ...fresh, googleConnected: true })).toBe("location");
  });

  it("pula a Localização já ligada e vai para O que o Bubbly faz", () => {
    expect(nextStep("calendar", { ...fresh, locationOn: true })).toBe("intro");
  });

  it("com tudo resolvido aparecem Seu assistente, Horários, Mensagens, O que o Bubbly faz e o resumo", () => {
    const all: EntryFacts = { ...base, push: "on", googleConnected: true, locationOn: true, profileComplete: true };
    expect(resolveStep("assistant", all)).toBe("assistant");
    expect(nextStep("hours", all)).toBe("messages");
    expect(nextStep("messages", all)).toBe("intro");
    expect(resolveStep("push", all)).toBe("intro");
    expect(isSkipped("hours", all)).toBe(false);
    expect(isSkipped("done", all)).toBe(false);
  });

  it("voltar do Google: com a agenda concedida segue para a Localização, sem ela fica na Agenda", () => {
    expect(resolveStep("calendar", { ...fresh, googleConnected: true })).toBe("location");
    expect(resolveStep("calendar", fresh)).toBe("calendar");
  });
});

describe("Pular e pontinhos", () => {
  it("só o opcional tem Pular (assistente, Mensagens, permissões e a apresentação); Você, Seu salão, Horários e o resumo não", () => {
    expect(canSkip("assistant")).toBe(true);
    expect(canSkip("you")).toBe(false);
    expect(canSkip("salon")).toBe(false);
    expect(canSkip("hours")).toBe(false);
    expect(canSkip("done")).toBe(false);
    expect(canSkip("push")).toBe(true);
    expect(canSkip("calendar")).toBe(true);
    expect(canSkip("location")).toBe(true);
    expect(canSkip("messages")).toBe(true);
    expect(canSkip("intro")).toBe(true);
  });

  it("a barra tem 9 trechos: o da tela atual acende e os de trás contam como feitos", () => {
    const n = (s: string) => s.split(",");
    expect(dotStates("assistant")).toEqual(n("now,next,next,next,next,next,next,next,next"));
    expect(dotStates("you")).toEqual(n("done,now,next,next,next,next,next,next,next"));
    expect(dotStates("salon")).toEqual(n("done,done,now,next,next,next,next,next,next"));
    expect(dotStates("messages")).toEqual(n("done,done,done,done,now,next,next,next,next"));
    expect(dotStates("calendar")).toEqual(n("done,done,done,done,done,done,now,next,next"));
    expect(dotStates("intro")).toEqual(n("done,done,done,done,done,done,done,done,now"));
    expect(dotStates("done")).toEqual(n("done,done,done,done,done,done,done,done,done"));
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
      { push: "on", calendar: "google", location: "skipped", lock: "skipped" },
      { ...base, push: "on", googleConnected: true, locationOn: false, profileComplete: true },
    );
    expect(rows.map((r) => [r.label, r.status, r.ok])).toEqual([
      ["Avisos", "Ligados", true],
      ["Google Agenda", "Conectado", true],
      ["Localização", "Pulada", false],
    ]);
  });

  it("avisos bloqueados e calendário do iPhone", () => {
    const rows = summaryRows(
      { push: "denied", calendar: "iphone", location: "denied", lock: "skipped" },
      { ...base, push: "denied", googleConnected: false, locationOn: false, profileComplete: true },
    );
    expect(rows.map((r) => r.status)).toEqual(["Bloqueados", "Calendário do iPhone", "Bloqueada"]);
  });

  it("usar só a agenda do Bubbly é escolha feita, não pendência", () => {
    const rows = summaryRows(
      { push: "skipped", calendar: "bubbly", location: "skipped", lock: "skipped" },
      { ...base, push: "ask", googleConnected: false, locationOn: false, profileComplete: true },
    );
    expect(rows[1]).toMatchObject({ label: "Agenda", status: "Só a do Bubbly", ok: true });
  });

  it("telas puladas por já estarem resolvidas contam como ligadas", () => {
    const rows = summaryRows(
      { push: "skipped", calendar: "skipped", location: "skipped", lock: "skipped" },
      { ...base, push: "on", googleConnected: true, locationOn: true, profileComplete: true },
    );
    expect(rows.every((r) => r.ok)).toBe(true);
  });
});

describe("Trazer seus clientes", () => {
  const pro: EntryFacts = { ...fresh, profileComplete: true, isProfessional: true };

  it("só a profissional de salão com equipe vê o passo", () => {
    expect(isSkipped("contacts", pro)).toBe(false);
    expect(isSkipped("contacts", { ...pro, isProfessional: false })).toBe(true);
    expect(isSkipped("contacts", { ...pro, soloSalon: true })).toBe(true);
  });

  it("vem antes de Horários; quem não é profissional passa direto", () => {
    expect(resolveStep("contacts", pro)).toBe("contacts");
    expect(nextStep("contacts", pro)).toBe("hours");
    expect(resolveStep("contacts", { ...pro, isProfessional: false })).toBe("hours");
  });

  it("a profissional convidada escolhe o mascote antes do convite (perfil pronto pula Você e Seu salão)", () => {
    expect(nextStep("assistant", pro)).toBe("contacts");
    expect(prevStep("contacts", pro)).toBe("assistant");
  });
});

describe("Voltar", () => {
  it("o mascote é a primeira tela: não há para onde voltar; Você volta a ele", () => {
    expect(prevStep("assistant", fresh)).toBeNull();
    expect(prevStep("you", fresh)).toBe("assistant");
  });
});

describe("passo do idioma", () => {
  const comIdioma: EntryFacts = { ...fresh, canPickLanguage: true };

  it("vem antes do Seu assistente, só para quem pode escolher", () => {
    expect(resolveStep("language", comIdioma)).toBe("language");
    expect(nextStep("language", comIdioma)).toBe("assistant");
    expect(resolveStep("language", fresh)).toBe("assistant");
    expect(prevStep("assistant", comIdioma)).toBe("language");
    expect(prevStep("assistant", fresh)).toBeNull();
  });

  it("não tem Pular e divide o primeiro trecho da barra", () => {
    expect(canSkip("language")).toBe(false);
    expect(dotStates("language")).toEqual(dotStates("assistant"));
    expect(dotStates("language")).toHaveLength(9);
  });
});
