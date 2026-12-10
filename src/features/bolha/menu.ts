import { PLANS_BOLHA, priceLine } from "./knowledge";

/** Textos fixos da Bolha. O menu numerado é a reserva (opção B): vale quando a IA falha ou o limite do dia acabou. */

export const DISCLAIMER = "Sou a Bolha, assistente virtual da Bubbly. Para parar, mande PARAR.";

export const ASK_TEXT =
  "Ainda não consigo ouvir áudio nem ver imagem por aqui 🙈 Me conta por escrito? Se preferir, mande MENU para ver as opções.";

export const ASK_WHICH_VIDEO =
  "Tenho 3 vídeos curtinhos! Qual você quer ver?\n• Simples (para quem atende sozinha)\n• Agenda automática (a IA marca pelo WhatsApp)\n• Empresa (salão com equipe)";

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
  "Lembretes pelo WhatsApp",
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
      return `${PLANS_BOLHA.plans.map((p) => `• ${p.name}`).join("\n")}\n\n${priceLine()}`;
    case 3:
      return `Está grátis até 31/12, sem cartão! A partir de 1º de janeiro são 14 dias de teste grátis e depois é só escolher um plano. Cria a conta em ${PLANS_BOLHA.signupUrl}, cadastra seus serviços e conecta o WhatsApp do salão.`;
    case 4:
      return ASK_WHICH_VIDEO;
    case 5:
      return "Antes do horário, a Bubbly manda um lembrete pelo WhatsApp do seu salão. A cliente responde confirmando, pedindo para remarcar ou cancelando, e você vê tudo na agenda.";
    case 6:
      return HANDOFF_TEXT;
    default:
      return null;
  }
}
