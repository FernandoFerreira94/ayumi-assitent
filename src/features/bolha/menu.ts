import { LAUNCH_NOTICE } from "@/features/launch/launch";
import { PLANS_BOLHA, priceLine } from "./knowledge";

/** Textos fixos da Bolha. O menu numerado é a reserva (opção B): vale quando a IA falha ou o limite do dia acabou. */

export const DISCLAIMER = "Sou a Bolha, assistente virtual da Bubbly. Para parar, mande PARAR.";

export const ASK_TEXT =
  "Ainda não consigo ouvir áudio nem ver imagem por aqui 🙈 Me conta por escrito? Se preferir, mande MENU para ver as opções.";

export const ASK_WHICH_VIDEO =
  "Tenho 3 vídeos curtinhos! Qual você quer ver?\n• Simples (para quem atende sozinha)\n• Agenda automática (em desenvolvimento)\n• Empresa (salão com equipe)";

export const HANDOFF_TEXT =
  "Combinado! Vou chamar uma pessoa da equipe para falar com você por aqui. Pode demorar um pouquinho, tá? 💜";

export const STOPPED_TEXT = "Pronto, não te mando mais mensagens. Se quiser voltar a conversar, é só mandar VOLTAR.";

export const RESUMED_TEXT = "Oba, que bom te ver de volta! Como posso ajudar?";

export const NO_VIDEO_TEXT = `O vídeo ainda está saindo do forno 🎬 Enquanto isso, dá uma olhada aqui: ${PLANS_BOLHA.signupUrl}`;

const OPTIONS = [
  "O que é a Bubbly",
  "Planos e valores",
  "Teste grátis e como começar",
  "Ver um vídeo de demonstração",
  "Ajuda com o app (já uso a Bubbly)",
  "Falar com uma pessoa",
];

export function menuText(): string {
  return `Posso te ajudar com isso aqui, é só mandar o número:\n${OPTIONS.map((o, i) => `${i + 1}. ${o}`).join("\n")}\n\nPara parar de receber mensagens, mande PARAR.`;
}

/** Resposta fixa de cada opção. 4 (vídeo) e 6 (pessoa) são tratadas pelo orquestrador; fora do menu = null. */
export function menuAnswer(option: number): string | null {
  switch (option) {
    case 1:
      return "A Bubbly é um app de agenda para salão e profissional da beleza: você marca as clientes, o lembrete sai sozinho pelo seu WhatsApp e a cliente confirma respondendo. Tem também vagas para divulgar, clientes e financeiro.";
    case 2:
      return `${priceLine()}\n\nCria a conta em ${PLANS_BOLHA.signupUrl}`;
    case 3:
      return `${LAUNCH_NOTICE.text} Cria a conta em ${PLANS_BOLHA.signupUrl}, cadastra seus serviços e conecta o WhatsApp do estabelecimento.`;
    case 4:
      return ASK_WHICH_VIDEO;
    case 5:
      return "Me conta por escrito o que está acontecendo que eu te ajudo 💜 As dúvidas mais comuns:\n• WhatsApp desconectado: Ajustes > WhatsApp\n• Lembrete que não chegou: Ajustes > Mensagens para o cliente\n• Avisos no celular: Ajustes > Notificações\n• Plano e assinatura: Ajustes > Plano\nPara falar com uma pessoa, mande ATENDENTE.";
    case 6:
      return HANDOFF_TEXT;
    default:
      return null;
  }
}

/** Respostas do vínculo do número com a conta (código gerado no app). */
export const linkedText = (tenantName: string) =>
  `Pronto! Este número agora está ligado à conta ${tenantName.trim() ? `de ${tenantName.trim()}` : "do seu estabelecimento"} por 90 dias. Já posso consultar se o WhatsApp está conectado, o plano e as mensagens que falharam. Para desfazer, mande DESVINCULAR.`;
export const LINK_WRONG_TEXT = "Esse código não confere. Confira os 6 dígitos em Ajustes > Ajuda e suporte e mande de novo.";
export const LINK_EXPIRED_TEXT =
  "Esse código venceu ou já foi usado. Gere um novo em Ajustes > Ajuda e suporte (vale 10 minutos) e mande aqui.";
export const LINK_LOCKED_TEXT =
  "Foram muitas tentativas com código errado. Espere uma hora e tente de novo, ou mande ATENDENTE para falar com uma pessoa.";
export const UNLINKED_TEXT = "Pronto, desvinculei este número da conta. Não consulto mais nada dela.";
export const NOT_LINKED_TEXT = "Este número não está vinculado a nenhuma conta.";
