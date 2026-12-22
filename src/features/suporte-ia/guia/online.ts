import type { Ficha } from "./tipos";

/** Agendamento online (link público). Nomes conferidos em features/public-booking e app/s/[slug]. */
export const online: readonly Ficha[] = [
  {
    id: "link-de-agendamento",
    titulo: "Link de agendamento online",
    resumo: "Ligar o link para a cliente marcar sozinha, copiar e compartilhar.",
    quem: "dono",
    plano: "todos",
    link: "/ajustes/agendamento",
    telas: ["/ajustes/agendamento"],
    busca: ["agendamento-online"],
    passos: [
      "Abra o menu, toque em “Ajustes” e depois em “Agendamento online”.",
      "O WhatsApp precisa estar conectado. Se não estiver, aparece o botão “Conectar o WhatsApp”.",
      "Ligue a chave “Agendamento online”. O link aparece na tela.",
      "Toque em “Compartilhar” ou “Copiar link” e mande para suas clientes, ou ponha no Instagram.",
      "Para ajustar, toque em “Editar” em “Como funciona”: quando o horário vale, quantos dias a agenda fica aberta, pagamento, fila de espera, serviços no link e o endereço do link.",
    ],
    duvidas: [
      { p: "Como a cliente marca?", r: "Ela abre o link, escolhe o serviço, o dia e o horário, confirma o número com um código de 6 números que chega no WhatsApp dela e informa o nome (se for nova)." },
      { p: "Posso escolher quais serviços aparecem?", r: "Pode. Em “Serviços no link”, marque os que a cliente pode agendar sozinha." },
      { p: "Posso mudar o endereço do link?", r: "Pode, em “Endereço do link”. Use de 3 a 30 letras, números ou hífen." },
      { p: "O link parou de aceitar pedidos.", r: "Confira se o WhatsApp está conectado: sem ele o link não funciona, porque o código chega por lá." },
    ],
    fonte: "agendamento-online.md",
  },
  {
    id: "confirmar-pedidos-online",
    titulo: "Aprovar ou recusar pedidos do link",
    resumo: "Escolher se o horário vale na hora ou só depois do seu ok.",
    quem: "dono",
    plano: "todos",
    link: "/ajustes/agendamento",
    telas: [],
    busca: [],
    passos: [
      "Em Ajustes > Agendamento online, toque em “Editar”.",
      "Em “Quando o horário vale”, escolha “Na hora” (o horário já fica marcado) ou “Espera meu ok”.",
      "Com “Espera meu ok”, cada pedido chega no sino. Toque nele para aprovar ou recusar.",
      "Ao aprovar, escolha em “Pedir pagamento?”: “Não pedir”, “Sinal” ou “Valor total”. Toque em “Aprovar”. Para negar, toque em “Recusar”.",
      "Só depois da sua decisão a cliente recebe a confirmação no WhatsApp.",
    ],
    duvidas: [
      { p: "Quando ligo “Na hora”, eu fico sabendo?", r: "Sim. Chega um aviso de novo agendamento pelo link, e o horário aparece na agenda." },
      { p: "Quero mudar quantos dias a agenda fica aberta.", r: "Em “Agenda aberta para os próximos”, escolha a quantidade de dias." },
    ],
    fonte: "agendamento-online/confirmar-e-aprovar.md",
  },
  {
    id: "pagar-adiantado-online",
    titulo: "Cliente pagar pelo link",
    resumo: "Receber o sinal ou o valor total por Pix ou cartão ao agendar pelo link.",
    quem: "dono",
    plano: "todos",
    link: "/ajustes/agendamento",
    telas: [],
    busca: [],
    passos: [
      "Conecte o Mercado Pago em Ajustes > Pagamentos.",
      "Em Ajustes > Agendamento online > “Editar”, vá em “Pagamento pelo link”.",
      "Ligue “Deixar pagar tudo adiantado” se quiser que a cliente possa pagar o valor total. Serviço com sinal sempre pede o sinal.",
      "No link, a cliente escolhe em “Como quer pagar?”: no atendimento, sinal agora ou tudo agora, com Pix ou cartão.",
    ],
    duvidas: [
      { p: "A cliente não pagou.", r: "O horário fica reservado por um tempo curto e depois é liberado sozinho. Quando o pagamento entra, o horário é confirmado." },
      { p: "Com “Espera meu ok” ligado, ela paga na hora?", r: "Não. Você decide o pagamento ao aprovar o pedido." },
      { p: "Sem Mercado Pago conectado.", r: "A tela pede para conectar. Serviço com sinal fica para a cliente chamar no WhatsApp." },
    ],
    fonte: "agendamento-online/pagar-adiantado.md",
  },
];
