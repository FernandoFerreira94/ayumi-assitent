import { describe, expect, it, vi } from "vitest";
import {
  runTool,
  TOOL_DEFS,
  type AccountSummary,
  type ToolContext,
  type ToolDeps,
} from "@/features/suporte-ia/tools";

const ACCOUNT: AccountSummary = {
  plan: "individual",
  status: "ativa",
  trialDaysLeft: null,
  nextPayment: { date: "2027-01-10", amountCents: 4990 },
  whatsappConnected: true,
  staffCount: 1,
};

function deps(): ToolDeps {
  return {
    account: vi.fn(async () => ACCOUNT),
    payments: vi.fn(async () =>
      [1, 2, 3, 4, 5].map((i) => ({ date: `2026-1${i}-01`, amountCents: 4990, status: "pago" as const, method: "pix" as const })),
    ),
    sendAppLink: vi.fn(async () => true),
    sendPasswordReset: vi.fn(async () => true),
    sendConnectLink: vi.fn(async () => true),
  };
}

const owner: ToolContext = {
  tickets: [],
  phone: "+5512992184940",
  sender: { kind: "owner", tenants: [{ id: "t1", name: "Bella" }] },
  tenantId: "t1",
  verified: false,
};
const staff: ToolContext = { ...owner, sender: { kind: "staff", tenants: [{ id: "t1", name: "Bella" }] } };
const unknown: ToolContext = { ...owner, sender: { kind: "unknown", tenants: [] }, tenantId: null };

describe("runTool", () => {
  it("ver_conta sem tenantId → sem_conta", async () => {
    expect(await runTool("ver_conta", {}, { ...owner, tenantId: null }, deps())).toEqual({ ok: false, data: "sem_conta" });
  });
  it("ver_conta de profissional → so_dono", async () => {
    expect(await runTool("ver_conta", {}, staff, deps())).toEqual({ ok: false, data: "so_dono" });
  });
  it("usa o tenantId do contexto, nunca o que vem do modelo", async () => {
    const d = deps();
    const r = await runTool("ver_conta", { tenantId: "outro" }, owner, d);
    expect(r).toEqual({ ok: true, data: ACCOUNT });
    expect(d.account).toHaveBeenCalledWith("t1");
    expect(d.account).not.toHaveBeenCalledWith("outro");
  });
  it("mais de um estúdio e nenhum escolhido → manda perguntar qual, sem consultar a conta", async () => {
    const d = deps();
    const two = { ...owner, tenantId: null, sender: { ...owner.sender, tenants: [{ id: "t1", name: "A" }, { id: "t2", name: "B" }] } };
    expect(await runTool("ver_conta", {}, two, d)).toEqual({ ok: false, data: "use_template_qual_estudio" });
    expect(d.account).not.toHaveBeenCalled();
  });

  it("tenantId do contexto fora dos estúdios da pessoa → sem_conta", async () => {
    const d = deps();
    expect(await runTool("ver_conta", {}, { ...owner, tenantId: "t9" }, d)).toEqual({ ok: false, data: "sem_conta" });
    expect(d.account).not.toHaveBeenCalled();
  });
  it("ver_pagamentos devolve no máximo 3", async () => {
    const r = await runTool("ver_pagamentos", {}, owner, deps());
    expect(r.ok).toBe(true);
    expect((r.data as unknown[]).length).toBe(3);
  });
  it("ferramenta desconhecida", async () => {
    expect(await runTool("apagar_tudo", {}, owner, deps())).toEqual({ ok: false, data: "ferramenta_inexistente" });
  });
  it("abrir_ficha funciona sem conta", async () => {
    const r = await runTool("abrir_ficha", { ids: ["criar-conta"] }, unknown, deps());
    expect(r.ok).toBe(true);
    expect((r.data as { id: string }[])[0].id).toBe("criar-conta");
  });
  it("abrir_ficha sem id ou com id que não existe devolve ficha_inexistente", async () => {
    expect(await runTool("abrir_ficha", { ids: [] }, owner, deps())).toEqual({ ok: false, data: "ficha_inexistente" });
    expect(await runTool("abrir_ficha", {}, owner, deps())).toEqual({ ok: false, data: "ficha_inexistente" });
    expect(await runTool("abrir_ficha", { ids: "criar-conta" }, owner, deps())).toEqual({ ok: false, data: "ficha_inexistente" });
    expect(await runTool("abrir_ficha", { ids: ["nao-existe"] }, staff, deps())).toEqual({ ok: false, data: "ficha_inexistente" });
  });
  it("ação de conta de número desconhecido exige código verificado", async () => {
    const ctx: ToolContext = { ...unknown, tenantId: "t1" };
    const d = deps();
    expect(await runTool("enviar_link_redefinir_senha", {}, ctx, d)).toEqual({ ok: false, data: "nao_verificado" });
    expect(d.sendPasswordReset).not.toHaveBeenCalled();
    expect(await runTool("enviar_link_redefinir_senha", {}, { ...ctx, verified: true }, d)).toEqual({ ok: true, data: "enviado" });
    expect(d.sendPasswordReset).toHaveBeenCalledWith("t1");
  });
  it("profissional pode receber o link do app, mas não conectar o WhatsApp", async () => {
    const d = deps();
    expect(await runTool("reenviar_link_app", {}, staff, d)).toEqual({ ok: true, data: "enviado" });
    expect(d.sendAppLink).toHaveBeenCalledWith(staff.phone);
    expect(await runTool("enviar_link_conectar_whatsapp", {}, staff, d)).toEqual({ ok: false, data: "so_dono" });
  });
  it("quem ainda não tem conta também recebe o link do app", async () => {
    const d = deps();
    expect(await runTool("reenviar_link_app", {}, unknown, d)).toEqual({ ok: true, data: "enviado" });
    expect(d.sendAppLink).toHaveBeenCalledWith(unknown.phone);
  });
  it("envio que falha volta ok:false", async () => {
    const d = { ...deps(), sendConnectLink: vi.fn(async () => false) };
    expect(await runTool("enviar_link_conectar_whatsapp", {}, owner, d)).toEqual({ ok: false, data: "falhou" });
    expect(d.sendConnectLink).toHaveBeenCalledWith("t1", owner.phone);
  });
});

describe("TOOL_DEFS e AccountSummary", () => {
  it("só abrir_ficha tem parâmetro", () => {
    for (const t of TOOL_DEFS) {
      const props = Object.keys((t.input_schema as { properties?: object }).properties ?? {});
      expect(props).toEqual(t.name === "abrir_ficha" ? ["ids"] : []);
    }
    expect(TOOL_DEFS.map((t) => t.name).sort()).toEqual(
      ["abrir_ficha", "enviar_link_conectar_whatsapp", "enviar_link_redefinir_senha", "reenviar_link_app", "ver_conta", "ver_pagamentos"],
    );
  });
  it("AccountSummary não tem campo de cliente do salão", () => {
    expect(Object.keys(ACCOUNT).sort()).toEqual(
      ["nextPayment", "plan", "staffCount", "status", "trialDaysLeft", "whatsappConnected"],
    );
  });
});
