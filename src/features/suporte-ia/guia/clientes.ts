import type { Ficha } from "./tipos";

/** Clientes. Nomes conferidos em app/(app)/clientes, features/clients e features/contacts. */
export const clientes: readonly Ficha[] = [
  {
    id: "cadastrar-importar-clientes",
    titulo: "Cadastrar e importar clientes",
    resumo: "Cadastrar uma cliente, trazer contatos do celular, Google ou arquivo, editar e excluir.",
    quem: "todos",
    plano: "todos",
    link: "/clientes",
    telas: ["/clientes"],
    busca: ["clientes"],
    passos: [
      "Toque em “Clientes” no menu de baixo.",
      "Para cadastrar uma, toque em “Novo cliente”. Só o nome é obrigatório. Sem WhatsApp, ela não recebe lembretes.",
      "Para trazer várias de uma vez, toque em “Importar” e escolha: agenda do celular, “Do Google Contatos” ou “De um arquivo (.vcf ou .csv)”.",
      "Para achar alguém, use “Buscar por nome ou telefone”.",
      "Para mudar os dados, abra a cliente e toque em “Editar”.",
      "Para tirar, abra a cliente e toque em “Excluir”, ou use “Selecionar” no alto da lista para excluir várias.",
    ],
    duvidas: [
      { p: "Importei e faltou gente.", r: "Só entram contatos com nome e telefone com DDD. Quem já estava cadastrada não é repetida." },
      { p: "Meus contatos estão no iPhone.", r: "No “Importar”, siga o passo a passo “Como exportar os contatos do iPhone”: você exporta um arquivo de contatos e escolhe esse arquivo no app." },
      { p: "Posso desfazer uma exclusão?", r: "Não. Nome, telefone e conversa saem do app. Se ela já foi atendida, os horários antigos ficam no financeiro como “Cliente removida”." },
    ],
    fonte: "clientes/cadastro.md",
  },
  {
    id: "historico-e-retorno",
    titulo: "Histórico da cliente e retorno",
    resumo: "Ver o que a cliente já fez, quem sumiu e quem está na hora de voltar.",
    quem: "todos",
    plano: "todos",
    link: "/clientes",
    telas: [],
    busca: [],
    passos: [
      "Abra “Clientes” e toque no nome da cliente para abrir a ficha dela.",
      "Toque em “Histórico” para ver atendimentos, planos, pagamentos e faltas, do mais recente ao mais antigo. Dá para filtrar.",
      "No alto da lista, “Para chamar” mostra quem está na hora de voltar. O botão de WhatsApp abre a conversa com um convite pronto, que você revisa antes de enviar.",
      "Os filtros da lista mostram “Sumidos” (60 dias ou mais sem vir e sem horário marcado), “Mais fiéis” e “Novos” (cadastro nos últimos 30 dias).",
    ],
    duvidas: [
      { p: "De onde vem a data de retorno?", r: "Do serviço: ao concluir o atendimento, o app sugere a data de retorno. Na ficha aparece “Retorno previsto”, com o botão “Ver horários”." },
      { p: "O convite sai sozinho?", r: "Não. Você revisa o texto e envia." },
    ],
    fonte: "clientes/historico-e-retorno.md",
  },
  {
    id: "aniversario",
    titulo: "Aniversário e presente",
    resumo: "Cadastrar o aniversário, mandar parabéns e dar um desconto de presente.",
    quem: "todos",
    plano: "todos",
    link: "/clientes",
    telas: [],
    busca: [],
    passos: [
      "Preencha “Aniversário (opcional)” no cadastro da cliente, com dia e mês, como 05/03.",
      "No dia, o Painel mostra um aviso com quem faz aniversário. Toque nele para ver hoje e os próximos dias.",
      "Toque em “Parabéns” (ou “Mandar parabéns” na ficha da cliente). O texto vem pronto e você revisa antes de enviar.",
      "Para dar um desconto de presente (só a dona), abra Ajustes > Mensagens e use a parte “Aniversário”: ligue “Desconto no próximo serviço” e escolha “Desconto (%)” e “Vale por (dias)”.",
    ],
    duvidas: [
      { p: "Como funciona o desconto?", r: "Vale 1 vez por ano, não soma com promoção, pacote nem desconto digitado." },
      { p: "Dá para pedir o aniversário da cliente?", r: "Dá. Em Ajustes > Mensagens, ligue “Pedir o aniversário no 1º agendamento”: a mensagem do primeiro agendamento leva um link para ela completar o cadastro." },
      { p: "Não aparece o botão de parabéns.", r: "A cliente precisa ter WhatsApp cadastrado. Sem ele, aparece “Sem WhatsApp”." },
    ],
    fonte: "clientes/aniversario.md",
  },
];
