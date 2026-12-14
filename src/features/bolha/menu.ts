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
