import { describe, expect, it } from "vitest";
import { bookingText } from "@/features/messaging/booking";

const a = { client: "Maria Silva", service: "Gel", startsAt: new Date("2026-11-11T17:30:00Z"), priceCents: 12050 }; // 14:30 BRT, quarta
const eve = new Date("2026-11-10T15:00:00Z");

describe("mensagem ao agendar", () => {
  it("diz agendado (não confirmado: quem confirma é a cliente), o dia e o horário, sem valor", () => {
    expect(bookingText(a, eve)).toBe("Oi! Seu horário de Gel está agendado ✅\n📅 amanhã, dia 11/11\n🕒 14:30");
    expect(bookingText(a, eve)).not.toMatch(/R\$/);
  });
  it("o valor entra só quando a dona põe {valor} no texto", () => {
    const t = bookingText(a, eve, { template: "Oi, {nome}! {servico} {dia} às {hora}\n💰 {valor}" });
    expect(t).toMatch(/^Oi, Maria! Gel amanhã, dia 11\/11 às 14:30\n💰 R\$\s120,50$/);
  });
  it("{estabelecimento} traz o nome do estabelecimento; {salao} (textos antigos) continua funcionando", () => {
    expect(bookingText(a, eve, { name: "Studio Yumi", template: "Te espero no {estabelecimento}!" })).toBe(
      "Te espero no Studio Yumi!",
    );
    expect(bookingText(a, eve, { name: "Studio Yumi", template: "Até já, {salao}" })).toBe("Até já, Studio Yumi");
  });
  it("usa o dia da semana quando é mais longe", () => {
    expect(bookingText(a, new Date("2026-11-05T15:00:00Z"))).toContain("quarta-feira, dia 11/11");
  });
  it("texto padrão sem o nome; com {nome} chama pelo nome do contato quando a dona escolhe", () => {
    expect(bookingText(a, eve)).not.toContain("Maria");
    expect(
      bookingText({ ...a, client: "Maria  Zona Norte" }, eve, { fullName: true, template: "Oi, {nome}!" }),
    ).toMatch(/^Oi, Maria Zona Norte!/);
  });
  it("{endereco} e {mapa} trazem o endereço do estúdio e o link do mapa", () => {
    const address = "Rua A, 430 - Centro, São José dos Campos - SP, 12245-000";
    const t = bookingText(a, eve, { address, template: "Te espero!\n📍 {endereco}\n🗺️ {mapa}" });
    expect(t).toContain(`📍 ${address}`);
    expect(t).toContain("🗺️ https://www.google.com/maps/search/?api=1&query=Rua%20A%2C%20430");
  });
  it("texto padrão traz só o mapa (sem a linha do endereço) quando o estúdio tem endereço", () => {
    const address = "Rua A, 430 - Centro, São José dos Campos - SP, 12245-000";
    expect(bookingText(a, eve, { address })).toBe(
      `Oi! Seu horário de Gel está agendado ✅\n📅 amanhã, dia 11/11\n🕒 14:30\n🗺️ https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`,
    );
  });
  it("sem endereço cadastrado, a linha do {endereco}/{mapa} some inteira", () => {
    const t = bookingText(a, eve, { template: "Te espero!\n📍 {endereco}\n🗺️ {mapa}\nBeijos" });
    expect(t).toBe("Te espero!\nBeijos");
    expect(bookingText(a, eve, { template: "Fica em {endereco}, perto do mercado" })).toBe(
      "Fica em , perto do mercado",
    );
  });
  it("sinal pedido vai com valor e Pix no fim, mesmo com texto editado", () => {
    const t = bookingText({ ...a, deposit: { cents: 3000, pixKey: "salao@pix.com" } }, eve, {
      template: "Oi, {nome}!",
    });
    expect(t).toMatch(/^Oi, Maria!\n\nPara confirmar, falta só o sinal de R\$\s30,00\.\nPix: salao@pix\.com\n/);
    expect(t).toMatch(/comprovante por aqui 😊$/);
  });
  it("sinal pelo Mercado Pago: link da página no lugar da chave, sem pedir comprovante", () => {
    const t = bookingText(
      { ...a, deposit: { cents: 3000, pixKey: "salao@pix.com", payUrl: "https://app.bubbly.app.br/p/abc" } },
      eve,
      { template: "Oi, {nome}!" },
    );
    expect(t).toBe(
      "Oi, Maria!\n\nPara confirmar, falta só o sinal de R$\u00a030,00.\nPague por Pix ou cartão: https://app.bubbly.app.br/p/abc\nO horário confirma sozinho quando o pagamento cair 😊",
    );
    expect(t).not.toContain("comprovante");
  });
  it("sem chave Pix, pede o sinal sem a linha do Pix", () => {
    const t = bookingText({ ...a, deposit: { cents: 3000, pixKey: null } }, eve);
    expect(t).toContain("falta só o sinal de");
    expect(t).not.toContain("Pix:");
    expect(t).not.toContain("comprovante");
    expect(t).not.toContain("Já te passo");
    expect(t).toMatch(/falta só o sinal de R\$\s[\d,]+\.$/);
  });
  it("com sinal pendente, o texto padrão diz Reservei e não diz agendado nem confirmado", () => {
    const t = bookingText({ ...a, deposit: { cents: 3000, pixKey: "x" } }, eve);
    expect(t.startsWith("Oi! Reservei seu horário de Gel ✅")).toBe(true);
    expect(t).not.toMatch(/agendado|confirmado|Te espero/);
    expect(t).toMatch(/Pode me mandar o comprovante por aqui/);
  });
  it("pedido que cobre o total diz pagamento (com Pix e com link), não sinal", () => {
    const pix = bookingText({ ...a, deposit: { cents: 12000, pixKey: "chave", full: true } }, eve);
    expect(pix).toContain("Para confirmar, falta só o pagamento de R$ 120,00.");
    expect(pix).not.toMatch(/sinal/i);
    const link = bookingText({ ...a, deposit: { cents: 12000, payUrl: "https://app.teste/p/abc", full: true } }, eve);
    expect(link).toContain("Para confirmar, falta só o pagamento de R$ 120,00.");
    expect(link).toContain("https://app.teste/p/abc");
  });
  it("depositLines com full começa com o pagamento; sem full continua sinal", async () => {
    const { depositLines } = await import("@/features/reminders/text");
    expect(depositLines(12000, "chave", false, null, true).startsWith("Para confirmar, falta só o pagamento de R$ 120,00.")).toBe(true);
    expect(depositLines(12000, null, false, "https://app.teste/p/abc", true).startsWith("Para confirmar, falta só o pagamento de R$ 120,00.")).toBe(true);
    expect(depositLines(3000, "chave")).toContain("falta só o sinal de");
  });
  it("pago ao agendar ganha a linha do recibo; sem sinal pendente", () => {
    expect(bookingText({ ...a, paid: { cents: 3000, full: false } }, eve)).toMatch(
      /✅ Sinal de R\$\s30,00 recebido\.$/,
    );
    expect(bookingText({ ...a, paid: { cents: 12050, full: true } }, eve)).toMatch(/✅ Pagamento recebido\.$/);
  });
});

describe("sinal nos avisos e sinal recebido", () => {
  it("Sinal pendente de pedido total fala em pagamento; texto da dona é respeitado", async () => {
    const { depositDueText } = await import("@/features/reminders/text");
    const t = depositDueText({ ...a, deposit: { cents: 12000, payUrl: "L", full: true } }, eve);
    expect(t).toContain("falta o pagamento de R$ 120,00");
    expect(t).not.toMatch(/sinal/i);
    const own = depositDueText({ ...a, deposit: { cents: 12000, payUrl: "L", full: true } }, eve, { template: "Falta o sinal de {sinal}" });
    expect(own).toMatch(/^Falta o sinal de R\$\s120,00/);
  });
  it("pagamento total recebido diz pagamento", async () => {
    const { depositReceivedText } = await import("@/features/reminders/text");
    expect(depositReceivedText({ ...a, startsAt: start, receivedCents: 12000, full: true }, eve)).toMatch(
      /^Recebi seu pagamento de R\$\s120,00 ✅\nSeu horário de Gel amanhã às 14:30 está confirmado\.$/,
    );
  });
  const start = a.startsAt;
  it("1º e 2º aviso com sinal pendente só lembram o horário: sem cobrar o sinal e sem pedir confirmação", async () => {
    const { reminderText, secondReminderText } = await import("@/features/reminders/text");
    const dep = { ...a, deposit: { cents: 3000, pixKey: "salao@pix.com" } };
    for (const t of [reminderText(dep, eve), secondReminderText(dep, eve)]) {
      expect(t).not.toMatch(/sinal|Pix/i);
      expect(t).not.toContain("Se precisar remarcar ou cancelar");
      expect(t).not.toContain("Pode me confirmar");
    }
  });
  it("sinal recebido confirma com o valor e o horário", async () => {
    const { depositReceivedText } = await import("@/features/reminders/text");
    expect(depositReceivedText({ ...a, startsAt: start, receivedCents: 3000 }, eve)).toMatch(
      /^Recebi seu sinal de R\$\s30,00 ✅\nSeu horário de Gel amanhã às 14:30 está confirmado\.$/,
    );
  });
});

describe("link do pagamento agendado", () => {
  const link = new Date("2026-12-09T12:00:00Z"); // 09:00 BRT, quarta
  it("diz quando o link chega e que o horário confirma com o pagamento", async () => {
    const { depositLaterLines } = await import("@/features/reminders/text");
    expect(depositLaterLines(3000, link, eve, false)).toMatch(
      /^O link para o sinal de R\$\s30,00 chega na qua, 9\/12\.\nCom ele pago, seu horário fica confirmado\.$/,
    );
    expect(depositLaterLines(12000, link, eve, true)).toMatch(
      /^O link para o pagamento de R\$\s120,00 chega na qua, 9\/12\./,
    );
  });
  it("mensagem de agendamento com link agendado não leva Pix nem link, só o aviso do dia", () => {
    const t = bookingText({ ...a, deposit: { cents: 3000, pixKey: "chave", payUrl: "https://x/p/abc", laterAt: link } }, eve);
    expect(t).toContain("chega na qua, 9/12.");
    expect(t).not.toMatch(/Pix:|\/p\/|comprovante/);
    expect(t.startsWith("Oi! Reservei seu horário de Gel ✅")).toBe(true);
  });
});
