import { APP_STORE_LIVE } from "@/features/install/store";
import type { Ficha } from "./tipos";

/**
 * O que é o Bubbly, o que ele não faz, planos e teste grátis. Sem preços: os valores ficam no site e na tela
 * Meu plano (features/billing). A data do teste grátis vem de features/launch, a mesma do aviso no app.
 */
export const bubbly: readonly Ficha[] = [
  {
    id: "o-que-e-a-bubbly",
    titulo: "O que é o Bubbly",
    resumo: "Visão geral: para quem serve e o que o app faz.",
    quem: "todos",
    plano: "todos",
    telas: [],
    busca: [],
    passos: [
      "O Bubbly é um app de agenda e gestão para quem atende com hora marcada: salão, estúdio de beleza e profissionais autônomas. Funciona no celular e no computador.",
      "Agenda: marcar cliente em poucos toques, calendário, pendências e vagas livres para divulgar.",
      "WhatsApp: lembretes e confirmações saem pelo número do estabelecimento, e a cliente responde com as palavras dela.",
      "Clientes: cadastro, histórico, retorno e aniversário. Serviços, produtos e estoque.",
      "Dinheiro: financeiro, sinal por Pix, pacotes e promoções. Equipe: convite, papéis, comissão e fechamento, no plano Empresa.",
    ],
    duvidas: [
      { p: "Precisa baixar alguma coisa?", r: `Abre pelo navegador. Dá para ${APP_STORE_LIVE ? "baixar pela App Store (iPhone)" : "instalar na tela inicial do celular (iPhone)"} ou pela Play Store (Android).` },
      { p: "As minhas clientes precisam baixar o app?", r: "Não. Elas só respondem no WhatsApp ou usam o link de agendamento." },
    ],
    fonte: "bolha.md",
  },
  {
    id: "o-que-nao-faz",
    titulo: "O que o Bubbly não faz",
    resumo: "Nota fiscal, maquininha de cartão, mensagem em massa e atendimento por ligação: o app não tem.",
    quem: "todos",
    plano: "todos",
    telas: [],
    busca: [],
    passos: [
      "O Bubbly não emite nota fiscal.",
      "Não é maquininha de cartão: a “Taxa do cartão” só serve para o app calcular o valor líquido que você recebe.",
      "Não tem tela para mandar mensagem em massa ou propaganda para a lista de clientes.",
      "Não atende por ligação.",
      "Se a pessoa quer algo que não está nos guias, não prometa: encaminhe para a equipe.",
    ],
    naoFaz: "Nota fiscal, maquininha, mensagem em massa e atendimento por ligação.",
    fonte: "bolha.md",
  },
  {
    id: "planos",
    titulo: "Planos do Bubbly",
    resumo: "Individual, Empresa e o adicional Agenda automática. Valores no site.",
    quem: "todos",
    plano: "todos",
    telas: [],
    busca: [],
    passos: [
      "Individual: para quem atende sozinha, uma profissional.",
      "Empresa: para estabelecimento com equipe, até 10 profissionais. Tem convite, papéis, comissão e fechamento da equipe.",
      "Quando o plano muda, o responsável vê um aviso ao entrar, com o que ganhou ou o que saiu. “Entendi” fecha.",
      "Agenda automática: um adicional que soma ao plano e faz a agenda marcar sozinha pelo WhatsApp. Está em teste com contas convidadas; para as outras aparece como “Em breve”.",
      "Cada plano pode ser mensal ou anual (“Anual −2 meses”).",
      "Os valores atuais ficam no site do Bubbly e na tela “Meu plano”. Não informe valores de cabeça: mande a pessoa olhar lá.",
    ],
    duvidas: [
      { p: "Quanto custa?", r: "Os valores estão no site e em “Meu plano”. Não diga um valor de memória." },
      { p: "Posso trocar de plano?", r: "A mudança de plano é feita na página de pagamento do site do Bubbly, quando ela estiver aberta. Enquanto não abre, abra um chamado: “Ajustes”, “Ajuda e suporte”, “Abrir chamado”. Em “Meu plano” você vê o plano atual." },
    ],
    fonte: "assinatura.md",
  },
  {
    id: "teste-gratis",
    titulo: "Teste grátis de 7 dias",
    resumo: "Como funciona o teste grátis.",
    quem: "todos",
    plano: "todos",
    telas: [],
    busca: [],
    passos: [
      "Cada conta nova tem 7 dias de teste grátis a partir do cadastro, sem cartão. Depois, escolhe um plano para continuar.",
      "Para começar, crie a conta pelo site ou pela tela de entrada, cadastre os serviços e conecte o WhatsApp do estabelecimento.",
    ],
    duvidas: [
      { p: "Preciso de cartão para testar?", r: "Não. Os 7 dias de teste são sem cartão." },
    ],
    fonte: "assinatura.md",
  },
  {
    id: "meu-plano",
    titulo: "Meu plano e assinatura",
    resumo: "Ver o plano. Trocar: na página de pagamento ou, se fechada, por chamado. Cancelar e reembolso: equipe.",
    quem: "dono",
    plano: "todos",
    link: "/ajustes/plano",
    telas: ["/ajustes/plano"],
    busca: ["plano"],
    passos: [
      "Abra o menu e toque em “Meu plano” (grupo Conta).",
      "Em “Seu plano agora”, veja o plano da conta. Em “Período”, escolha Mensal ou Anual.",
      "Toque em “Individual” ou “Empresa” para ver o que cada plano inclui. Mudar de plano ou de período é feito na página de pagamento do site do Bubbly, quando ela estiver aberta. Enquanto não abre, toque em “Ajustes”, “Ajuda e suporte”, “Abrir chamado”.",
      "Para o adicional, veja “Agenda automática” na lista.",
    ],
    duvidas: [
      { p: "Quero cancelar ou pedir reembolso.", r: "Isso é tratado com a equipe do Bubbly. Encaminhe para o atendimento por pessoa; não prometa prazo nem valor." },
      { p: "Estou no teste grátis.", r: "O uso fica liberado até o fim do teste, sem cartão. Em “Meu plano” dá para ver até quando ele vai." },
    ],
    fonte: "assinatura.md",
  },
];
