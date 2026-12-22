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
    search: vi.fn(async () => [{ slug: "s", title: "T", body: "B" }]),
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
  it("buscar_ajuda funciona sem conta, como interessado", async () => {
    const d = deps();
    const r = await runTool("buscar_ajuda", { assunto: "quanto custa" }, unknown, d);
    expect(r.ok).toBe(true);
    expect(d.search).toHaveBeenCalledWith("quanto custa", "interessado");
  });
  it("buscar_ajuda usa o público da pessoa e recusa assunto vazio", async () => {
    const d = deps();
    await runTool("buscar_ajuda", { assunto: "agenda" }, staff, d);
    expect(d.search).toHaveBeenCalledWith("agenda", "staff");
    expect(await runTool("buscar_ajuda", { assunto: "  " }, owner, d)).toEqual({ ok: false, data: "assunto_vazio" });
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
  it("só buscar_ajuda tem parâmetro", () => {
    for (const t of TOOL_DEFS) {
      const props = Object.keys((t.input_schema as { properties?: object }).properties ?? {});
      expect(props).toEqual(t.name === "buscar_ajuda" ? ["assunto"] : []);
    }
    expect(TOOL_DEFS.map((t) => t.name).sort()).toEqual(
      ["buscar_ajuda", "enviar_link_conectar_whatsapp", "enviar_link_redefinir_senha", "reenviar_link_app", "ver_conta", "ver_pagamentos"],
    );
  });
  it("AccountSummary não tem campo de cliente do salão", () => {
    expect(Object.keys(ACCOUNT).sort()).toEqual(
      ["nextPayment", "plan", "staffCount", "status", "trialDaysLeft", "whatsappConnected"],
    );
  });
});
