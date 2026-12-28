import { a } from "./a";

export const CLIENTES = [
  a("novo-cliente", "Novo cliente", "Cadastra um cliente.", "Novo cliente"),
  a("agenda-celular", "Trazer contatos", "Você escolhe quem entra na sua lista. O resto não é salvo.", "Escolher da agenda do celular", "Da agenda do celular*", "Escolher contatos", "Trazer mais contatos"),
  a("contatos-google", "Trazer do Google Contatos", "Usa a conta Google conectada. Você escolhe quem entra.", "Do Google Contatos*"),
  a("importar-arquivo", "Importar de um arquivo", "Lê um arquivo .vcf ou .csv e você escolhe quem entra.", "De um arquivo*", "Escolher o arquivo", "Importar", "Como exportar os contatos do iPhone"),
  a("selecionar", "Selecionar clientes", "Marca vários clientes para agir em todos de uma vez.", "Selecionar"),
  a("excluir-cliente", "Excluir cliente", "Apaga o cadastro. Quem já foi atendido vira \"Cliente removida\" no financeiro. Não dá para desfazer.", "Excluir cliente"),
  a("ficha-cliente", "Ficha do cliente", "Abre os dados, o dinheiro e o histórico desta pessoa.", "Ficha do cliente"),
  a("lembrar-aniversario", "Mensagem de aniversário", "Liga o envio de parabéns no dia do aniversário do cliente.", "Ligar aniversário"),
  a("aniversario-desligado", "Deixar desligado", "Nenhuma mensagem de aniversário é enviada.", "Deixar desligado"),
  a("parabens", "Parabéns", "Abre a mensagem de aniversário para você enviar.", "Parabéns", "Hoje:*"),
  a("atualizar-contatos", "Atualizar contatos", "Troca o nome ou telefone salvo pelo que está no Google.", "Atualizar todas"),
  a("manter-contato", "Manter como está", "Ignora a mudança do Google e mantém o seu cadastro.", "Manter"),
  a("salvar-formula", "Ficha técnica", "Guarda a fórmula ou o mapa na ficha do cliente, para repetir depois.", "Salvar fórmula", "Salvar mapa", "Usar esta fórmula", "Usar este mapa"),
  a("repetir-ficha", "Repetir", "Copia a ficha do último atendimento para este.", "Repetir"),
  a("horario-fixo", "Horário fixo", "O mesmo dia e hora toda semana, marcado sozinho nas próximas 4 semanas.", "Mudar o horário fixo", "Agendar sessões do pacote", "Marcar"),
  a("encerrar-fixo", "Encerrar horário fixo", "Para de marcar os próximos. Antes você vê o que acontece com os já marcados.", "Encerrar horário fixo"),
  a("pular", "Pular", "Deixa esta data sem marcar e segue para as outras.", "Pular"),
  a("atualizar-contato", "Atualizar contato", "Troca o nome ou telefone deste cliente pelo que está no Google."),
];
