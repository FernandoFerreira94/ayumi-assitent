import { describe, expect, it } from "vitest";
import {
  decideProof,
  differenceText,
  parseCents,
  parseLocalDateTime,
  PROOF_RECEIVED_TEXT,
  PROOF_UNREADABLE_TEXT,
  payeeMatches,
  settlePayeeByName,
  proofAckText,
  type ProofReading,
} from "@/features/deposit-proofs/rules";
import { parseReading } from "@/features/deposit-proofs/read";
import { parseUpsert } from "@/features/messaging/replies";
import { formatBRL } from "@/lib/dates";

const now = new Date("2026-12-03T14:00:00Z");
const earliest = new Date("2026-12-03T12:00:00Z");
const ok: ProofReading = {
  isReceipt: true,
  amountCents: 3000,
  paidAt: new Date("2026-12-03T13:04:00Z"),
  txnId: "E1234567890",
  payee: "yes",
  confidence: 0.95,
};
const ctx = { leftCents: 3000, earliest, now, txnUsed: false };

describe("comprovante do sinal: decisão", () => {
  it("tudo bate: confirma sozinho (valor maior também)", () => {
    expect(decideProof(ok, ctx)).toEqual({ kind: "confirm", amountCents: 3000 });
    expect(decideProof({ ...ok, amountCents: 5000 }, ctx)).toEqual({ kind: "confirm", amountCents: 5000 });
  });
  it("pago a menos: a profissional decide", () => {
    expect(decideProof({ ...ok, amountCents: 1500 }, ctx)).toEqual({ kind: "short", amountCents: 1500 });
    expect(decideProof({ ...ok, amountCents: 1500, confidence: 0.85 }, ctx)).toEqual({
      kind: "short",
      amountCents: 1500,
    });
  });
  it("qualquer dúvida não confirma", () => {
    const r = (over: Partial<ProofReading>, c = ctx) => decideProof({ ...ok, ...over }, c);
    expect(decideProof(null, ctx)).toEqual({ kind: "unreadable", reason: "ai_failed" });
    expect(decideProof(null, { ...ctx, failure: "ai_off" })).toEqual({ kind: "unreadable", reason: "ai_off" });
    expect(r({ isReceipt: false })).toEqual({ kind: "unreadable", reason: "not_receipt" });
    expect(r({ confidence: 0.5 })).toEqual({ kind: "unreadable", reason: "low_confidence" });
    expect(r({ confidence: 0.85 })).toEqual({ kind: "unreadable", reason: "low_confidence" });
    expect(r({ amountCents: null })).toEqual({ kind: "unreadable", reason: "amount_unknown" });
    expect(r({}, { ...ctx, txnUsed: true })).toEqual({ kind: "unreadable", reason: "repeated" });
    expect(r({ payee: "unsure" })).toEqual({ kind: "unreadable", reason: "payee" });
    expect(r({ payee: "no" })).toEqual({ kind: "unreadable", reason: "payee" });
    expect(r({ paidAt: null })).toEqual({ kind: "unreadable", reason: "date" });
    expect(r({ paidAt: new Date("2026-12-01T10:00:00Z") })).toEqual({ kind: "unreadable", reason: "date" });
    expect(r({ paidAt: new Date("2026-12-04T10:00:00Z") })).toEqual({ kind: "unreadable", reason: "date" });
  });
  it("texto à cliente: só 'recebi' no pago a menos e com a IA desligada; desculpas no resto", () => {
    expect(proofAckText({ kind: "short", amountCents: 1 })).toBe(PROOF_RECEIVED_TEXT);
    expect(proofAckText({ kind: "unreadable", reason: "ai_off" })).toBe(PROOF_RECEIVED_TEXT);
    expect(proofAckText({ kind: "unreadable", reason: "not_receipt" })).toBe(PROOF_UNREADABLE_TEXT);
    expect(PROOF_UNREADABLE_TEXT).toContain("não consegui fazer a leitura do comprovante");
  });
  it("pedir a diferença", () => {
    const brl = formatBRL(1500);
    expect(differenceText(1500, 1500, "pix@d.com", true)).toBe(
      `Recebi ${brl} do seu sinal 💜\nPara confirmar, falta ${brl}.\nPix: pix@d.com\nO Pix copia e cola vai na próxima mensagem.\nPode me mandar o comprovante por aqui 😊`,
    );
    expect(differenceText(1500, 500, null)).not.toContain("Já te passo");
  });
});

describe("comprovante do sinal: leitura", () => {
  it("valores e datas", () => {
    expect(parseCents("30,00")).toBe(3000);
    expect(parseCents("R$ 1.234,56")).toBe(123456);
    expect(parseCents("30")).toBe(3000);
    expect(parseCents(30.5)).toBe(3050);
    expect(parseCents(null)).toBeNull();
    expect(parseCents("abc")).toBeNull();
    expect(parseLocalDateTime("2026-12-03T10:04")?.toISOString()).toBe("2026-12-03T13:04:00.000Z");
    expect(parseLocalDateTime("ontem")).toBeNull();
  });
  it("JSON do modelo", () => {
    expect(
      parseReading(
        'ok {"comprovante":true,"valor":"30,00","data":"2026-12-03T10:04","id":"E 123 456 789","destinatario":"sim","confianca":0.95}',
      ),
    ).toEqual({
      isReceipt: true,
      amountCents: 3000,
      paidAt: new Date("2026-12-03T13:04:00Z"),
      txnId: "E123456789",
      payee: "yes",
      payeeName: null,
      confidence: 0.95,
    });
    expect(
      parseReading('{"comprovante":false,"valor":null,"data":null,"id":null,"destinatario":"incerto","confianca":0.9}'),
    ).toMatchObject({ isReceipt: false, amountCents: null, txnId: null, payee: "unsure" });
    expect(parseReading('{"comprovante":true,"confianca":2}')).toBeNull();
    expect(parseReading("não sei")).toBeNull();
    expect(
      parseReading('{"comprovante":true,"destinatario":"nao","nome_destinatario":"WEB CODE","confianca":0.95}'),
    ).toMatchObject({ payee: "no", payeeName: "WEB CODE" });
  });
  // Produção 04/12: comprovante para "WEB CODE" num estúdio chamado "WebCode Software"
  it("destinatário confere sem ligar para caixa, espaços, acentos ou LTDA", () => {
    expect(payeeMatches("WEB CODE", ["WebCode Software", null])).toBe(true);
    expect(payeeMatches("Estúdio Bela LTDA", ["ESTUDIO BELA"])).toBe(true);
    expect(payeeMatches("ana paula silva", [null, "Ana Paula Silva"])).toBe(true);
    expect(payeeMatches("WEB DESIGN", ["WebCode Software"])).toBe(false);
    // Nome curto demais é ambíguo: "MARIA" não vale por "Maria Studio"
    expect(payeeMatches("MARIA", ["Maria Studio"])).toBe(false);
    expect(payeeMatches(null, ["WebCode Software"])).toBe(false);
    expect(payeeMatches("LTDA", ["LTDA"])).toBe(false);
  });
  it("começo de nome só em palavras inteiras e com 2 palavras ou 10 letras", () => {
    // Primeiro nome sozinho não vale pela profissional inteira (outra Fernanda)
    expect(payeeMatches("FERNANDA SOUZA", [null, "Fernanda"])).toBe(false);
    // Nome mascarado ("FERNAN***") é curto demais
    expect(payeeMatches("FERNAN***", [null, "Fernanda Lima"])).toBe(false);
    // Não corta palavra no meio
    expect(payeeMatches("ANAPAU", [null, "Ana Paula"])).toBe(false);
    expect(payeeMatches("ANA PAU", [null, "Ana Paula Silva"])).toBe(false);
    expect(payeeMatches("WEBCODE SOFTWARE", ["Web Code"])).toBe(true);
    expect(payeeMatches("ANA PAULA", [null, "Ana Paula Silva"])).toBe(true);
  });
  it("nome só desempata o 'incerto': o 'não' da IA continua não", () => {
    const named = { ...ok, payeeName: "WEB CODE" };
    expect(settlePayeeByName({ ...named, payee: "unsure" }, ["WebCode Software"]).payee).toBe("yes");
    expect(settlePayeeByName({ ...named, payee: "no" }, ["WebCode Software"]).payee).toBe("no");
    expect(settlePayeeByName({ ...ok, payee: "unsure", payeeName: "OUTRA PESSOA" }, ["WebCode Software"]).payee).toBe(
      "unsure",
    );
  });
});

describe("webhook: foto e PDF", () => {
  const up = (message: object) =>
    parseUpsert({
      event: "messages.upsert",
      instance: "s1",
      data: { key: { id: "m1", remoteJid: "5511987655555@s.whatsapp.net", fromMe: false }, message },
    }, "t-1");
  it("foto sem legenda vira mídia com anexo; com legenda mantém o texto e o anexo", () => {
    expect(up({ imageMessage: { mimetype: "image/png" } })).toMatchObject({
      text: "[foto]",
      media: true,
      attachment: { kind: "image", mime: "image/png" },
    });
    expect(up({ imageMessage: { caption: "segue o pix" } })).toMatchObject({
      text: "segue o pix",
      attachment: { kind: "image", mime: "image/jpeg" },
    });
  });
  it("PDF vira anexo; outro arquivo continua ignorado", () => {
    expect(up({ documentMessage: { mimetype: "application/pdf", fileName: "comprovante.pdf" } })).toMatchObject({
      text: "[documento]",
      attachment: { kind: "pdf" },
    });
    expect(up({ documentMessage: { mimetype: "application/zip" } })).toBeNull();
  });
  // Produção 04/12: comprovante enviado "como arquivo" no WhatsApp chega como documentMessage JPG e era descartado
  it("foto enviada como arquivo (documento com mimetype de imagem) vira anexo de imagem", () => {
    expect(up({ documentMessage: { mimetype: "image/jpeg", fileName: "IMG-20261204-WA0044.jpg" } })).toMatchObject({
      text: "[foto]",
      media: true,
      attachment: { kind: "image", mime: "image/jpeg" },
    });
    expect(
      up({
        documentWithCaptionMessage: {
          message: { documentMessage: { mimetype: "image/png", caption: "segue o comprovante" } },
        },
      }),
    ).toMatchObject({ text: "segue o comprovante", attachment: { kind: "image", mime: "image/png" } });
  });
  it("foto mandada pela dona não é anexo da cliente", () => {
    const r = parseUpsert({
      event: "messages.upsert",
      instance: "s1",
      data: {
        key: { id: "m2", remoteJid: "5511987655555@s.whatsapp.net", fromMe: true },
        message: { imageMessage: { caption: "olha" } },
      },
    }, "t-1");
    expect(r?.attachment).toBeUndefined();
  });
});
