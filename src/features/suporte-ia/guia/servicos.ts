import type { Ficha } from "./tipos";

/** Serviços e produtos. Nomes conferidos em features/services e features/products. */
export const servicos: readonly Ficha[] = [
  {
    id: "cadastrar-servicos",
    titulo: "Cadastrar e mudar serviços e preços",
    resumo: "Criar serviço com duração e preço, pausar, duplicar e mudar o valor.",
    quem: "dono",
    plano: "todos",
    link: "/servicos",
    telas: ["/servicos"],
    busca: ["servicos"],
    passos: [
      "Abra o menu e toque em “Serviços” (grupo Gestão).",
      "Toque em “Criar serviço”. Preencha “Nome”, “Duração” e “Preço”. Use preço 0 para cortesia.",
      "Se quiser, ajuste “Intervalo depois” (tempo para limpar e preparar), “Retorno sugerido” e “Cor no calendário”.",
      "Toque em “Criar serviço” para salvar.",
      "Para mudar um serviço, toque nele, altere e toque em “Salvar”.",
    ],
    duvidas: [
      { p: "Mudei o preço. O que acontece com o que já está marcado?", r: "Mudar preço ou duração vale só para os próximos agendamentos. Ao salvar um novo preço, o app pergunta: “Só nos novos” ou “Também nos marcados”. Os que têm pagamento, sinal, desconto, pacote ou presente ficam como estão." },
      { p: "Quero tirar um serviço sem apagar.", r: "Desligue “Disponível para agendar”. Pausado não aparece no novo agendamento." },
      { p: "O serviço não aparece nas vagas.", r: "Confira se “Mostrar nas vagas” está ligado no serviço." },
      { p: "Cada profissional cobra um valor.", r: "Com equipe, no serviço há a parte “Quem faz”. Toque em “Ajustar” numa profissional para dar “Preço dela” e “Tempo dela”." },
      { p: "Quero outro igual.", r: "No serviço, toque em “Duplicar”." },
    ],
    fonte: "servicos.md",
  },
  {
    id: "produtos-estoque",
    titulo: "Produtos e estoque",
    resumo: "Cadastrar produtos de revenda e de uso, e controlar entrada e saída do estoque.",
    quem: "dono",
    plano: "todos",
    link: "/produtos",
    telas: ["/produtos"],
    busca: ["produtos"],
    passos: [
      "Abra o menu e toque em “Produtos” (grupo Gestão).",
      "Toque em “Cadastrar produto”. Em “Para que serve”, escolha “Revenda”, “Uso no salão” ou “Os dois”.",
      "Preencha o nome, o “Preço de venda” e, se quiser, “Custo”, “Estoque mínimo” e a quantidade inicial.",
      "Para lançar movimento, toque em “Chegou mercadoria” (compra) ou nas outras opções do estoque, como uso no salão, perda ou vencido, e “Contei” para acertar a contagem.",
      "Ao concluir um atendimento, “Concluir com produtos usados” dá baixa no estoque.",
    ],
    duvidas: [
      { p: "Quero começar mais rápido.", r: "Com a lista vazia, toque em “Começar com sugestões”, marque o que você tem e ponha o preço de venda." },
      { p: "Como sei o que está acabando?", r: "O resumo mostra “Estoque baixo” e a lista “Precisa repor”, a partir do estoque mínimo de cada produto." },
      { p: "Excluir apaga o histórico?", r: "Sem entradas ou saídas, o produto some de vez. Com histórico, ele sai da lista e o histórico fica guardado." },
    ],
    fonte: "produtos.md",
  },
  {
    id: "vender-cobrar",
    titulo: "Vender ou cobrar",
    resumo: "Vender um produto, sozinho ou junto do atendimento, e receber com QR Code, dinheiro, cartão ou Pix.",
    quem: "dono",
    plano: "todos",
    link: "/produtos?vender=1",
    telas: ["/produtos"],
    busca: ["vender"],
    passos: [
      "Toque em “Vender” na tela Produtos, em “Vender produto” no atendimento ou em “Vender ou cobrar” no menu.",
      "Escolha de quem é, os produtos e a forma de receber. Se o atendimento ainda tem valor em aberto, escolha “Tudo junto”, “Só produtos” ou “Só serviço”.",
      "Toque em “Conferir”, veja o resumo e confirme.",
      "No QR Code, mostre a tela ao cliente. Com a sua chave Pix, toque em “Já caiu na conta” depois de conferir no banco.",
    ],
    duvidas: [
      { p: "Quando o estoque baixa?", r: "Só quando o pagamento vale: na hora em dinheiro, cartão ou Pix, e no QR Code quando o Pix cai." },
      { p: "Errei uma venda.", r: "Em Produtos, aba “Vendas”, abra a venda e toque em “Cancelar venda”. O estoque volta, e o dinheiro você devolve ao cliente." },
    ],
    fonte: "produtos.md",
  },
];
