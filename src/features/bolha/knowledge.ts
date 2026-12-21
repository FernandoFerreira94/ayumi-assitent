/**
 * Base de conhecimento da Bolha (WhatsApp da própria Bubbly: suporte de quem usa e dúvidas de quem quer conhecer).
 * Fica inteira no prompt, com cache: cabe em poucos milhares de tokens, então não há busca nem banco vetorial.
 * Só o que está aqui o bot pode afirmar. Preços vêm de `billing/plans.json` e o teste grátis de `launch.ts`
 * (fonte única): mudou lá, muda aqui no próximo deploy.
 */
import { AUTO_AGENDA_AVAILABLE, EXTRA_PROFESSIONAL_CENTS, PACKS, PLANS, autoAgendaFor } from "@/features/billing/plans";
import { LAUNCH_TRIAL_END, TRIAL_DAYS } from "@/features/billing/trial";
import { LAUNCH_NOTICE } from "@/features/launch/launch";

export type VideoKey = "simples" | "agenda" | "empresa";

type PlanInfo = { key: VideoKey; name: string; price: string | null; summary: string };

const centsFmt = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const intFmt = new Intl.NumberFormat("pt-BR");

/** "R$ 39,90"; valor redondo sai sem centavos ("R$ 399"). */
export function brl(cents: number): string {
  return `R$ ${cents % 100 === 0 ? intFmt.format(cents / 100) : centsFmt.format(cents / 100)}`;
}

const individual = PLANS.find((p) => p.kind === "individual");
const empresa = PLANS.filter((p) => p.kind === "empresa");

function individualPrice(): string | null {
  if (!individual) return null;
  return `${brl(individual.monthCents)}/mês ou ${brl(individual.yearCents)}/ano`;
}

function empresaPrice(): string | null {
  if (!empresa.length) return null;
  const faixas = empresa.map((p) => `${p.name.replace("Empresa ", "")} profissionais ${brl(p.monthCents)}/mês`);
  const soon = empresa.every((p) => !p.available) ? " (em breve)" : "";
  return `${faixas.join("; ")}; acima de 10 profissionais, + ${brl(EXTRA_PROFESSIONAL_CENTS)} por pessoa${soon}`;
}

/**
 * Agenda automática: o adicional existe na cobrança, mas o agente que marca, remarca e cancela sozinho ainda não foi
 * desenvolvido (14/12/2026). Enquanto for false, o bot diz que está em desenvolvimento, sem preço nem data.
 */
export const AUTO_AGENDA_LIVE = false;

/**
 * Tela do app que gera o código de vínculo do WhatsApp (Ajustes > Ajuda e suporte). Enquanto for false o bot não
 * fala do vínculo; o código e as consultas já funcionam para quem tiver o código.
 */
export const LINK_UI_LIVE = false;

function autoAgendaPrice(): string | null {
  if (!AUTO_AGENDA_LIVE || !AUTO_AGENDA_AVAILABLE || !individual) return null;
  return `+ ${brl(autoAgendaFor(individual.id).monthCents)}/mês no Individual`;
}

/**
 * Planos como o bot os descreve. `pending: true` esconde todo preço (rede de segurança em `sanitizeOutput`), para
 * quando a tabela estiver em revisão. Hoje vale a tabela do site.
 */
export const PLANS_BOLHA: {
  pending: boolean;
  signupUrl: string;
  trialDays: number;
  plans: PlanInfo[];
} = {
  pending: false,
  signupUrl: "https://bubbly.app.br",
  trialDays: TRIAL_DAYS,
  plans: [
    {
      key: "simples",
      name: "Plano Individual",
      price: individualPrice(),
      summary:
        "Para quem atende sozinho: agenda, lembretes e IA pelo próprio WhatsApp (mensagens sem limite), sinal e pagamento pelo Mercado Pago do próprio estabelecimento, clientes com histórico e aviso de retorno, financeiro, Google Agenda e Calendário do iPhone.",
    },
    {
      key: "empresa",
      name: "Plano Empresa",
      price: empresaPrice(),
      summary: `Para estabelecimento com equipe: agenda de cada profissional, comissão e fechamento, WhatsApp oficial do estabelecimento e 400 mensagens por mês por profissional da faixa, somadas para o time. Ainda não está à venda: chega em breve.`,
    },
    {
      key: "agenda",
      name: "Agenda automática (adicional)",
      price: autoAgendaPrice(),
      summary: AUTO_AGENDA_LIVE
        ? "O cliente pede horário pelo WhatsApp e a IA marca, remarca e cancela sozinha; o profissional recebe o aviso."
        : "Em desenvolvimento, ainda não está disponível: vai ser uma IA que conversa com o cliente pelo WhatsApp para marcar, remarcar e cancelar horários. Não informe preço nem data; se a pessoa quiser saber mais, ofereça chamar uma pessoa da equipe.",
    },
  ],
};

export const PRICE_PENDING_TEXT = "Os valores estão sendo atualizados. Posso te mandar o link com a tabela?";

/** Frase de preço que o bot pode dizer agora (resposta fixa do menu). */
export function priceLine(plans = PLANS_BOLHA): string {
  if (plans.pending) return `${PRICE_PENDING_TEXT} ${plans.signupUrl}`;
  return plans.plans.map((p) => `${p.name}: ${p.price ?? "em desenvolvimento"}`).join("\n");
}

const trialEndText = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
}).format(LAUNCH_TRIAL_END);

const PACKS_LINE = PACKS.map((p) => `+${intFmt.format(p.messages)} mensagens por ${brl(p.cents)}`).join(" ou ");

/** Texto da base usado no system (bloco em cache). Estável: nada de data ou hora aqui, senão o cache quebra. */
export function knowledgeText(plans = PLANS_BOLHA): string {
  const planLines = plans.plans
    .map((p) => `- ${p.name}${p.price && !plans.pending ? ` (${p.price})` : ""}: ${p.summary}`)
    .join("\n");
  const prices = plans.pending
    ? `${PRICE_PENDING_TEXT} Link: ${plans.signupUrl}`
    : `use só os valores acima. Plano anual sai por 10 mensalidades (2 meses grátis). Sem taxa de adesão e sem fidelidade: cancela quando quiser, em Ajustes > Plano. Pagamento pelo Mercado Pago; a Bubbly não guarda dados do cartão. No Empresa, aos 80% das mensagens do mês vem um aviso; a 100% os envios automáticos pausam até comprar ${PACKS_LINE}, pago uma vez, ou até o mês virar.`;
  return `# O que é a Bubbly
App de gestão para salão de beleza, barbearia, estúdio (unhas, cílios, sobrancelha) e profissional autônomo que atende com hora marcada. Organiza agenda, clientes, serviços, pacotes e financeiro. Manda a confirmação e os lembretes de cada horário pelo WhatsApp do próprio estabelecimento, entende a resposta do cliente e avisa quando ele confirma, quer remarcar ou cancelar. Lema: "A Bolha lembra. Você só atende."
Funciona no navegador do celular, do tablet e do computador e pode ser instalado na tela de início como app. Também tem versão nas lojas (Android e iPhone), que é o mesmo app. Feito pela WEB CODE DESENVOLVIMENTO SOFTWARE LTDA (São José dos Campos, SP). E-mail de suporte: suporte@bubbly.app.br.

# Funções e onde ficam no app
- Agenda e Painel: marcar com um ou mais serviços, desconto, valor adicional e sinal; dia, semana e mês; confirmar, concluir, remarcar, cancelar; pausas e bloqueios. Botão "Novo agendamento"; telas Painel e Calendário.
- Pendências: o que espera uma resposta (cliente quer remarcar, com horários livres sugeridos; não respondeu; horários a fechar). Tela Pendências.
- Clientes: cadastro, busca, ficha com visitas, faltas, crédito, pacotes e aniversário; conversa; importar contatos do Google, de arquivo .vcf ou .csv e, no app da loja, do celular; quem está sumido; parabéns automático às 9h. Tela Clientes.
- Serviços: valor, duração, cor, categoria, retorno em dias, pausar sem perder histórico. Tela Serviços.
- Vagas e lista de espera: expediente com pausa, horários livres por serviço e texto pronto para o status do WhatsApp ou o Instagram. Tela Vagas; expediente em Ajustes > Expediente.
- Retorno: ao concluir um atendimento, o app sugere marcar o retorno com as vagas certas.
- Mensagens para o cliente: agendamento, 1º aviso (padrão 24 h antes), 2º aviso (padrão 3 h antes), remarcação, cancelamento e sinal pendente, todas editáveis, com antecedência ajustável. Nada é enviado das 21h às 6h. Ajustes > Mensagens para o cliente.
- IA das respostas: lê a resposta do cliente ao lembrete do jeito que ele escrever; confirma sozinha quando tem certeza; pedido de remarcar ou cancelar vira pendência para o profissional decidir. Na dúvida, a conversa fica para o profissional.
- WhatsApp do estabelecimento: conecta o número com um código, como o WhatsApp Web. O cliente não instala nada. Cliente que responde SAIR para de receber lembretes; VOLTAR retoma. Ajustes > WhatsApp.
- Pagamentos: sinal e restante por link do Mercado Pago do próprio estabelecimento ou Pix; crédito quando o cliente cancela; devolução; extrato que não se apaga; taxa da maquininha para ver o valor líquido. Tela Pagamentos (aba de configurar).
- Pacotes e promoções: sessões vendidas e quanto falta usar. Telas Planos e Pacotes.
- Financeiro: recebido, a receber, despesas avulsas e fixas, meta do mês, gráfico por serviço, olhinho para esconder valores. Tela Financeiro.
- Produtos: revenda e uso no salão, estoque por entrada, uso, perda e contagem, aviso de estoque baixo. Menu > Gestão > Produtos.
- Agendamento online: link para o cliente marcar sozinho. Ajustes > Agendamento online.
- Google Agenda: os agendamentos aparecem no Google Agenda e compromissos do Google bloqueiam o horário no app. Calendário do iPhone: link que o iPhone atualiza sozinho. Ajustes > Calendários.
- Avisos no celular: bom dia com a primeira cliente e o clima, folga, fim do expediente, resumo da semana, cliente confirmou, quer remarcar ou não respondeu. Ajustes > Notificações. Precisa do app instalado na tela de início.
- Busca: a lupa no topo de toda tela (ou Ctrl K no computador) leva direto a qualquer tela ou ajuste.
- Mascote e tema: a Bolha e outros mascotes (Topete, Barba, Boné e mais) mudam as cores do app. Meu perfil.
- Ajuda dentro do app: Ajustes > Ajuda e suporte (conversa com a equipe).
- Dados e conta: Meu perfil > Baixar meus dados; Meu perfil > Excluir minha conta (imediato).

# Como resolver os problemas mais comuns
- Conectar o WhatsApp: Ajustes > WhatsApp, ligar, conferir o número e gerar o código. No WhatsApp do celular: Aparelhos conectados (no Android, Dispositivos conectados) > Conectar um aparelho > Conectar com número de telefone, e digitar o código. Ele vale cerca de 40 segundos; se vencer, tocar em "Gerar novo código".
- Lembrete não chegou ao cliente: ver se o WhatsApp aparece como Conectado em Ajustes > WhatsApp e se o aviso está ligado em Ajustes > Mensagens para o cliente. Cliente que mandou SAIR não recebe. Lembretes não saem das 21h às 6h.
- WhatsApp desconectou: conectar de novo em Ajustes > WhatsApp. O WhatsApp pode desconectar a sessão por conta própria.
- Não recebo avisos no celular: ligar em Ajustes > Notificações neste aparelho. No iPhone, o app precisa estar na tela de início.
- Instalar no iPhone: abrir o app no Safari, tocar em Compartilhar e em "Adicionar à Tela de Início". No Android: baixar na loja ou usar "Instalar app" no navegador.
- Agendamentos não aparecem no Google ou no iPhone: Ajustes > Calendários. No iPhone, usar o Google ou o link do iPhone, não os dois, senão os eventos aparecem duplicados.
- Divulgar horários livres: tela Vagas, escolher os dias e copiar o texto pronto.
- Mudar o texto ou a antecedência dos lembretes: Ajustes > Mensagens para o cliente.
- Cobrar sinal: conectar o Mercado Pago em Pagamentos (aba de configurar) ou usar Pix próprio e ligar o sinal no agendamento.
- Assinar, trocar ou cancelar o plano: Ajustes > Plano.
- Baixar os dados ou excluir a conta: Meu perfil > Baixar meus dados ou Excluir minha conta. Sem acesso ao app: e-mail para suporte@bubbly.app.br com o assunto "Excluir minha conta".
- Esqueci a senha: na tela de entrar, "Esqueci minha senha" manda um link para o e-mail cadastrado.
- Achar qualquer função: a lupa no topo da tela.

# Planos
${planLines}
Preços: ${prices}

# Teste grátis e como começar
${LAUNCH_NOTICE.text} Na prática, o teste grátis de cada conta vai até ${trialEndText} ou até ${TRIAL_DAYS} dias depois do cadastro, o que for mais tarde. Não pede cartão para testar. Para começar: criar a conta em ${plans.signupUrl}, cadastrar os serviços e o expediente e conectar o WhatsApp do estabelecimento.

# Vídeos de demonstração
Existem 3 vídeos curtos: Plano Simples (Individual), Agenda automática e Plano Empresa. Só são enviados quando a pessoa pede.

# Perguntas frequentes
- Precisa instalar? Não: abre no navegador e pode ser instalado na tela de início do celular.
- As mensagens saem do meu número? Sim, do WhatsApp do estabelecimento, conectado no app.
- Meus clientes precisam baixar algo? Não, eles só recebem e respondem no WhatsApp.
- O app responde as conversas por mim? Não. Ele manda os avisos e entende a resposta ao lembrete; conversa, preço e encaixe continuam com o profissional.
- A IA cancela sozinha? Não. Cancelar e remarcar sempre passam pelo profissional.
- Serve para barbearia e para quem atende sozinho? Sim: Individual para 1 pessoa, Empresa para equipe (em breve).
- Meus dados ficam seguros? Cada estabelecimento só vê os próprios dados, e dá para baixar ou excluir a conta quando quiser, como manda a LGPD.

# O que a Bubbly NÃO faz (nunca prometa)
- Não emite nota fiscal.
- Não tem maquininha de cartão.
- Não manda mensagem em massa nem propaganda para lista de contatos.
- Não atende por ligação.
- Ainda não tem a Agenda automática (em desenvolvimento).

# Este atendimento
Quem responde é a Bolha, assistente virtual da Bubbly, que pode errar. Sem o número vinculado a uma conta, ela não vê a conta de ninguém. ${
    LINK_UI_LIVE
      ? "Para a Bolha consultar a situação da conta (WhatsApp conectado, plano e teste, mensagens que falharam), a pessoa gera um código em Ajustes > Ajuda e suporte > Vincular WhatsApp e manda os 6 dígitos aqui; o vínculo vale 90 dias e sai com DESVINCULAR. "
      : ""
  }Para problema de conta, cobrança, pagamento, dados pessoais ou erro no sistema que as dicas acima não resolvem, chama uma pessoa da equipe. Para parar de receber mensagens: mandar PARAR. Para falar com uma pessoa: mandar ATENDENTE.`;
}
