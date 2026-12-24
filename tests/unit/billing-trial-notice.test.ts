import { describe, expect, it } from "vitest";
import { LAUNCH_TRIAL_END } from "@/features/billing/trial";
import { trialEmail, trialPush } from "@/features/billing/trial-notice";

const url = "https://app.bubbly.test/ajustes/plano";

describe("trialPush", () => {
  it("aviso de 3 dias", () => {
    expect(trialPush("warn3")).toEqual({
      title: "Seu teste grátis acaba em 3 dias",
      body: "Veja os detalhes em Meu plano.",
      url: "/ajustes/plano",
      tag: "teste-3-dias",
    });
  });

  it("último dia", () => {
    const p = trialPush("lastDay");
    expect(p.title).toBe("Seu teste grátis acaba hoje");
    expect(p.body).toBe("Depois a conta fica só para consulta. Veja os detalhes em Meu plano.");
    expect(p.tag).toBe("teste-ultimo-dia");
  });
});

describe("trialEmail", () => {
  it("assunto por tipo", () => {
    const base = { name: "Studio", trialEndsAt: LAUNCH_TRIAL_END, subscribeUrl: url };
    expect(trialEmail({ ...base, kind: "warn3" }).subject).toBe("Seu teste grátis na Bubbly acaba em 3 dias");
    expect(trialEmail({ ...base, kind: "lastDay" }).subject).toBe("Seu teste grátis na Bubbly acaba hoje");
  });

  it("data em SP, link no html e no texto", () => {
    const m = trialEmail({ kind: "warn3", name: "Studio", trialEndsAt: LAUNCH_TRIAL_END, subscribeUrl: url });
    expect(m.html).toContain("07/01/2027");
    expect(m.text).toContain("07/01/2027");
    expect(m.html).toContain(`href="${url}"`);
    expect(m.text).toContain(url);
  });

  it("escapa o nome no html", () => {
    const m = trialEmail({ kind: "lastDay", name: "<b>&</b>", trialEndsAt: LAUNCH_TRIAL_END, subscribeUrl: url });
    expect(m.html).toContain("&lt;b&gt;&amp;&lt;/b&gt;");
    expect(m.html).not.toContain("<b><b>");
  });
});
