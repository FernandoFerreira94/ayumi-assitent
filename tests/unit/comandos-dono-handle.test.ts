import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleOwner, type OwnerDeps } from "@/features/comandos-dono/handle";
import type { Read } from "@/features/comandos-dono/interpret";
import type { OpenRequest, Payload } from "@/features/comandos-dono/requests";
import type { Form } from "@/features/comandos-dono/rules";

const NOW = new Date("2026-12-28T15:00:00Z");
const OWNER = "+5511911112222";
const MSG = "bubbly uma lead chamada Maria Júlia do telefone 12 98888-7777, dei 1 mes para teste e ja manda msg de boas vindas";
const form = (f: Partial<Form> = {}): Form => ({
  nome: "Maria Júlia", telefone: "12 98888-7777", email: null, nota: null, dias: 30, boas_vindas: true, ...f,
});
const pedido = (f: Partial<Form> = {}): Read => ({ tipo: "pedido", form: form(f) });

function setup(reads: (Read | null)[] = [pedido()]) {
  let open: OpenRequest | null = null;
  let now = NOW;
  const history: { role: "in" | "out"; text: string }[] = [];
  const done = new Set<string>();
  let n = 0;
  const execute = vi.fn<OwnerDeps["execute"]>(async (i) => {
    if (done.has(i.requestId) || open?.id !== i.requestId) return { status: "gone" };
    done.add(i.requestId);
    open = null;
    return { status: "ok", leadId: "lead-1", endsAt: i.tenantId ? new Date("2027-02-08T02:59:59.999Z") : null };
  });
  const welcome = vi.fn<OwnerDeps["welcome"]>(async () => "sent");
  const deps: OwnerDeps = {
    read: vi.fn(async () => reads.shift() ?? null),
    overCap: async () => false,
    requests: {
      async current(_, at) {
        if (!open) return null;
        if (open.expiresAt <= at) {
          open = null;
          return { expired: true };
        }
        return open;
      },
      async open(i) {
        open = { id: `r${++n}`, status: i.status, payload: i.payload as Payload, expiresAt: new Date(i.now.getTime() + 15 * 60_000) };
        return open.id;
      },
      async close() {
        open = null;
      },
    },
    accounts: vi.fn(async () => [] as string[]),
    checkAccount: vi.fn(async () => ({ ok: true as const, currentEnd: new Date("2027-01-09T02:59:59.999Z"), createdAt: NOW })),
    usedToday: vi.fn(async () => ({ grants: 0, welcomes: 0 })),
    execute,
    welcome,
    markWelcomed: vi.fn(async () => {}),
    findLeads: vi.fn(async () => []),
    alert: vi.fn(async () => {}),
    now: () => now,
  };
  const say = async (text: string) => {
    const r = await handleOwner({ phone: OWNER, text, messageId: `M${++n}`, history: [...history] }, deps);
    history.push({ role: "in", text });
    if (r) history.push({ role: "out", text: r.text });
    return r?.text ?? null;
  };
  const other = (text: string) => history.push({ role: "out", text });
  return { deps, say, other, execute, welcome, later: (ms: number) => (now = new Date(NOW.getTime() + ms)) };
}

const CONFIRM = `Confere pra mim? 🫧
Maria Júlia, (12) 98888-7777
• Salvar o contato
• 30 dias grátis, contados do cadastro
• Mandar as boas-vindas com o link agora
Posso fazer?`;

const WELCOME = `Oi, Maria Júlia! Eu sou a Bubbly 🫧

Você ganhou 30 dias grátis para testar a agenda e a gestão do seu negócio.

Crie sua conta por aqui: https://app.bubbly.app.br/login
No cadastro, informe este mesmo número de telefone e os dias entram sozinhos.

Qualquer dúvida, é só me responder aqui 💜`;

describe("comandos do dono", () => {
  beforeEach(() => vi.clearAllMocks());

  it("exemplo completo: confirma, e só depois do sim grava e manda", async () => {
    const s = setup();
    expect(await s.say(MSG)).toBe(CONFIRM);
    expect(s.execute).not.toHaveBeenCalled();
    expect(s.welcome).not.toHaveBeenCalled();
    expect(await s.say("sim")).toBe("Feito! Contato salvo, 30 dias reservados e boas-vindas enviadas.");
    expect(s.welcome).toHaveBeenCalledWith(expect.objectContaining({ phone: "+5512988887777", text: WELCOME }));
    expect(s.deps.alert).toHaveBeenCalledWith("Comando pelo WhatsApp: 30 dias grátis e 1 mensagem");
    expect(s.deps.read).toHaveBeenCalledTimes(1);
  });

  it("dois sim ao mesmo tempo liberam uma vez", async () => {
    const s = setup();
    await s.say(MSG);
    await Promise.all([s.say("sim"), s.say("sim")]);
    expect(s.welcome).toHaveBeenCalledTimes(1);
  });

  it("sim, mas 15 dias: nova confirmação, nada feito", async () => {
    const s = setup([pedido(), pedido({ dias: 15 })]);
    await s.say(MSG);
    expect(await s.say("sim mas 15 dias")).toContain("• 15 dias grátis");
    expect(s.execute).not.toHaveBeenCalled();
  });

  it("não cancela; sim sem pedido segue a conversa comum; sim vencido avisa", async () => {
    const s = setup();
    expect(await s.say("sim")).not.toBe("Feito!");
    await s.say(MSG);
    expect(await s.say("não")).toBe("Tudo bem, não fiz nada.");
    const t = setup();
    await t.say(MSG);
    t.later(16 * 60_000);
    expect(await t.say("sim")).toBe("Esse pedido passou do tempo. Me manda de novo?");
    expect(t.execute).not.toHaveBeenCalled();
    const u = setup([{ tipo: "outro" }]);
    expect(await u.say("sim")).toBeNull();
    expect(u.deps.read).not.toHaveBeenCalled();
  });

  it("só salvar é feito na hora", async () => {
    const s = setup([pedido({ dias: null, boas_vindas: false })]);
    expect(await s.say("salva a Maria Júlia 12 98888-7777")).toBe("Salvei: Maria Júlia, (12) 98888-7777.");
    expect(s.execute).toHaveBeenCalledTimes(1);
    expect(s.welcome).not.toHaveBeenCalled();
  });

  it("dado faltando: pergunta e depois confirma com o que já tinha", async () => {
    const s = setup([pedido({ telefone: "129999999" }), pedido()]);
    expect(await s.say("lead Maria Júlia 129999999 1 mês")).toBe("O telefone parece incompleto. Me manda com DDD?");
    expect(await s.say("12 98888-7777")).toContain("Posso fazer?");
  });

  it("conta existente mostra a data final; recusa de assinante não abre pedido", async () => {
    const s = setup();
    vi.mocked(s.deps.accounts).mockResolvedValue(["t1"]);
    expect(await s.say(MSG)).toContain("• 30 dias grátis: o teste vai até 07/02/2027");
    expect(await s.say("sim")).toBe("Feito! Contato salvo, teste até 07/02/2027 e boas-vindas enviadas.");
    expect(s.welcome.mock.calls[0]![0].text).toContain("Seu teste grátis agora vai até 07/02/2027. É só entrar por aqui: https://app.bubbly.app.br");
    const t = setup();
    vi.mocked(t.deps.accounts).mockResolvedValue(["t1"]);
    vi.mocked(t.deps.checkAccount).mockResolvedValue({ ok: false, reason: "subscribed" });
    expect(await t.say(MSG)).toBe("Essa conta já tem assinatura. Para dar cortesia, use o Admin.");
    expect(await t.say("sim")).toBeNull();
    expect(t.execute).not.toHaveBeenCalled();
  });

  it("mais de uma conta com o telefone: pede o e-mail", async () => {
    const s = setup();
    vi.mocked(s.deps.accounts).mockResolvedValue(["t1", "t2"]);
    expect(await s.say(MSG)).toBe("Achei mais de uma conta com esse telefone. Qual é o e-mail da conta?");
  });

  it("sem dias, o texto das boas-vindas não fala em dias", async () => {
    const s = setup([pedido({ dias: null })]);
    await s.say(MSG);
    await s.say("sim");
    const text = s.welcome.mock.calls[0]![0].text;
    expect(text).toContain("Crie sua conta por aqui");
    expect(text).not.toMatch(/dias|mesmo número/);
  });

  it.each([
    ["rejected", "mas esse número não tem WhatsApp."],
    ["unknown", "mas não sei se a mensagem saiu. Confira a conversa."],
    ["opt_out", "mas essa pessoa pediu para não receber mensagens."],
  ] as const)("envio %s diz o que foi e o que não foi feito", async (result, tail) => {
    const s = setup();
    s.welcome.mockResolvedValue(result);
    await s.say(MSG);
    expect(await s.say("sim")).toBe(`Contato salvo e 30 dias reservados, ${tail}`);
    expect(s.deps.markWelcomed).not.toHaveBeenCalled();
  });

  it("falha ao gravar depois do sim avisa em vez de ficar muda", async () => {
    const s = setup();
    s.execute.mockRejectedValue(new Error("banco"));
    await s.say(MSG);
    expect(await s.say("sim")).toBe("Não consegui fazer agora. Confira no Admin e me manda de novo.");
    expect(s.welcome).not.toHaveBeenCalled();
  });

  it("sim que responde a outra conversa não executa o pedido aberto", async () => {
    const s = setup([pedido(), { tipo: "outro" }]);
    await s.say(MSG);
    await s.say("como funciona a agenda?");
    s.other("É assim. Quer ver um vídeo?");
    expect(await s.say("sim")).toBeNull();
    expect(await s.say("sim")).toBeNull();
    expect(s.execute).not.toHaveBeenCalled();
  });

  it("tetos do dia", async () => {
    const s = setup();
    vi.mocked(s.deps.usedToday).mockResolvedValue({ grants: 10, welcomes: 0 });
    expect(await s.say(MSG)).toBe("Já foram 10 liberações hoje. Use o Admin ou tente amanhã.");
    const t = setup();
    vi.mocked(t.deps.usedToday).mockResolvedValue({ grants: 0, welcomes: 20 });
    expect(await t.say(MSG)).toBe("Já foram 20 mensagens hoje. Tente amanhã.");
  });

  it("modelo fora do ar ou teto de IA: nada feito", async () => {
    const s = setup([null]);
    expect(await s.say(MSG)).toBe("Não consegui entender agora. Me manda de novo?");
    const t = setup();
    t.deps.overCap = async () => true;
    expect(await t.say(MSG)).toBe("Não consegui entender agora. Me manda de novo?");
    expect(t.deps.read).not.toHaveBeenCalled();
  });

  it("comando que não faz recebe a lista; conversa comum segue o suporte", async () => {
    expect(await setup([{ tipo: "nao_faz" }]).say("cancela o Studio X")).toContain("Por aqui eu só salvo contato");
    expect(await setup([{ tipo: "outro" }]).say("oi")).toBeNull();
  });

  it("busca", async () => {
    const s = setup([{ tipo: "buscar", termo: "Maria" }]);
    expect(await s.say("já salvei a Maria?")).toBe("Não achei contato com “Maria”.");
    const t = setup([{ tipo: "buscar", termo: "Maria" }]);
    vi.mocked(t.deps.findLeads).mockResolvedValue([
      { id: "1", name: "Maria", phone: "+5512988887777", email: null, note: null, tenantId: null, grantDays: 30, grantAppliedAt: null, welcomedAt: NOW, createdAt: NOW },
    ]);
    expect(await t.say("maria?")).toBe("Achei:\n• Maria, (12) 98888-7777: 30 dias reservados, boas-vindas enviadas");
  });
});
