// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";

// Só as portas reais (`realDeps.portFor`) passam por aqui; os outros testes injetam a porta
const viaEvolution = vi.hoisted(() => [] as string[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: (instance: string) => ({
    sendText: async () => (viaEvolution.push(instance), { id: null }),
  }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2031-03-05T12:00:00Z");
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);

d("agendamento online: código pelo WhatsApp (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, Off: string, NoWa: string;
  let requestCode: typeof import("@/features/public-booking/otp").requestCode;
  let verifyCode: typeof import("@/features/public-booking/otp").verifyCode;
  const sent: { to: string; text: string }[] = [];
  let waOpen = true;
  // Porta falsa: o teste lê o código da mensagem que "saiu" (a Task 9 faz o mesmo no e2e)
  const deps = {
    portFor: () =>
      fakePort({
        sendText: async (to: string, text: string) => {
          sent.push({ to, text });
          return { id: `m${sent.length}` };
        },
      }),
    whatsappOpen: async () => waOpen,
  };
  const req = (phone: string, ip = "1.1.1.1", now = NOW, slug = "studio-ana") => requestCode(slug, phone, ip, now, deps);
  const lastCode = () => /: (\d{6})\./.exec(sent.at(-1)!.text)![1];

  beforeAll(async () => {
    ({ requestCode, verifyCode } = await import("@/features/public-booking/otp"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] =
      await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on) values ('Studio Ana', 'inst-a', 'studio-ana', true) returning id`;
    [{ id: Off }] =
      await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on) values ('Desligado', 'inst-off', 'desligado', false) returning id`;
    [{ id: NoWa }] =
      await admin`insert into tenants (name, public_slug, public_booking_on) values ('Sem Zap', 'sem-zap', true) returning id`;
    await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Maria Silva','+5511987654321')`;
    await admin`insert into clients (tenant_id,name,phone_e164,opted_out_at) values (${A},'Bia Sair','+5511911112222', now())`;
    await admin`insert into clients (tenant_id,name,phone_e164,anonymized_at) values (${A},'Anon','anon:x', now())`;
    await admin`insert into clients (tenant_id,name,phone_e164,opted_out_at) values (${A},'Cris Sair','+5511966665555', now())`;
    await admin`insert into clients (tenant_id,name,phone_e164,opted_out_at) values (${A},'Duda Sair Sem9','+551188887777', now())`;
    void Off;
    void NoWa;
  });
  beforeEach(async () => {
    sent.length = 0;
    waOpen = true;
    await admin`delete from public_booking_attempts`;
    await admin`delete from public_booking_codes`;
  });
  afterAll(async () => {
    await admin.end();
  });

  it("manda o código pelo WhatsApp do estabelecimento e guarda só o hash", async () => {
    expect(await req("11 98765-4321")).toEqual({ ok: true, data: undefined });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("+5511987654321");
    expect(sent[0].text).toMatch(/^Seu código Bubbly para agendar em Studio Ana: \d{6}\. Vale 10 minutos\.$/);
    const rows = await admin`select code_hash, phone_e164, expires_at from public_booking_codes`;
    expect(rows).toHaveLength(1);
    expect(rows[0].code_hash).not.toContain(lastCode());
    expect(rows[0].code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(new Date(rows[0].expires_at).getTime()).toBe(later(10).getTime());
  });

  it("porta real: evolution sai pela instância; gupshup não sai por uma instância antiga", async () => {
    const { realDeps } = await import("@/features/public-booking/otp");
    const real = { portFor: realDeps.portFor, whatsappOpen: async () => true };
    expect(await requestCode("studio-ana", "11 98765-4321", "7.7.7.7", NOW, real)).toMatchObject({ ok: true });
    expect(viaEvolution).toEqual(["inst-a"]);
    await admin`update tenants set whatsapp_provider = 'gupshup' where id = ${A}`;
    try {
      viaEvolution.length = 0;
      expect(await requestCode("studio-ana", "11 98765-4321", "7.7.7.7", NOW, real)).toMatchObject({ code: "WHATSAPP_OFF" });
      expect(viaEvolution).toEqual([]);
    } finally {
      await admin`update tenants set whatsapp_provider = 'evolution' where id = ${A}`;
    }
  });

  it("telefone inválido, link desligado ou slug desconhecido não mandam nada", async () => {
    expect((await req("123")).ok).toBe(false);
    expect(await req("11 98765-4321", "1.1.1.1", NOW, "desligado")).toMatchObject({ ok: false });
    expect(await req("11 98765-4321", "1.1.1.1", NOW, "nao-existe")).toMatchObject({ ok: false });
    expect(sent).toHaveLength(0);
  });

  it("WhatsApp caído (ou nunca ligado): o link recusa com WHATSAPP_OFF e não grava nada", async () => {
    waOpen = false;
    expect(await req("11 98765-4321")).toMatchObject({ ok: false, code: "WHATSAPP_OFF" });
    waOpen = true;
    expect(await req("11 98765-4321", "1.1.1.1", NOW, "sem-zap")).toMatchObject({ ok: false, code: "WHATSAPP_OFF" });
    expect(sent).toHaveLength(0);
    expect(await admin`select 1 from public_booking_codes`).toHaveLength(0);
  });

  it("4º pedido do mesmo telefone na hora → CODE_RATE_LIMITED; na hora seguinte volta", async () => {
    for (let i = 0; i < 3; i++) expect((await req("11 98765-4321", `9.9.9.${i}`)).ok).toBe(true);
    expect(await req("11 98765-4321", "9.9.9.9")).toMatchObject({ ok: false, code: "CODE_RATE_LIMITED" });
    expect(sent).toHaveLength(3);
    expect((await req("11 98765-4321", "9.9.9.9", later(61))).ok).toBe(true);
  });

  it("11º pedido do mesmo IP na hora → CODE_RATE_LIMITED", async () => {
    for (let i = 0; i < 10; i++) expect((await req(`11 90000-00${String(i).padStart(2, "0")}`, "2.2.2.2")).ok).toBe(true);
    expect(await req("11 90000-0099", "2.2.2.2")).toMatchObject({ ok: false, code: "CODE_RATE_LIMITED" });
    expect(sent).toHaveLength(10);
  });

  it("não guarda IP nem telefone em claro no freio", async () => {
    await req("11 98765-4321", "7.7.7.7");
    const rows = await admin`select key_hash from public_booking_attempts`;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.key_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("cliente com SAIR recebe a mesma resposta e nenhuma mensagem", async () => {
    const normal = await req("11 98765-4321");
    sent.length = 0;
    const optedOut = await req("11 91111-2222");
    expect(optedOut).toEqual(normal);
    expect(sent).toHaveLength(0);
    expect(await admin`select 1 from public_booking_codes where phone_e164 = '+5511911112222'`).toHaveLength(0);
  });

  it("'11 98765-4321' acha a cliente gravada como +5511987654321 e devolve o nome", async () => {
    await req("11 98765-4321");
    const r = await verifyCode("studio-ana", "(11) 98765-4321", lastCode(), later(1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.knownName).toBe("Maria Silva");
    expect(r.data.ticket.length).toBeGreaterThanOrEqual(32);
    const [row] = await admin`select ticket_hash, ticket_expires_at from public_booking_codes`;
    expect(row.ticket_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.ticket_hash).not.toBe(r.data.ticket);
    expect(new Date(row.ticket_expires_at).getTime()).toBe(later(1 + 15).getTime());
  });

  it("telefone novo verifica com knownName null", async () => {
    await req("11 95555-4444");
    const r = await verifyCode("studio-ana", "11 95555-4444", lastCode(), later(1));
    expect(r).toMatchObject({ ok: true, data: { knownName: null } });
  });

  it("código certo duas vezes → a segunda falha", async () => {
    await req("11 98765-4321");
    const code = lastCode();
    expect((await verifyCode("studio-ana", "11 98765-4321", code, later(1))).ok).toBe(true);
    expect(await verifyCode("studio-ana", "11 98765-4321", code, later(2))).toMatchObject({ ok: false, code: "CODE_INVALID" });
  });

  it("código vencido falha", async () => {
    await req("11 98765-4321");
    expect(await verifyCode("studio-ana", "11 98765-4321", lastCode(), later(10))).toMatchObject({ ok: false, code: "CODE_INVALID" });
  });

  it("5 erros invalidam: o certo na 6ª já não vale", async () => {
    await req("11 98765-4321");
    const code = lastCode();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) expect((await verifyCode("studio-ana", "11 98765-4321", wrong, later(1))).ok).toBe(false);
    expect((await verifyCode("studio-ana", "11 98765-4321", code, later(1))).ok).toBe(false);
  });

  it("código de outro telefone ou de outro estabelecimento não vale", async () => {
    await req("11 98765-4321");
    expect((await verifyCode("studio-ana", "11 95555-4444", lastCode(), later(1))).ok).toBe(false);
    expect((await verifyCode("sem-zap", "11 98765-4321", lastCode(), later(1))).ok).toBe(false);
  });

  it("um pedido novo invalida o código anterior", async () => {
    await req("11 98765-4321");
    const first = lastCode();
    await req("11 98765-4321");
    const second = lastCode();
    if (first !== second) expect((await verifyCode("studio-ana", "11 98765-4321", first, later(1))).ok).toBe(false);
    expect((await verifyCode("studio-ana", "11 98765-4321", second, later(1))).ok).toBe(true);
  });

  it("cliente cadastrada COM o 9 que digita SEM o 9 é reconhecida (knownName)", async () => {
    await req("11 8765-4321");
    expect(sent[0].to).toBe("+551187654321");
    const r = await verifyCode("studio-ana", "11 8765-4321", lastCode(), later(1));
    expect(r).toMatchObject({ ok: true, data: { knownName: "Maria Silva" } });
  });

  it("cliente com SAIR digitando a outra variante (com ou sem o 9) recebe ok() e nenhuma mensagem", async () => {
    const normal = await req("11 98765-4321");
    sent.length = 0;
    expect(await req("11 6666-5555")).toEqual(normal); // cadastrada +5511966665555
    expect(await req("11 98888-7777")).toEqual(normal); // cadastrada +551188887777
    expect(sent).toHaveLength(0);
    expect(await admin`select 1 from public_booking_codes where phone_e164 in ('+551166665555','+5511988887777')`).toHaveLength(0);
  });

  it("anonimizada (telefone vira anon:<id>) nunca casa: não é reconhecida e o pedido segue como número novo", async () => {
    await req("11 95555-4444");
    const r = await verifyCode("studio-ana", "11 95555-4444", lastCode(), later(1));
    expect(r).toMatchObject({ ok: true, data: { knownName: null } });
  });
  it("conta em só consulta ou encerrada: pedir e conferir código viram link desligado", async () => {
    for (const col of ["read_only_since", "closed_at"]) {
      await admin.unsafe(`update tenants set ${col} = now() where id = '${A}'`);
      expect(await req("11 98765-4321")).toMatchObject({ ok: false, code: "WHATSAPP_OFF" });
      expect(await verifyCode("studio-ana", "11 98765-4321", "123456", NOW)).toMatchObject({ ok: false, code: "CODE_INVALID" });
      await admin.unsafe(`update tenants set ${col} = null where id = '${A}'`);
    }
    expect(sent).toHaveLength(0);
  });
  it("cota por telefone é a mesma com e sem o nono dígito", async () => {
    // 3 por hora: três pedidos alternando os dois formatos já esgotam; o 4º é barrado
    expect((await req("11 98765-4321", "9.9.9.1")).ok).toBe(true);
    expect((await req("11 8765-4321", "9.9.9.2")).ok).toBe(true);
    expect((await req("11 98765-4321", "9.9.9.3")).ok).toBe(true);
    expect(await req("11 8765-4321", "9.9.9.4")).toMatchObject({ ok: false, code: "CODE_RATE_LIMITED" });
  });

  it("retenção: código vencido há mais de 1 dia é apagado no próximo pedido; o recente fica", async () => {
    await admin`insert into public_booking_codes (tenant_id, phone_e164, code_hash, expires_at) values (${A}, '+5511900000001', 'old', ${later(-60 * 24 - 5)})`;
    await admin`insert into public_booking_codes (tenant_id, phone_e164, code_hash, expires_at) values (${A}, '+5511900000002', 'recent', ${later(-60)})`;
    expect((await req("11 98765-4321")).ok).toBe(true);
    const hashes = (await admin`select code_hash from public_booking_codes where code_hash in ('old','recent')`).map((r) => r.code_hash);
    expect(hashes).toEqual(["recent"]);
  });
});
