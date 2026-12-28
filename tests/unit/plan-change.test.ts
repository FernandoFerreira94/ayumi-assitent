import { describe, expect, it } from "vitest";
import { planNotice, type PlanKey } from "@/features/billing/plan-change";

const plain = { agenda: false, officialWhatsapp: false };
const notice = (before: string | null, now: PlanKey, facts = plain) => planNotice(before, now, facts);

describe("aviso de mudança de plano", () => {
  it("Individual para Empresa: ganha a equipe e mantém o Individual", () => {
    const n = notice("gratis:individual", "gratis:empresa")!;
    expect(n).toMatchObject({ key: "gratis:empresa", kind: "gained", title: "Seu plano agora é o Empresa", lost: [] });
    expect(n.news).toContain("Equipe de até 10 pessoas");
    expect(n.keeps).toEqual(notice("gratis:individual", "individual")!.news);
  });

  it("quem tinha a Agenda automática lê que ela saiu ao ir para o Empresa", () => {
    expect(notice("individual", "gratis:empresa", { ...plain, agenda: true })!.lost).toEqual([
      "Agenda automática (por enquanto, só no Individual)",
    ]);
  });

  it("primeira assinatura do mesmo tipo mostra o plano inteiro", () => {
    const ind = notice("gratis:individual", "individual")!;
    expect(ind).toMatchObject({ kind: "gained", title: "Seu plano agora é o Individual", keeps: [], lost: [] });
    const emp = notice("gratis:empresa", "empresa_2_3")!;
    expect(emp).toMatchObject({ kind: "gained", keeps: [], lost: [] });
    expect(emp.news).toEqual(expect.arrayContaining(["Equipe de até 3 pessoas", ...ind.news]));
  });

  it("faixa maior: só o que aumentou é novidade", () => {
    expect(notice("empresa_2_3", "empresa_4_6")!.news).toEqual(["Equipe de até 6 pessoas"]);
    expect(notice("empresa_2_3", "empresa_4_6", { ...plain, officialWhatsapp: true })!.news).toEqual([
      "Equipe de até 6 pessoas",
      "2.400 mensagens por mês no WhatsApp oficial",
    ]);
  });

  it("faixa menor: mostra o que diminuiu", () => {
    const n = notice("empresa_4_6", "empresa_2_3")!;
    expect(n).toMatchObject({ kind: "lost", news: [], lost: ["Equipe de até 6 pessoas (agora são até 3)"] });
    expect(notice("empresa_4_6", "empresa_2_3", { ...plain, officialWhatsapp: true })!.lost).toContain(
      "2.400 mensagens por mês no WhatsApp oficial (agora são 1.200)",
    );
  });

  it.each([
    ["empresa_4_6", "individual", 6],
    ["gratis:empresa", "gratis:individual", 10],
  ] as const)("%s para %s: perde tudo o que é do Empresa", (before, now, people) => {
    const n = notice(before, now)!;
    expect(n).toMatchObject({ kind: "lost", title: "Seu plano agora é o Individual", news: [] });
    expect(n.lost).toEqual(expect.arrayContaining([`Equipe de até ${people} pessoas`, "Comissão e fechamento da equipe"]));
    expect(n.keeps).toEqual(notice("gratis:individual", "individual")!.news);
  });

  it.each([
    [null, "gratis:empresa"],
    ["empresa_2_3", "empresa_2_3"],
    ["individual", "gratis:individual"],
    ["empresa_2_3", "gratis:empresa"],
    ["ouro", "individual"],
  ] as const)("%s para %s: nada a avisar", (before, now) => expect(notice(before, now)).toBeNull());

  it("nunca fala de preço nem de Mercado Pago (vale nos apps das lojas)", () => {
    const all = JSON.stringify([
      notice("gratis:individual", "gratis:empresa", { agenda: true, officialWhatsapp: true }),
      notice("empresa_7_10", "individual", { agenda: true, officialWhatsapp: true }),
    ]);
    expect(all).not.toMatch(/R\$|Mercado Pago/);
  });
});
