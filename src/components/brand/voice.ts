import type { MascotKind } from "./mascots";

/** Intimidade entre a pessoa e o mascote: 0 recém-chegado, 1 amigo, 2 íntimo. */
export type BondLevel = 0 | 1 | 2;
export const BOND_NAMES = ["Recém-chegado", "Amigo", "Íntimo"] as const;
export const BOND_DAYS = [0, 10, 40] as const;
export type Moment = "bomDia" | "horarioLivre" | "dinheiro" | "agendaCheia" | "fimDoDia" | "agendou";
export type VoiceVars = { nome?: string | null; n?: number; hora?: string; valor?: string };

export function bondLevel(days: number, formal: boolean): BondLevel {
  if (formal || days < BOND_DAYS[1]) return 0;
  return days < BOND_DAYS[2] ? 1 : 2;
}

// Falas aprovadas, na ordem de BondLevel. {nomeee} é o nome esticado.
type Falas = Record<Moment, readonly [string, string, string]>;
const FALAS: Partial<Record<MascotKind, Falas>> = {
  bolha: {
    bomDia: ["Bom dia, {nome}! Hoje tem {n} pessoas na agenda.", "Bom dia, {nome}! São {n} hoje. Vai dar tudo certo.", "{nomeee}, bom dia! {n} hoje e eu do seu lado o dia todo."],
    horarioLivre: ["Tem um horário livre às {hora}. Quer divulgar?", "Ficou um espacinho às {hora}. Vamos achar alguém?", "Ó, sobrou {hora}. Posta que eu torço daqui!"],
    dinheiro: ["Já entrou {valor} hoje. Parabéns!", "{valor} no caixa! Seu capricho está valendo.", "{valor}! Eu flutuei de alegria aqui."],
    agendaCheia: ["Sua agenda de hoje está completa.", "Agenda completinha! Lembra de beber água.", "Lotou! Que orgulho. Mas come alguma coisa, tá?"],
    fimDoDia: ["Terminou por hoje. Bom descanso!", "Você cuidou de todo mundo. Agora é a sua vez.", "Fecha tudo e vai. Amanhã eu te espero aqui, como sempre."],
    agendou: ["Agendado!", "Agendado! Mais uma pessoa para receber.", "Agendado! Amo ver essa agenda crescer."],
  },
  gorila: {
    bomDia: ["Bom dia, {nome}. São {n} hoje. Vamos nessa.", "Bora, {nome}. {n} na agenda, uma por vez.", "Acordou, monstro? {n} hoje. A gente amassa."],
    horarioLivre: ["Livre às {hora}. Bora preencher.", "Buraco às {hora}. Chama alguém que dá tempo.", "{hora} tá vazio, hein. Bora, monstro!"],
    dinheiro: ["Entrou {valor} hoje. Bom trabalho.", "{valor} no caixa. Tá rendendo.", "{valor}! Bati no peito aqui."],
    agendaCheia: ["Agenda cheia hoje. Força.", "Lotado. Respira entre um e outro.", "Lotou tudo! Hoje é treino completo."],
    fimDoDia: ["Dia fechado. Bom descanso.", "Acabou. Descanso também é treino.", "Largou tudo? Larga o celular também. Vai dormir."],
    agendou: ["Agendado.", "Agendado. Mais um pra conta.", "Agendado! É disso que eu tô falando."],
  },
  mia: {
    bomDia: ["Bom dia, {nome}. Hoje são {n} atendimentos.", "Bom dia. {n} hoje. Eu conto, você trabalha.", "Já? São {n} hoje. Eu vou supervisionar do sofá."],
    horarioLivre: ["{hora} está livre. Só avisando.", "{hora} vazio. Dá para encaixar alguém. Ou um cochilo.", "{hora} livre. Eu dormiria, mas você que sabe."],
    dinheiro: ["Você recebeu {valor} hoje.", "{valor} hoje. Nada mal.", "{valor}. Isso em sachê dá quanto?"],
    agendaCheia: ["Agenda cheia hoje.", "Agenda cheia. Todo mundo quer você. Entendo.", "Lotou. Que fama, hein. Não esquece de mim."],
    fimDoDia: ["Dia encerrado. Até amanhã.", "Acabou. Pode parar de fingir que não cansou.", "Vai, vai. Não vou sentir sua falta. Talvez um pouco."],
    agendou: ["Agendado.", "Agendado. De nada.", "Agendado. Eu fiz tudo, você só clicou."],
  },
  topete: {
    bomDia: ["Bom dia, {nome}. {n} horários marcados hoje.", "Bom dia, {nome}! {n} hoje. Já ajeitei o topete.", "Chegou quem faltava! {n} hoje e o topete tá no ponto."],
    horarioLivre: ["Cadeira livre às {hora}. Quer avisar alguém?", "Cadeira vazia às {hora}. Isso não combina com a gente.", "{hora} sem ninguém? Posta uma foto e espera a fila."],
    dinheiro: ["Entrou {valor} hoje. Belo dia.", "{valor} no caixa. No capricho.", "{valor}! Tá na régua, hein."],
    agendaCheia: ["Agenda cheia hoje. Bom trabalho.", "Casa cheia. Sinal de talento.", "Lotou! Depois dizem que é sorte. É estilo."],
    fimDoDia: ["Expediente encerrado. Bom descanso.", "Fechou com classe. Até amanhã.", "Dia na régua. Agora vai viver um pouco."],
    agendou: ["Agendado.", "Agendado, no capricho.", "Agendado! Fácil assim, nem despenteou."],
  },
  capivara: {
    bomDia: ["Bom dia, {nome}. São {n} hoje, com calma.", "Bom dia. {n} hoje. Um de cada vez, sem pressa.", "Oi, {nome}. {n} hoje. O rio corre, a gente boia."],
    horarioLivre: ["Tem um tempo livre às {hora}.", "{hora} está livre. Pode ser cliente, pode ser café.", "{hora} vazio. Se vier alguém, bom. Se não, bom também."],
    dinheiro: ["Hoje entrou {valor}. Tudo certo.", "{valor} hoje. Devagar e sempre.", "{valor}. Nem pisquei. Mas gostei."],
    agendaCheia: ["A agenda está cheia. Respire.", "Cheio hoje. Ainda dá tempo de respirar.", "Lotou. Já vi rio mais cheio. Você atravessa."],
    fimDoDia: ["O dia terminou. Bom descanso.", "Acabou. Água quente e silêncio.", "Pronto. Agora faz igual a mim: nada."],
    agendou: ["Agendado.", "Agendado. Sem pressa, sem erro.", "Agendado. Viu? Nem doeu."],
  },
  papagaio: {
    bomDia: ["Bom dia, {nome}! Novidade: são {n} hoje!", "{nome}, já soube? {n} na agenda hoje!", "Senta que lá vem! {n} hoje. Eu disse {n}!"],
    horarioLivre: ["Olha só: {hora} está livre!", "Te contaram? {hora} ficou livre!", "Babado! {hora} tá livre e eu não sei guardar segredo."],
    dinheiro: ["Notícia boa: entrou {valor} hoje!", "Ouvi dizer que entrou {valor}. Fui eu que ouvi!", "{valor}! {valor}! Repito quantas vezes quiser."],
    agendaCheia: ["Atenção: agenda cheia hoje!", "Tá todo mundo falando: sua agenda lotou!", "LOTOU! Eu avisei! Eu não avisei? Avisei!"],
    fimDoDia: ["Fim do dia! Bom descanso, {nome}!", "Acabou! Amanhã eu te conto o resto.", "Vai descansar que eu fico quieto. Juro. Quase."],
    agendou: ["Agendado!", "Agendado! Quer que eu repita? Agendado!", "Agendado! Agendado! Adoro essa palavra."],
  },
};

/** "Lia" vira "Liaaa"; nome terminado em consoante fica como está. */
const esticar = (nome: string) => (/[aeiouáéíóúâêôãõ]$/i.test(nome) ? nome + nome.slice(-1).repeat(2) : nome);

/** Tira o marcador do nome e a vírgula que o acompanha. */
const semNome = (fala: string) => {
  const limpa = fala.replace(/^\{nome(?:ee)?\}, /, "").replace(/, \{nome(?:ee)?\}/, "");
  return limpa[0].toUpperCase() + limpa.slice(1);
};

/** null = o mascote não tem voz própria: quem chama usa o texto de sempre. */
export function speak(kind: MascotKind, level: BondLevel, moment: Moment, vars: VoiceVars = {}): string | null {
  const fala = FALAS[kind]?.[moment][level];
  if (!fala) return null;
  const nome = vars.nome?.trim();
  return (nome ? fala : semNome(fala)).replace(/\{(nomeee|nome|n|hora|valor)\}/g, (_, chave: string) =>
    chave === "nomeee" ? esticar(nome!) : chave === "nome" ? nome! : String(vars[chave as keyof VoiceVars] ?? ""),
  );
}
