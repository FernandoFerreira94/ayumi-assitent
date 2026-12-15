/**
 * Base de conhecimento da Bolha (bot de WhatsApp da própria Bubbly). Fica inteira no prompt, com cache: cabe em
 * poucos milhares de tokens, então não há busca nem banco vetorial. Só o que está aqui o bot pode afirmar.
 */

export type VideoKey = "simples" | "agenda" | "empresa";

type PlanInfo = { key: VideoKey; name: string; price: string | null; summary: string };

/**
 * Planos como o bot os descreve. `pending: true` enquanto os valores finais não forem fechados: nesse estado
 * nenhum preço sai na conversa (preço errado vira promessa ao consumidor). Quando a tabela de preços do app
 * chegar à main, este bloco passa a ser gerado dela (fonte única).
 */
export const PLANS_BOLHA: {
  pending: boolean;
  signupUrl: string;
  trialDays: number;
  plans: PlanInfo[];
} = {
  pending: true, // a atualizar: valores finais dos planos
  signupUrl: "https://bubbly.app.br",
  trialDays: 14, // teste grátis de 14 dias (a partir de 01/01/2027)
  plans: [
    {
      key: "simples",
      name: "Plano Simples (Individual)",
      price: null, // a atualizar
      summary:
        "Para quem atende sozinha: agenda, lembretes pelo WhatsApp com confirmação da cliente, vagas livres para divulgar, clientes e financeiro (previsto e recebido).",
    },
    {
      key: "agenda",
      name: "Agenda automática (adicional)",
      price: null, // a atualizar
      summary:
        "A cliente pede horário pelo WhatsApp e a IA responde, marca, remarca e cancela sozinha. A dona só recebe o aviso. Tem franquia de mensagens por profissional, com aviso aos 80%.",
    },
    {
      key: "empresa",
      name: "Plano Empresa",
      price: null, // a atualizar
      summary:
        "Para salão com equipe: agenda de várias profissionais, preço por faixa de equipe (2 a 3, 4 a 6, 7 a 10), subir de faixa sozinha no app, agenda automática por faixa e painel da equipe.",
    },
  ],
};

export const PRICE_PENDING_TEXT = "Os valores estão sendo atualizados. Posso te mandar o link com a tabela?";

/** Frase de preço que o bot pode dizer agora. */
export function priceLine(plans = PLANS_BOLHA): string {
  if (plans.pending) return `${PRICE_PENDING_TEXT} ${plans.signupUrl}`;
  return plans.plans.map((p) => `${p.name}: ${p.price}`).join("\n");
}

/** Texto da base usado no system (bloco em cache). */
export function knowledgeText(plans = PLANS_BOLHA): string {
  const planLines = plans.plans
    .map((p) => `- ${p.name}${p.price && !plans.pending ? ` (${p.price})` : ""}: ${p.summary}`)
    .join("\n");
  return `# O que é a Bubbly
App de agenda para salão, estúdio de beleza e profissional autônoma. Funciona no celular e no computador.

# O que a Bubbly faz
- Agenda do dia e da semana; marcar cliente em poucos toques.
- Lembrete automático pelo WhatsApp do próprio salão; a cliente confirma, remarca ou cancela respondendo.
- Vagas livres prontas para divulgar.
- Cadastro de clientes com histórico e aniversário.
- Financeiro: previsto e recebido, sinal por Pix com comprovante.

# Planos
${planLines}
Preços: ${plans.pending ? `${PRICE_PENDING_TEXT} Link: ${plans.signupUrl}` : "use só os valores acima."}

# Teste grátis e como começar
Grátis até 31/12, sem cartão. A partir de 1º de janeiro cada conta tem 14 dias de teste grátis e, depois, escolhe um plano para continuar. Começa pelo site ${plans.signupUrl}: cria a conta, cadastra os serviços e conecta o WhatsApp do salão.

# Vídeos de demonstração
Existem 3 vídeos curtos: Plano Simples, Agenda automática e Plano Empresa. Só são enviados quando a pessoa pede.

# Perguntas frequentes
- Precisa instalar? Abre pelo navegador e pode ser instalado na tela inicial do celular.
- Usa o meu WhatsApp? Sim, os lembretes saem do número do salão, conectado no app.
- Minhas clientes precisam baixar algo? Não, elas só respondem no WhatsApp.
- Posso cancelar quando quiser? Sem fidelidade; a equipe te ajuda a cancelar quando quiser.

# O que a Bubbly NÃO faz (nunca prometa)
- Não emite nota fiscal.
- Não faz maquininha de cartão.
- Não manda mensagem em massa ou propaganda para lista de contatos.
- Não atende por ligação.

# Este atendimento
Quem responde é a Bolha, assistente virtual da Bubbly. Para parar de receber mensagens: mandar PARAR. Para falar com uma pessoa: mandar ATENDENTE.`;
}
