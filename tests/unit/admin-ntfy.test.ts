import { describe, expect, it, vi } from "vitest";
import { supportHumanAlert, signupAlert, supportWaAlert } from "@/features/admin/alerts-text";
import { sendNtfy } from "@/features/admin/ntfy";

describe("aviso do dono pelo ntfy", () => {
  it("sem tópico configurado não manda nada", async () => {
    const f = vi.fn();
    expect(await sendNtfy(signupAlert(), undefined, f)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it("manda o texto do push para o tópico, com link para o painel", async () => {
    const f = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    expect(await sendNtfy(signupAlert(), "https://ntfy.sh/topico", f)).toBe(true);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://ntfy.sh/topico");
    expect(init.body).toBe(signupAlert().body);
    expect(init.headers.Title).toBe("Bubbly Admin");
    expect(init.headers.Click).toBe("https://app.bubbly.app.br/admin/uso");
  });

  it("falha de rede não derruba quem chamou", async () => {
    const f = vi.fn().mockRejectedValue(new Error("offline"));
    expect(await sendNtfy(signupAlert(), "https://ntfy.sh/topico", f)).toBe(false);
  });

  it("queda do número de suporte sai como urgente e abre o Admin > Suporte", async () => {
    const f = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    await sendNtfy(supportWaAlert("down"), "https://ntfy.sh/topico", f, { tags: "rotating_light", priority: "high" });
    const [, init] = f.mock.calls[0];
    expect(init.headers).toMatchObject({
      Tags: "rotating_light",
      Priority: "high",
      Click: "https://app.bubbly.app.br/admin/suporte",
    });
    expect(init.body).toContain("desconectado");
  });

  describe("aviso de atendimento humano", () => {
    const reasons = [
      ["dinheiro", "dúvida de pagamento"],
      ["cancelamento", "quer cancelar"],
      ["exclusao", "quer apagar a conta"],
      ["reembolso", "pediu reembolso"],
      ["bug", "erro no app"],
      ["reclamacao", "reclamação"],
      ["pediu_pessoa", "quer falar com uma pessoa"],
      ["nao_sei", "a Bubbly não soube responder"],
      ["complicou", "a conversa complicou"],
      ["esperando", "a pessoa escreveu de novo e espera você"],
      ["falha", "a Bubbly não conseguiu responder"],
    ] as const;

    it.each(reasons)("motivo %s tem texto, abre o Admin > Suporte e não traz dado pessoal", (reason, text) => {
      const p = supportHumanAlert(reason);
      expect(p).toMatchObject({ title: "Bubbly Admin", url: "/admin/suporte", tag: "bolha-human" });
      expect(p.body).toBe(`Atendimento no WhatsApp de suporte: ${text}.`);
      expect(p.body).not.toMatch(/\d/);
    });
  });
});
