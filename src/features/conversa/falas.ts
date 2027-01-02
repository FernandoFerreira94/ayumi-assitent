/**
 * O que a Bubbly diz. Várias versões de cada fala, para não soar gravado; `vez` roda a ordem e `ultima` impede repetir.
 * As de `solta` só saem para quem não escolheu o mascote formal. Sem gênero: vale para quem atende e para o cliente.
 */
type Conjunto = { certas: readonly string[]; solta?: readonly string[] };

const FALAS = {
  // Agenda
  dia_cheio: {
    certas: ["{dia} você tem {n}. Começa às {hora}, com {cliente}.", "Tem {n} {diaMin}. O primeiro é {cliente}, às {hora}.", "Olhei aqui: {n} {diaMin}, começando por {cliente} às {hora}."],
    solta: ["{dia} tem movimento: {n}, e quem abre é {cliente}, às {hora}."],
  },
  dia_andando: {
    certas: ["{feitos} e {faltam}. Agora vem {cliente}, às {hora}.", "Hoje ainda {faltam}. A próxima pessoa é {cliente}, às {hora}.", "{feitos} de {total}. Às {hora} é {cliente}."],
    solta: ["Passou rápido: {feitos}. Às {hora} chega {cliente}."],
  },
  dia_passado: { certas: ["{dia} teve {n}.", "{n} {diaMin}. Aqui está a lista.", "Achei {n} {diaMin}."] },
  dia_acabou: { certas: ["Por hoje acabou, com {n}.", "Você já terminou o dia: {n}.", "Nada mais hoje. O dia teve {n}."], solta: ["Missão cumprida: {n} hoje. Descansa."] },
  dia_vazio: { certas: ["{dia} não tem ninguém na agenda.", "Sua agenda está livre {diaMin}.", "Ninguém {diaMin}, por enquanto."], solta: ["{dia} está tudo livre. Bora preencher ou aproveitar?"] },
  semana: { certas: ["Os próximos 7 dias têm {n}.", "A semana tem {n} pela frente.", "Contei {n} até semana que vem."] },
  semana_vazia: { certas: ["Os próximos 7 dias estão livres.", "Ainda não tem ninguém nos próximos 7 dias.", "Nada marcado para a semana, por enquanto."] },
  proximo: { certas: ["Quem vem é {cliente}, {quando}, para {servico}.", "A próxima pessoa é {cliente}: {quando}, {servico}.", "{cliente} é o próximo nome da lista, {quando}. Vai fazer {servico}."], solta: ["Prepara aí: {cliente}, {quando}, para {servico}."] },
  sem_proximo: { certas: ["Não tem mais ninguém marcado nos próximos 7 dias.", "Nenhum atendimento à frente, por enquanto.", "Sua lista está vazia daqui para a frente."] },
  // Comentários por conta própria
  nota_confirmar: { certas: ["{n} ainda não confirmou. Quer ver?", "Falta a resposta de {n}.", "Só {n} ainda não respondeu."] },
  nota_confirmar_varios: { certas: ["{n} pessoas ainda não confirmaram. Quer ver?", "Faltam {n} respostas de confirmação.", "Tem {n} sem confirmar ainda."] },
  nota_vao: { certas: ["Tem um espaço às {hora}. Dá para encaixar alguém.", "Sobrou um tempo livre às {hora}.", "Às {hora} está livre, se quiser oferecer."] },
  nota_niver: { certas: ["E hoje é aniversário de {n}.", "Ah, {n} faz aniversário hoje.", "Lembrete: {n} faz aniversário hoje."] },
  // Horários livres
  livres: { certas: ["{dia} tem estes horários:", "Achei estes horários {diaMin}:", "Estes estão livres {diaMin}:"], solta: ["Olha o que sobrou {diaMin}:"] },
  livre_proximo: { certas: ["{dia} está sem vaga. O próximo dia com horário é {outro}:", "Não sobrou nada {diaMin}. Mas {outro} tem:", "{dia} lotou. Dá para ser {outro}?"] },
  livre_fechado: { certas: ["{dia} você não abre. O próximo dia com horário é {outro}:", "Não tem expediente {diaMin}. Que tal {outro}?", "{dia} é dia fechado. Mas {outro} tem:"] },
  sem_vaga: { certas: ["Não achei horário livre nos próximos 30 dias.", "Está tudo cheio nos próximos 30 dias.", "Procurei 30 dias e não sobrou horário."] },
  dia_ja_foi: { certas: ["Esse dia já passou. Qual outro?", "Esse dia ficou para trás. Para quando seria?", "Já passou dessa data. Me diz outro dia."] },
  // Agendar
  pede_cliente: { certas: ["Para quem é?", "Qual o nome do cliente?", "Me diz o nome de quem vem."] },
  pede_servico: { certas: ["O que {cliente} vai fazer?", "Qual serviço para {cliente}?", "Certo, {cliente}. Para fazer o quê?"] },
  pede_dia: { certas: ["Para que dia?", "Qual dia fica bom?", "Certo. Em que dia?"] },
  pede_hora: { certas: ["Qual horário {diaMin}?", "{dia} tem estes. Qual fica melhor?", "Que horas? {dia} está assim:"] },
  ocupado: { certas: ["Às {hora} já tem gente. Os mais perto são estes:", "{hora} está ocupado. Serve um destes?", "Esse horário não está livre. Perto dele tem:"], solta: ["Opa, {hora} já é de alguém. Que tal um destes?"] },
  nao_cabe: { certas: ["Às {hora} não cabe no seu expediente. Perto disso tem:", "{hora} fica fora do seu horário. Serve um destes?", "Esse horário está fora do expediente. Tenho estes:"] },
  ja_passou: { certas: ["{hora} já passou. Ainda dá nestes:", "Esse horário de hoje já foi. Tem estes:", "Já passou das {hora}. Serve um destes?"] },
  confere: { certas: ["Separei o horário. Confere para mim?", "Ficou assim. Posso marcar?", "Está livre. É só confirmar.", "Tudo pronto. Confirma?"], solta: ["Deu certinho. Só falta o seu ok."] },
  // Clientes
  varios: { certas: ["Achei mais de uma pessoa com esse nome. Qual delas?", "Tem {n} com esse nome. Quem é?", "Qual destas pessoas?"] },
  parecidos: { certas: ["Não achei {nome}. É algum destes?", "{nome} não está na lista, mas achei parecido:", "Será que é um destes? Não encontrei {nome}."] },
  nao_achei: { certas: ["Não achei {nome} nos seus clientes. Quer cadastrar?", "{nome} ainda não está na lista. Cadastro?", "Procurei e não tem {nome}. Posso cadastrar?"] },
  ficha: { certas: ["{cliente} já veio {n}. A última foi {ultima}.", "Aqui está: {n}, a última {ultima}.", "{cliente}: {n} até agora, a última {ultima}."] },
  ficha_nova: { certas: ["{cliente} ainda não teve atendimento concluído.", "Achei {cliente}, mas ainda sem visitas.", "{cliente} está na lista e ainda não veio."] },
  ficha_volta: { certas: ["E já tem volta marcada: {quando}.", "O próximo horário é {quando}.", "Volta {quando}."] },
  cliente_existe: { certas: ["{cliente} já está nos seus clientes.", "Já tenho {cliente} aqui. É esta pessoa?", "{cliente} já tem cadastro."] },
  cadastrar: { certas: ["Confere os dados para eu cadastrar.", "Vou cadastrar assim. Está certo?", "Só confirmar e fica salvo."] },
  // Mudar e cancelar
  remarcar: { certas: ["É este? Toque em Remarcar e escolha o novo horário.", "Achei. Abra para escolher outro horário.", "Este é o próximo de {cliente}. Para quando vai?"] },
  cancelar: { certas: ["É este? Abra para cancelar e decidir se avisa.", "Achei o horário de {cliente}. Confere antes de cancelar.", "Este é o próximo de {cliente}. Você cancela por ele."] },
  sem_horario: { certas: ["{cliente} não tem horário marcado daqui para a frente.", "Não achei horário futuro de {cliente}.", "Nada marcado para {cliente}, por enquanto."] },
  // Dinheiro
  ganhos: { certas: ["{periodo} entrou {valor}.", "Até agora, {valor} {periodoMin}.", "Somei aqui: {valor} {periodoMin}."], solta: ["{valor} {periodoMin}. Seu capricho está valendo."] },
  ganhos_falta: { certas: ["Ainda tem {valor} para receber.", "E ainda faltam {valor} para entrar.", "Fora {valor} que ainda vem."] },
  ganhos_zero: { certas: ["{periodo} ainda não entrou nada.", "Nada recebido {periodoMin}, por enquanto.", "O caixa está zerado {periodoMin}."] },
  dinheiro_fechado: { certas: ["Os valores só aparecem para o responsável pelo estabelecimento.", "Essa parte fica só com o responsável.", "Não posso mostrar valores aqui. Só o responsável vê."] },
  pede_valor: { certas: ["Quanto foi?", "Qual o valor?", "De quanto foi a despesa?"] },
  pede_descricao: { certas: ["{valor} com o quê?", "Foi gasto com o quê?", "Certo, {valor}. Do que foi?"] },
  despesa: { certas: ["Anotei assim. Posso lançar?", "Confere a despesa para mim?", "Está certo? É só confirmar."] },
  // Cuidar do salão
  pendencias: { certas: ["Tem {n} para resolver.", "Achei {n} esperando você.", "Contei {n}. Por onde a gente começa?"] },
  sem_pendencia: { certas: ["Nenhuma pendência. Está tudo em dia.", "Tudo resolvido por aqui.", "Nada pendente agora."], solta: ["Zero pendência. Que orgulho!"] },
  sumidos: { certas: ["Já passou da hora de voltar:", "Estas pessoas estão sumidas:", "Vale chamar quem está há mais tempo sem vir:"] },
  sem_sumido: { certas: ["Ninguém passou da hora de voltar.", "Todo mundo está em dia com o retorno.", "Nenhum cliente atrasado para voltar."] },
  aniversarios: { certas: ["Olha quem faz aniversário {periodoMin}:", "Aniversariantes {periodoMin}:", "Tem aniversário {periodoMin}:"] },
  sem_aniversario: { certas: ["Ninguém faz aniversário {periodoMin}.", "Nenhum aniversário {periodoMin}.", "Não achei aniversariante {periodoMin}."] },
  abrir: { certas: ["É aqui:", "Achei. Toque para abrir.", "Te levo lá:"] },
  sem_acesso: { certas: ["Seu acesso não abre essa parte. Fale com o responsável.", "Essa tela fica com o responsável pelo estabelecimento.", "Você não tem acesso a essa parte."] },
  so_consulta: { certas: ["Sua conta está só para consulta. Dá para ver tudo, mas não para gravar.", "Agora a conta só permite consultar. Para gravar, escolha um plano.", "Não consigo gravar: a conta está só para consulta."] },
  desfazer: { certas: ["A última foi esta. Quer desfazer?", "Achei a sua última ação:", "Foi isto que você fez por último:"] },
  sem_desfazer: { certas: ["Não achei nada recente para desfazer.", "Nada seu para desfazer agora.", "Sem ação recente para voltar atrás."] },
  // Conversa
  oi: { certas: ["{oi}! Como posso ajudar?", "{oi}! O que vamos ver?", "{oi}! Estou por aqui."], solta: ["{oi}! Bom te ver por aqui."] },
  agradecimento: { certas: ["Por nada!", "Imagina! Estou aqui.", "De nada. Precisando, é só falar."], solta: ["Disponha! Adoro ajudar."] },
  nao: { certas: ["Tudo bem, deixei como estava.", "Certo, não mexi em nada.", "Sem problema. Fica para depois."] },
  ajuda: { certas: ["Posso ver a agenda, achar horário livre, marcar, lançar despesa e mostrar o que entrou.", "Me peça agenda, horário livre, cliente, despesa ou quanto entrou.", "Eu marco, procuro cliente, mostro o dia e anoto despesa. Experimente um destes:"] },
  papo: { certas: ["Estou aqui com você. Quer que eu veja o dia?", "Te entendo. Posso adiantar alguma coisa?", "Conta comigo. Quer dar uma olhada na agenda?"] },
  fora: { certas: ["Isso eu ainda não sei fazer. Posso ajudar com um destes:", "Não entendi bem. Tenta de outro jeito?", "Essa eu não peguei. Que tal um destes?"] },
  fora_tela: { certas: ["Não sei se entendi. Será que é isto?", "Acho que você procura isto:", "Pode ser esta parte aqui:"] },
  devagar: { certas: ["Calma, estou anotando. Manda de novo daqui a pouquinho?", "Foram muitas de uma vez. Espera um instante e tenta de novo.", "Me dá um minutinho e pode mandar de novo."] },
} satisfies Record<string, Conjunto>;

export type ChaveFala = keyof typeof FALAS;
export const CHAVES_FALA = Object.keys(FALAS) as ChaveFala[];
export const versoes = (chave: ChaveFala, formal = false): readonly string[] => {
  const c: Conjunto = FALAS[chave];
  return formal ? c.certas : [...c.certas, ...(c.solta ?? [])];
};

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function fala(chave: ChaveFala, vars: Record<string, string | number>, vez: number, ultima?: string, formal = false): string {
  const prontas = versoes(chave, formal).map((v) => maiuscula(v.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""))));
  const i = Math.abs(Math.trunc(vez)) % prontas.length;
  return prontas[i] === ultima ? prontas[(i + 1) % prontas.length]! : prontas[i]!;
}
