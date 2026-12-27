import { describe, expect, it } from "vitest";
import {
  askedTicket,
  autoClosedText,
  checkedTicket,
  customerUpdateText,
  alreadyOpenText,
  joinedText,
  noticeText,
  onlyInSystemText,
  openedText,
  ownerTicketAlert,
  receivedBody,
  receivedText,
  teamText,
  ticketPush,
} from "@/features/chamados/texts";

const title = "lembrete não está saindo";

describe("chamados: textos do WhatsApp", () => {
  it("abriu, recebeu, juntou e encerrou", () => {
    expect(openedText(1042, title, false)).toBe(
      "Abri o chamado #1042: lembrete não está saindo. Te aviso por aqui quando tiver novidade 🫧",
    );
    expect(joinedText(1042)).toBe("Juntei isso ao seu chamado #1042. Te aviso por aqui quando tiver novidade 🫧");
    expect(autoClosedText(1042)).toBe(
      "Encerrei o chamado #1042 porque ficou sem resposta. Se ainda precisar, é só me escrever 🫧",
    );
  });

  it("mensagem da equipe", () => {
    expect(teamText("reply", 1042, "Já vi.")).toBe("Sobre o chamado #1042:\nJá vi.");
    expect(teamText("ask", 1042, "Qual tela?")).toBe(
      "Sobre o chamado #1042:\nQual tela?\n\nMe responde por aqui que eu encaminho.",
    );
    expect(teamText("resolve", 1042, "Corrigido.")).toBe(
      "Chamado #1042 resolvido ✅\nCorrigido.\n\nDeu certo por aí?",
    );
  });

  it("resposta que pergunta se deu certo é reconhecida como pergunta", () => {
    const check = teamText("check", 1042, "Reconecte.");
    expect(check).toBe("Sobre o chamado #1042:\nReconecte.\n\nDeu certo por aí?");
    expect(askedTicket(check)).toBe(1042);
    expect(checkedTicket(check)).toBe(1042);
    expect(checkedTicket(teamText("ask", 1042, "Qual tela?"))).toBeNull();
    expect(askedTicket(teamText("reply", 1042, "Já vi."))).toBeNull();
    expect(checkedTicket(teamText("resolve", 1042, "Corrigido."))).toBeNull();
  });

  it("confirmação ao cliente", () => {
    expect(customerUpdateText(1042, "respondeu")).toBe("Anotei no chamado #1042 e já avisei a equipe 💜");
    expect(customerUpdateText(1042, "reabriu")).toBe("Reabri o chamado #1042 e já avisei a equipe 💜");
    expect(customerUpdateText(1042, "confirmou")).toBe("Que bom que deu certo! 💜");
  });
});

describe("chamados: quem responde no sistema", () => {
  const link = "https://app.bubbly.app.br/ajustes/suporte?chamado=1042";

  it("abertura e recebimento mandam o link", () => {
    expect(openedText(1042, title, true)).toBe(
      `Abri o chamado #1042: ${title}.\nA resposta vai chegar dentro do sistema, e eu te aviso aqui quando chegar 🫧\n${link}`,
    );
    expect(receivedBody(1042)).toBe(
      "Recebemos o chamado #1042. A resposta vai chegar dentro do sistema, e eu te aviso quando chegar 🫧",
    );
    expect(receivedText(1042)).toBe(`${receivedBody(1042)}\n${link}`);
  });

  it("avisos sem o texto da equipe", () => {
    expect(noticeText("reply", 1042)).toBe(`A equipe respondeu o seu chamado #1042. Veja no sistema:\n${link}`);
    expect(noticeText("ask", 1042)).toBe(
      `A equipe precisa de uma resposta sua no chamado #1042. Abra o sistema para ver e responder:\n${link}`,
    );
    expect(noticeText("check", 1042)).toBe(
      `A equipe respondeu o chamado #1042 e quer saber se deu certo. Abra o sistema para ver e responder:\n${link}`,
    );
    expect(noticeText("nudge", 1042)).toBe(
      `A equipe ainda espera a sua resposta no chamado #1042. Abra o sistema para ver e responder:\n${link}`,
    );
    expect(noticeText("resolve", 1042)).toBe(`Seu chamado #1042 foi concluído ✅ Veja a nota no sistema:\n${link}`);
    expect(noticeText("auto_close", 1042)).toBe(
      `Encerrei o chamado #1042 porque ficou sem resposta. Se ainda precisar, responda no sistema em até 7 dias:\n${link}`,
    );
    expect(onlyInSystemText(1042)).toBe(`Por aqui é só consulta 💜 Para a equipe receber, responda no chamado:\n${link}`);
    expect(alreadyOpenText(1042)).toBe(`Você já tem o chamado #1042. Para a equipe receber, escreva nele:\n${link}`);
  });

  it("aviso que espera resposta é reconhecido; nenhum vale como 'deu certo' pelo WhatsApp", () => {
    for (const k of ["ask", "check", "nudge"] as const) expect(askedTicket(noticeText(k, 1042))).toBe(1042);
    for (const k of ["reply", "resolve", "auto_close"] as const) expect(askedTicket(noticeText(k, 1042))).toBeNull();
    expect(checkedTicket(noticeText("check", 1042))).toBeNull();
  });
});

describe("chamados: push", () => {
  it("diz quando a equipe espera resposta", () => {
    expect(ticketPush(1042, true).body).toBe("A equipe espera sua resposta no chamado #1042.");
    expect(ticketPush(1042, false).body).toBe("Novidade no chamado #1042.");
  });

  it("cliente vai para o chamado, só com o número", () => {
    expect(ticketPush(1042, false)).toEqual({
      title: "bubbly",
      body: "Novidade no chamado #1042.",
      url: "/ajustes/suporte?chamado=1042",
      tag: "chamado-1042",
    });
  });

  it("dono recebe número e motivo", () => {
    expect(ownerTicketAlert(1042, "novo", "bug")).toEqual({
      title: "Bubbly Admin",
      body: "Chamado #1042: erro no app.",
      url: "/admin/suporte?chamado=1042",
      tag: "chamado-1042",
    });
    expect(ownerTicketAlert(1042, "novo", null).body).toBe("Chamado #1042: aberto pelo app.");
    expect(ownerTicketAlert(1042, "resposta", "bug").body).toBe("Resposta no chamado #1042.");
    expect(ownerTicketAlert(1042, "reaberto", null).body).toBe("Chamado #1042 reaberto.");
  });
});
