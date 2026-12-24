import { describe, expect, it } from "vitest";
import {
  askedTicket,
  autoClosedText,
  checkedTicket,
  customerUpdateText,
  joinedText,
  openedText,
  ownerTicketAlert,
  receivedText,
  teamText,
  ticketPush,
} from "@/features/chamados/texts";

const title = "lembrete não está saindo";

describe("chamados: textos do WhatsApp", () => {
  it("abriu, recebeu, juntou e encerrou", () => {
    expect(openedText(1042, title)).toBe(
      "Abri o chamado #1042: lembrete não está saindo. Te aviso por aqui quando tiver novidade 🫧",
    );
    expect(receivedText(1042, title)).toBe(
      "Recebemos o chamado #1042: lembrete não está saindo. Te aviso por aqui quando tiver novidade 🫧",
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

describe("chamados: push", () => {
  it("cliente vai para o chamado, só com o número", () => {
    expect(ticketPush(1042)).toEqual({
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
