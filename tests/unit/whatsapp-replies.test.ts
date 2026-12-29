import { describe, expect, it } from "vitest";
import { replyText } from "@/features/reminders/text";
import { legacyOptions, parseIntent, isCourtesy, parseOptOut, parseUpsert, phoneCandidates } from "@/features/messaging/replies";

describe("resposta ao lembrete", () => {
  it("entende as opções numeradas (desde 30/11: 1 Confirmado, 2 Reagendar, 3 Cancelar)", () => {
    expect(parseIntent("1")).toBe("confirm");
    expect(parseIntent(" 2 ")).toBe("reschedule");
    expect(parseIntent("Opção 3")).toBe("cancel");
  });
  it("aviso enviado antes da troca vale a ordem antiga (2 Cancelar, 3 Reagendar)", () => {
    const old = "Oi!\n\nResponda com o número:\n1 - Confirmo\n2 - Cancelar\n3 - Reagendar";
    expect(legacyOptions(old)).toBe(true);
    expect(legacyOptions("Responda com o número:\n1 - Confirmado\n2 - Reagendar\n3 - Cancelar")).toBe(false);
    expect(legacyOptions(null)).toBe(false);
    expect(parseIntent("2", true)).toBe("cancel");
    expect(parseIntent("três", true)).toBe("reschedule");
    expect(parseIntent("1", true)).toBe("confirm");
  });
  it("entende o jeito que a cliente fala", () => {
    for (const t of ["ok", "Sim!", "confirmo", "Confirmado 💜", "pode ser", "vou sim", "👍", "✅"])
      expect(parseIntent(t), t).toBe("confirm");
    for (const t of ["cancelar", "Cancela por favor", "não vou poder", "nao consigo ir", "desmarca"])
      expect(parseIntent(t), t).toBe("cancel");
    for (const t of ["3 remarcar", "quero remarcar", "Reagendar", "tem outro horário?", "sim, mas preciso remarcar"])
      expect(parseIntent(t), t).toBe("reschedule");
  });
  it("número no meio da frase é hora, não opção", () => {
    expect(parseIntent("posso chegar 2 minutos antes?")).not.toBe("cancel");
    expect(parseIntent("chego 10 min atrasada")).toBeNull();
  });
  it("dúvida, ressalva ou pergunta nunca confirma", () => {
    for (const t of [
      "não sei se vou",
      "ok, mas dá pra ser às 15h?",
      "vou atrasar uns 10 min",
      "ok mas...",
      "vou?",
      "ok?",
      "se der eu vou",
      "talvez",
      "acho que vou",
    ])
      expect(parseIntent(t), t).toBeNull();
  });
  it("confirmações claras seguem valendo", () => {
    for (const t of ["1", "sim", "ok", "pode confirmar", "confirmado", "👍", "✅", "estarei lá", "Estarei aí!"])
      expect(parseIntent(t), t).toBe("confirm");
  });
  it("negação nunca vira confirmação nem pedido", () => {
    for (const t of [
      "não confirmo",
      "não precisa confirmar",
      "não posso confirmar",
      "não esqueci",
      "vou ver e te falo",
      "ainda não sei",
      "te aviso depois",
      "sim, mas vou atrasar",
    ])
      expect(parseIntent(t), t).toBeNull();
    // Negou a ação de cancelar/remarcar: a dona lê, o sistema não mexe no horário
    for (const t of [
      "não cancele",
      "não quero cancelar",
      "não vou cancelar",
      "não quero remarcar",
      "não precisa cancelar, vou sim",
    ])
      expect(parseIntent(t), t).toBeNull();
  });
  it('"não vou faltar" é confirmação, não cancelamento', () => {
    for (const t of ["não vou faltar", "não vou deixar de ir", "nao vou esquecer"])
      expect(parseIntent(t), t).toBe("confirm");
  });
  it("pedido misto fica para a dona decidir", () => {
    for (const t of ["sim e cancela o outro", "cancela o de sexta, esse eu vou", "sim não vou cancelar"])
      expect(parseIntent(t), t).toBeNull();
    expect(parseIntent("vou ter que cancelar")).toBe("cancel");
  });
  it("entende variações comuns de sim, número por extenso e emoji com tom de pele", () => {
    for (const t of [
      "okk",
      "simm",
      "ta bom",
      "tá ótimo",
      "aham",
      "uhum",
      "show",
      "com certeza",
      "pode deixar",
      "yes",
      "um",
      "👍🏽",
      "💜",
      "1️⃣",
    ])
      expect(parseIntent(t), t).toBe("confirm");
    expect(parseIntent("dois")).toBe("reschedule");
    expect(parseIntent("três")).toBe("cancel");
  });
  it("perguntas e assuntos soltos não mexem no agendamento", () => {
    for (const t of ["quanto custa?", "onde fica?", "posso ir às 16h?", "tô doente", "bom dia", "obrigada", "kkk", "?"])
      expect(parseIntent(t), t).toBeNull();
  });
  it("mensagem solta com palavra de sim ou de não no meio não vira resposta ao lembrete", () => {
    // Antes: "vou" ou "isso" no meio confirmava; "não consigo"/"não dá" no meio cancelava
    for (const t of [
      "vou te mandar a foto da unha",
      "isso é muito caro",
      "claro que quero fazer a sobrancelha também",
      "certo, qual é o pix",
      "não consigo achar o endereço",
      "não dá pra mandar áudio agora",
      "não posso esquecer de levar a foto",
      "você cancelou meu outro horário?",
      "posso cancelar?",
    ])
      expect(parseIntent(t), t).toBeNull();
  });
  it("resposta curta com cumprimento ou agradecimento continua valendo", () => {
    for (const t of [
      "Ok, obrigada!",
      "sim, até amanhã",
      "Bom dia! Confirmo",
      "confirmado, obrigada 💜",
      "Oi, confirmo sim",
    ])
      expect(parseIntent(t), t).toBe("confirm");
    for (const t of ["infelizmente não vou poder", "não vou conseguir ir amanhã", "não vai dar"])
      expect(parseIntent(t), t).toBe("cancel");
  });
  it("conversa que não é resposta fica sem intenção", () => {
    expect(parseIntent("Oi! Você faz unha de fibra também?")).toBeNull();
    expect(
      parseIntent("Bom dia, tudo bem com você? Queria saber se amanhã tem estacionamento aí perto do salão"),
    ).toBeNull();
  });
});

describe("motivo que impede de ir", () => {
  it.each(["estou na faculdade", "Tô no trabalho hoje", "surgiu um imprevisto"])("%s vira pedido de remarcar", (t) =>
    expect(parseIntent(t)).toBe("reschedule"),
  );
  it.each(["estou na faculdade, chego mais tarde", "estou na faculdade?", "tô na rua, já chego"])(
    "%s fica para a dona",
    (t) => expect(parseIntent(t)).toBeNull(),
  );
});

describe("resposta automática ao lembrete", () => {
  const start = new Date("2026-11-11T17:00:00Z"); // 14:00 em São Paulo
  const eve = new Date("2026-11-10T15:00:00Z");
  it("confirmar agradece sem o nome da cliente e com o horário", () => {
    expect(replyText("confirm", { startsAt: start }, eve)).toBe(
      "Prontinho! Seu horário de amanhã às 14:00 está confirmado.",
    );
  });
  it("cancelar e remarcar dizem que recebeu o pedido, na 1ª pessoa, sem cancelar nada", () => {
    for (const intent of ["cancel", "reschedule"] as const) {
      const t = replyText(intent, { startsAt: start }, eve);
      expect(t).toContain("o horário de amanhã às 14:00");
      expect(t).not.toMatch(/profissional|cancelei|cancelado/i);
    }
    expect(replyText("cancel", { startsAt: start }, eve)).toContain("Já te chamo por aqui");
  });
  it("remarcar pergunta o dia ou horário de preferência, e o texto salvo da dona vence o padrão", () => {
    expect(replyText("reschedule", { startsAt: start }, eve)).toBe(
      "Recebi seu pedido para remarcar o horário de amanhã às 14:00. Tem algum dia ou horário de preferência? Me diga aqui que eu verifico.",
    );
    expect(replyText("reschedule", { startsAt: start }, eve, { replies: { reschedule: "Pode ser {dia}?" } })).toBe(
      "Pode ser amanhã?",
    );
  });
  it("usa o texto da dona para cada resposta, e o padrão quando em branco", () => {
    const replies = { confirm: "Oba, {nome}! Te vejo {dia} às {hora}", cancel: "  " };
    expect(replyText("confirm", { startsAt: start, client: "Bia Souza" }, eve, { replies })).toBe(
      "Oba, Bia! Te vejo amanhã às 14:00",
    );
    expect(replyText("cancel", { startsAt: start }, eve, { replies })).toContain("Recebi seu pedido para cancelar");
  });
});

describe("telefone do WhatsApp", () => {
  it("acha a cliente com ou sem o nono dígito", () => {
    expect(phoneCandidates("551187654321")).toEqual(["+551187654321", "+5511987654321"]);
    expect(phoneCandidates("5511987654321")).toEqual(["+5511987654321", "+551187654321"]);
    // Fixo (começa com 2 a 5) não ganha nono dígito
    expect(phoneCandidates("551134567890")).toEqual(["+551134567890"]);
  });
});

describe("webhook da Evolution", () => {
  const body = (key: object, message: object = { conversation: "1" }) => ({
    event: "messages.upsert",
    instance: "studio-x",
    data: { key, message },
  });
  it("tira id, número e texto", () => {
    expect(parseUpsert(body({ remoteJid: "5511987654321@s.whatsapp.net", fromMe: false, id: "ABC" }), "t-1")).toEqual({
      tenantId: "t-1",
      externalId: "ABC",
      fromMe: false,
      phoneDigits: "5511987654321",
      text: "1",
    });
  });
  it("usa o número alternativo quando o contato vem por LID", () => {
    expect(
      parseUpsert(body({ remoteJid: "123456@lid", remoteJidAlt: "5511987654321@s.whatsapp.net", id: "A" }), "t-1")
        ?.phoneDigits,
    ).toBe("5511987654321");
  });
  it("ignora grupo e outros eventos", () => {
    expect(parseUpsert(body({ remoteJid: "1203630@g.us", id: "A" }), "t-1")).toBeNull();
    expect(parseUpsert({ event: "connection.update", instance: "x" }, "t-1")).toBeNull();
  });
  it("áudio, foto e figurinha sem legenda chegam marcados como mídia; os da própria dona são ignorados", () => {
    const jid = { remoteJid: "5511987654321@s.whatsapp.net", id: "A" };
    expect(parseUpsert(body(jid, { imageMessage: {} }), "t-1")).toMatchObject({ media: true, text: "[foto]" });
    expect(parseUpsert(body(jid, { audioMessage: {} }), "t-1")).toMatchObject({ media: true, text: "[áudio]" });
    expect(parseUpsert(body({ ...jid, fromMe: true }, { audioMessage: {} }), "t-1")).toBeNull();
  });
  it("mídia da própria instância só volta com ownMedia (número de suporte)", () => {
    const jid = { remoteJid: "5511987654321@s.whatsapp.net", id: "A", fromMe: true };
    expect(parseUpsert(body(jid, { audioMessage: {} }), "t-1")).toBeNull();
    expect(parseUpsert(body(jid, { audioMessage: {} }), "t-1", { ownMedia: true })).toMatchObject({
      fromMe: true,
      media: true,
      text: "[áudio]",
    });
  });
  it("aceita texto estendido (resposta citando o lembrete)", () => {
    expect(
      parseUpsert(
        body({ remoteJid: "5511987654321@s.whatsapp.net", id: "A" }, { extendedTextMessage: { text: "Confirmo" } }), "t-1",
      )?.text,
    ).toBe("Confirmo");
  });
});

describe("SAIR e VOLTAR", () => {
  it("só a mensagem inteira vale como pedido", () => {
    for (const t of ["SAIR", "sair.", "Parar", "pare", "stop", "não quero mais receber", "cancelar lembretes"])
      expect(parseOptOut(t), t).toBe("stop");
    for (const t of ["VOLTAR", "quero voltar a receber"]) expect(parseOptOut(t), t).toBe("resume");
    for (const t of ["vou sair do trabalho às 5", "1", "ok", "não quero cancelar"])
      expect(parseOptOut(t), t).toBeNull();
  });
});

describe("'não dá' solto fala de outra coisa (caso real: 'Esse link nao da')", () => {
  it("só cancela quando a mensagem é só a recusa, com cortesia ou desculpa", () => {
    for (const t of [
      "Esse link nao da",
      "o link não abre",
      "esse pix não dá",
      "o endereço eu não consigo",
      "a foto não vai dar",
    ])
      expect(parseIntent(t), t).toBeNull();
    for (const t of [
      "não dá",
      "Infelizmente não vai dar",
      "desculpa, não posso",
      "poxa, não consigo mais",
      "não vou poder ir",
    ])
      expect(parseIntent(t), t).toBe("cancel");
  });
  it("número sozinho é opção; texto não", async () => {
    const { isOptionReply } = await import("@/features/messaging/replies");
    expect(isOptionReply(" 2 ")).toBe(true);
    expect(isOptionReply("opção 3")).toBe(true);
    expect(isOptionReply("cancela")).toBe(false);
  });
});

describe("resposta com citação (webhook)", () => {
  const key = { remoteJid: "5511987654321@s.whatsapp.net", fromMe: false, id: "IN1" };
  it("lê o id citado no contextInfo do dado ou da mensagem", () => {
    expect(
      parseUpsert({
        event: "messages.upsert",
        instance: "s",
        data: {
          key,
          contextInfo: { stanzaId: "OUT9" },
          message: { extendedTextMessage: { text: "Esse link nao da" } },
        },
      }, "t-1"),
    ).toMatchObject({ text: "Esse link nao da", quotedId: "OUT9" });
    expect(
      parseUpsert({
        event: "messages.upsert",
        instance: "s",
        data: { key, message: { extendedTextMessage: { text: "1", contextInfo: { stanzaId: "OUT7" } } } },
      }, "t-1"),
    ).toMatchObject({ quotedId: "OUT7" });
  });
  it("sem citação não inventa id", () => {
    const r = parseUpsert({ event: "messages.upsert", instance: "s", data: { key, message: { conversation: "1" } } }, "t-1");
    expect(r).not.toHaveProperty("quotedId");
  });
});

describe("pedido solto, sem lembrete em aberto", () => {
  it.each(["ñ vou consegui ir", "n vou conseguir ir"])("%s cancela", (t) => expect(parseIntent(t)).toBe("cancel"));
  it.each(["queria trocar de horário", "queria trocar pra sexta de tarde", "dá pra mudar pra sexta?", "consegue passar pra amanhã?"])(
    "%s pede para remarcar",
    (t) => expect(parseIntent(t)).toBe("reschedule"),
  );
  it.each(["vou trocar de celular", "vou mudar a cor pra vermelho", "n sei", "não quero mudar de horário"])("%s não é pedido", (t) =>
    expect(parseIntent(t)).toBeNull(),
  );
  it("cortesia não é assunto novo", () => {
    for (const t of ["obrigada!", "❤", "ok, até amanhã"]) expect(isCourtesy(t)).toBe(true);
    for (const t of ["queria trocar", "que horas mesmo?"]) expect(isCourtesy(t)).toBe(false);
  });
});
