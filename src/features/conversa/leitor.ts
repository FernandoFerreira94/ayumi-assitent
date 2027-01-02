import { normalize } from "@/features/search/match";
import { acharDia, acharHora, acharPeriodo, acharTurno, horaSolta } from "./tempo";
import type { Campos, Intencao, Leitura, Memoria } from "./tipos";
import { acharTelefone, acharValor, SEQUENCIA } from "./valor";

/**
 * Lê o pedido sem IA. Cada intenção tem jeitos fortes de dizer (3 pontos) e palavras que só ajudam (1 ponto).
 * A certeza é alta quando a melhor tem um jeito forte e vence a segunda com folga; fora disso quem lê é o Haiku.
 */
export type Servico = { id: string; name: string };
type Ctx = { hoje: string; memoria: Memoria; servicos: Servico[] };

/** Jeito de escrever no celular. */
const ABREVIA: Record<string, string> = {
  hj: "hoje", amn: "amanhã", amnh: "amanhã", amanhan: "amanhã", amanja: "amanhã", amnha: "amanhã", qto: "quanto", qnto: "quanto",
  qt: "quanto", q: "que", oq: "o que", ta: "está", tah: "está", tá: "está", tô: "estou", vc: "você", pq: "porque", td: "tudo",
  cmo: "como", msm: "mesmo", n: "não", nn: "não", ñ: "não", hr: "hora", hrs: "horas", obg: "obrigado", vlw: "valeu", blz: "beleza",
  cli: "cliente", clt: "cliente", qm: "quem", qro: "quero", prox: "próximo", niver: "aniversário",
};
/** Palavras que valem com uma letra errada. Nomes parecidos ficam de fora. */
const CHAVES = ["horario", "horarios", "proximo", "proxima", "despesa", "cliente", "clientes", "agendar", "agenda", "pendencias", "pendente", "cancelar", "cancela", "remarcar", "remarca", "desmarcar", "desmarca", "cadastrar", "cadastra", "aniversario", "aniversariantes", "quanto", "amanha", "gastei", "recebi", "entrou", "financeiro"];
const NOMES_PARECIDOS = new Set(["amanda", "marcia", "quanta", "quantos", "quantas", "pendentes", "proximos", "proximas", "clemente", "recebe", "recebo", "entro", "entra", "agendas", "agendei", "agendo", "cancelei", "cancelo"]);

export function umaLetra(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  // Trocada, a mais, a menos ou duas invertidas
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** Palavra por palavra: abre as abreviações e conserta o erro de uma letra nas palavras-chave. */
function arrumar(texto: string): string {
  return texto
    .split(/(\s+|[,;!?]+)/)
    .map((p) => {
      const n = normalize(p);
      if (!n || n.includes(" ")) return p;
      const abre = ABREVIA[p.toLowerCase()] ?? ABREVIA[n];
      if (abre) return abre;
      if (n.length < 6 || NOMES_PARECIDOS.has(n) || CHAVES.includes(n)) return p;
      return CHAVES.find((c) => c.length >= 6 && umaLetra(n, c)) ?? p;
    })
    .join("");
}

type Regra = { i: Intencao; forte: RegExp; fraca?: RegExp };
const REGRAS: Regra[] = [
  { i: "desfazer", forte: /\b(desfaz|desfazer|desfaca|volta atras|voltar atras)\b/ },
  {
    i: "horarios_livres",
    forte:
      /\b(horarios?|horas?|vagas?|espacos?|janelas?|encaixes?) (\w+ )?(livres?|vagos?|vagas?|disponive(l|is)|abertos?|sobrando)\b|\b(tem|tenho|teria|sobrou|quais|que|algum) (\w+ )?(horarios?|vagas?|espaco|hora|encaixe)\b|\bquando (tem|tenho|da|posso) (vaga|horario|encaixar)\b|\b(estou|esta|fico) livre\b|\btem (algo|alguma coisa) livre\b/,
    fraca: /\b(livre|livres|vaga|vagas|disponivel)\b/,
  },
  { i: "remarcar", forte: /\b(remarca|remarcar|remarque|reagenda|reagendar|reagende|adia|adiar)\b|\b(muda|mudar|troca|trocar) (\w+ ){0,3}horario\b|\bpassa(r)? (a|o) \w+ (pra|para)\b/ },
  { i: "cancelar", forte: /\b(cancela|cancelar|cancele|desmarca|desmarcar|desmarque)\b/ },
  {
    i: "agendar",
    forte: /\b(marca|marcar|marque|agende|agendar|encaixa|encaixar|encaixe (a|o)|reserva|reservar|reserve)\b|\b(bota|coloca) (a|o) \w+\b|\bagenda (a|o|pra|para) (?!semana|dia|mes|hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)\w+/,
    fraca: /\b(horario para|horario pra)\b/,
  },
  {
    i: "ganhos",
    forte:
      /\bquanto (\w+ )?(entrou|ganhei|recebi|faturei|fiz|vendi|deu|fizemos|faturamos|entra|tirei|rendeu|ganhamos)\b|\b(faturamento|faturei|ganhos|recebimentos|lucro|meu caixa de|saldo)\b|\bo que entrou\b/,
    fraca: /\b(dinheiro|entrou|recebi)\b/,
  },
  {
    i: "despesa",
    forte: /\b(gastei|gastamos|paguei|comprei)\b|\b(lanca|lancar|lance|anota|anotar|anote|registra|registrar|nova|uma) (\w+ )?(despesa|gasto|conta)\b|\bdespesa (de|com)\b|^despesa\b/,
    fraca: /\b(despesa|gasto)\b/,
  },
  {
    i: "novo_cliente",
    forte: /\b(cadastra|cadastrar|cadastre)\b|\b(novo|nova) cliente\b|\bcliente (novo|nova)\b|\b(adiciona|adicionar|salva|salvar) (\w+ )?(cliente|contato)\b/,
  },
  {
    i: "pendencias",
    forte: /\b(pendente|pendentes|pendencia|pendencias)\b|\bfalta (resolver|confirmar|fazer)\b|\bquem (ainda )?nao (confirmou|respondeu)\b|\bo que (falta|preciso (fazer|resolver))\b|\bquem (falta|ainda falta) confirmar\b/,
  },
  { i: "sumidos", forte: /\b(sumid[oa]s?|sumiu|sumiram)\b|\bquem nao (volta|voltou|vem|veio|aparece)\b|\bfaz tempo que nao\b|\bnao (vem|vieram|voltam|voltaram|aparecem) (ha|faz|mais)\b/ },
  { i: "aniversariantes", forte: /\b(aniversario|aniversarios|aniversariante|aniversariantes)\b|\bfaz(em)? anos\b/ },
  { i: "proximo", forte: /\b(quem|qual) (e|eh|esta|vem|sera)? ?(o|a)? ?proxim[oa]\b|\bproxim[oa] (cliente|atendimento|agendamento)\b|\bquem (vem|chega|atendo) agora\b|^proxim[oa]$/ },
  {
    i: "agenda_dia",
    forte:
      /\bcomo (esta|vai|fica|ficou|anda|ta|foi|sera) (\w+ )?(meu|minha|o|a|os|hoje|amanha) ?(dia|agenda|hoje|amanha|movimento|horarios|segunda|terca|quarta|quinta|sexta|sabado|domingo)?\b|\bquem (vem|tem|atendo|eu atendo|esta marcad[oa]|esta agendad[oa]|veio|vou atender)\b|\b(minha|meus|meu) (agenda|horarios|atendimentos|dia)\b|\bagenda (de|do|da) (\w+)|^(a |ver |me mostra |mostra |mostrar |me mostra a |mostra a )?agenda\b(?! (a|o|pra|para) )|\bo que (eu )?(tenho|tem) (pra |para |na |de )?(hoje|amanha|agenda|segunda|terca|quarta|quinta|sexta|sabado)\b|\bquant[oa]s (clientes|atendimentos|horarios|pessoas)\b|\bresumo do dia\b|\btenho (alguem|cliente|clientes|atendimento|gente)\b/,
  },
  {
    i: "cliente",
    forte:
      /\b(ficha|telefone|numero|contato|historico|dados|zap|whatsapp) d[aeo] (?!suporte|estabelecimento|salao)\w+|\bquando (a|o) \w+ (veio|vem|esteve|volta)\b|\b(busca|buscar|procura|procurar|acha|achar|encontra|encontrar) (a|o|cliente|pela|pelo|um cliente|uma cliente)?\b|\bquem e (a|o) (?!proxim)\w+/,
  },
  { i: "ajuda", forte: /\bo que (voce|vc) (faz|sabe|consegue|pode)\b|\bcomo (voce )?funciona\b|\bme ajuda\b|^ajuda$|\bo que (eu )?posso (pedir|perguntar|fazer)\b/ },
];
/** Gravam alguma coisa: dúvida ou negação na frase nunca passa por certeza. */
const GRAVA: ReadonlySet<Intencao> = new Set(["agendar", "remarcar", "cancelar", "despesa", "novo_cliente"]);

/** Nome da tela como a pessoa fala. */
const TELAS: [RegExp, string][] = [
  [/\bmeu plano\b|\bassinatura\b/, "/ajustes/plano"],
  [/\b(ajuda|suporte)\b/, "/ajustes/suporte"],
  [/\b(mensagens|lembretes)\b/, "/ajustes/mensagens"],
  [/\b(whatsapp|zap)\b/, "/ajustes/whatsapp"],
  [/\b(expediente|horario de (trabalho|funcionamento))\b/, "/ajustes/expediente"],
  [/\b(ajustes|configuracoes|configuracao)\b/, "/ajustes"],
  [/\bservicos?\b/, "/servicos"],
  [/\b(produtos?|estoque)\b/, "/produtos"],
  [/\b(pacotes?|promocoes|promocao)\b/, "/planos"],
  [/\bpagamentos?\b/, "/pagamentos"],
  [/\bfinanceiro\b/, "/financeiro"],
  [/\bequipe\b/, "/equipe"],
  [/\bgestao\b/, "/gestao"],
  [/\bvagas\b/, "/vagas"],
  [/\bagendamentos\b/, "/agendamentos"],
  [/\bpendencias\b/, "/pendencias"],
  [/\bcalendario\b/, "/calendario"],
  [/\bclientes\b/, "/clientes"],
  [/\b(painel|inicio)\b/, "/agenda"],
  [/\b(perfil|minha conta)\b/, "/perfil"],
];
const ABRIR = /\b(abre|abrir|abra|vai (pra|para)|ir (pra|para)|me leva|leva (pra|para)|cade|onde (fica|esta|vejo|eu vejo))\b/;

const TCHAU = /^((nao|agora nao|deixa (pra|para) la|deixa|esquece|esqueca|nao quero|nao precisa|depois|para|nada)( |$))+(valeu|obrigad[oa])?$/;
const OBRIGADO = /^(muito |ta |esta )?(obrigad[oa]|brigad[oa]|brigadinh[oa]|valeu|perfeito|show|top|beleza|otimo|otima|legal|ok|certo|maravilha|arrasou|amei|adorei|boa)( .{0,24})?$/;
const OI = /^(oi+e?|ola|bom dia|boa tarde|boa noite|e ai|eai|opa|hey|alo)( (bubbly|tudo bem|tudo|bem|como vai|como esta|voce|td|e ai|bom dia|boa tarde|boa noite))*$/;

/** Não são nome de ninguém. */
const SOBRA = new Set(
  (
    "a o as os um uma uns umas de da do das dos em na no nas nos pra para pro com por pelo pela e ou que quem qual quais como quando onde quanto " +
    "eu me meu minha meus minhas voce ela ele dela dele por favor pf pfv ai la ja so mais bubbly quero queria gostaria pode poderia preciso vamos vai ver mostra mostrar " +
    "marca marcar marque agenda agende agendar encaixa encaixar encaixe reserva reservar reserve bota coloca remarca remarcar remarque reagenda reagendar reagende adia adiar muda mudar troca trocar passa passar " +
    "cancela cancelar cancele desmarca desmarcar desmarque cadastra cadastrar cadastre adiciona adicionar salva salvar novo nova cliente clientes contato telefone numero ficha dados historico zap whatsapp busca buscar procura procurar acha achar encontra encontrar abre abrir abra " +
    "horario horarios hora horas h hs atendimento agendamento servico servicos vaga livre tem tenho esta estou foi ser sera veio vem volta esteve ultima ultimo vez " +
    "hoje amanha ontem anteontem depois dia dias semana mes segunda terca quarta quinta sexta sabado domingo feira passada passado manha tarde noite cedo meio meia proximo proxima agora " +
    "janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro oi ola bom boa nao sim isso reais real r gastei gastamos paguei comprei despesa gasto lanca lancar lance anota anotar anote registra registrar conta valor"
  ).split(" "),
);
const NUMEROS = new Set("uma duas tres quatro cinco seis sete oito nove dez onze doze".split(" "));
/** Na descrição da despesa essas ficam ("conta de luz", "curso de noite"). */
const DESPESA_TIRA = new Set("gastei gastamos paguei comprei despesa gasto lanca lancar lance anota anotar anote registra registrar nova uma um com de do da no na em reais real r hoje ontem amanha bubbly por favor quero pra para o a foi".split(" "));

function acharServicos(n: string, servicos: Servico[]): { ids: string[]; palavras: Set<string> } {
  const ditas = n.split(" ");
  const bate = (w: string) => ditas.some((d) => d === w || (w.length >= 4 && d.length >= 4 && (d === `${w}s` || w === `${d}s`)));
  const cheios = servicos.filter((s) => {
    const p = normalize(s.name).split(" ").filter((w) => w.length > 2);
    return p.length > 0 && p.every(bate);
  });
  const formas = (s: Servico) => normalize(s.name).split(" ").flatMap((w) => [w, `${w}s`, w.replace(/s$/, "")]);
  const palavras = new Set(cheios.flatMap(formas));
  const ids = cheios.map((s) => s.id);
  // Meio nome ("corte" de "Corte feminino") vale quando só um serviço o tem; se serve para dois, quem escolhe é a pessoa
  const meios = new Map<string, Servico[]>();
  for (const s of servicos)
    for (const w of normalize(s.name).split(" "))
      if (w.length >= 4 && !SOBRA.has(w) && !palavras.has(w) && bate(w)) meios.set(w, [...(meios.get(w) ?? []), s]);
  for (const achados of meios.values()) {
    achados.flatMap(formas).forEach((w) => palavras.add(w));
    if (achados.length === 1 && !ids.includes(achados[0]!.id)) ids.push(achados[0]!.id);
  }
  return { ids: servicos.filter((s) => ids.includes(s.id)).map((s) => s.id), palavras };
}

/** O primeiro trecho que não é verbo, dia, hora, serviço nem ligação. Mais de quatro palavras não é nome. */
function acharCliente(t: string, tirar: ReadonlySet<string>, temHora: boolean): string | undefined {
  const trechos: string[][] = [[]];
  for (const p of t.replace(SEQUENCIA, " ").split(/\s+/)) {
    const limpa = p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const n = normalize(limpa);
    if (!n || /\d/.test(n) || SOBRA.has(n) || tirar.has(n) || (temHora && NUMEROS.has(n))) {
      // "Maria da Silva": a ligação no meio do nome não corta
      if (/^(da|de|do|dos|das)$/.test(n) && trechos.at(-1)!.length) trechos.at(-1)!.push(limpa);
      else trechos.push([]);
    } else {
      trechos.at(-1)!.push(limpa);
      if (/[,;.!?]$/.test(p)) trechos.push([]);
    }
  }
  for (const x of trechos) while (x.length && /^(da|de|do|dos|das)$/i.test(x.at(-1)!)) x.pop();
  const nome = trechos.find((x) => x.length > 0);
  return nome && nome.length <= 4 ? nome.join(" ") : undefined;
}

function acharDescricao(t: string): string | undefined {
  const d = t
    .replace(/r\$ ?[\d.,]+( mil)?|[\d.,]*\d( mil)?/gi, " ")
    .split(/\s+/)
    .map((p) => p.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""))
    .filter(Boolean);
  while (d.length && DESPESA_TIRA.has(normalize(d[0]!))) d.shift();
  while (d.length && DESPESA_TIRA.has(normalize(d.at(-1)!))) d.pop();
  return d.length ? d.slice(0, 8).join(" ") : undefined;
}

const limpos = (c: Campos): Campos => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) as Campos;

/** Tudo o que a frase traz, sem decidir o que a pessoa quer. */
export function acharCampos(texto: string, ctx: Ctx, intencao?: Intencao): Campos {
  const t = arrumar(texto);
  const n = normalize(t);
  const hora = acharHora(t);
  const { ids, palavras } = acharServicos(n, ctx.servicos);
  const dinheiro = intencao === "despesa";
  const comCliente = intencao !== undefined && ["agendar", "remarcar", "cancelar", "cliente", "novo_cliente"].includes(intencao);
  const pronome = comCliente && /\b(ela|ele|dela|dele)\b/.test(n);
  return limpos({
    dia: acharDia(t, ctx.hoje),
    hora,
    turno: hora ? undefined : acharTurno(t),
    periodo: acharPeriodo(t),
    servicos: ids.length ? ids : undefined,
    valor: dinheiro ? acharValor(t) : undefined,
    descricao: dinheiro ? acharDescricao(t) : undefined,
    telefone: acharTelefone(t),
    cliente: comCliente ? (acharCliente(t, palavras, !!hora) ?? (pronome ? ctx.memoria.campos.cliente : undefined)) : undefined,
  });
}

/** A conversa continua: junta o que já se sabia com o que chegou agora. Dia novo apaga o período, e o contrário. */
function juntar(antes: Campos, agora: Campos): Campos {
  const base = { ...antes };
  if (agora.dia) delete base.periodo;
  if (agora.periodo) delete base.dia;
  if (agora.hora) delete base.turno;
  if (agora.turno) delete base.hora;
  return { ...base, ...agora };
}

function pontos(n: string): { i: Intencao; p: number }[] {
  const duvida = /\b(acho que|sera que|tem como|talvez|se eu)\b/.test(n);
  const todos = /\b(todos|todas|tudo)\b/.test(n);
  const nega = /\bnao (precisa )?(marca|marcar|marque|agenda|agendar|cancela|cancelar|cancele|desmarca|remarca|lanca|cadastra)\b/.test(n);
  return REGRAS.map(({ i, forte, fraca }) => {
    let p = (forte.test(n) ? 3 : 0) + (fraca?.test(n) ? 1 : 0);
    if (p && GRAVA.has(i)) p -= (duvida || todos ? 1 : 0) + (nega ? 3 : 0);
    return { i, p };
  })
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p);
}

export function ler(texto: string, ctx: Ctx): Leitura {
  const t = arrumar(texto);
  const n = normalize(t);
  const { memoria } = ctx;
  const diz = (intencao: Intencao, campos: Campos, certeza: Leitura["certeza"] = "alta"): Leitura => ({ intencao, campos, certeza, fonte: "codigo" });

  if (!n) return diz("fora", {}, "baixa");
  if (TCHAU.test(n) || (memoria.falta && /^(cancela|cancelar|para|parar)$/.test(n))) return diz("nao", {});
  if (OI.test(n)) return diz("saudacao", {});

  // Abrir uma tela: só com o nome dela na frase
  const tela = TELAS.find(([re]) => re.test(n))?.[1];
  if (tela && (ABRIR.test(n) || TELAS.some(([re]) => n.replace(re, "").trim() === "" && !/^(pendencias|agenda)$/.test(n)))) return diz("abrir_tela", { tela });

  const [a, b] = pontos(n);
  const forte = a && a.p >= 3;
  const claro = forte && (!b || a.p - b.p >= 2);

  if (!forte && memoria.intencao) {
    const agora = acharCampos(texto, ctx, memoria.intencao);
    const completo = (extra: Campos) => diz(memoria.intencao!, juntar(memoria.campos, { ...agora, ...limpos(extra) }));
    switch (memoria.falta) {
      case "hora": {
        const hora = agora.hora ?? horaSolta(t);
        // "mais tarde", "de manhã": também responde à pergunta
        if (hora || agora.turno || agora.dia) return completo({ hora });
        break;
      }
      case "dia":
        if (agora.dia) return completo({});
        break;
      case "servico":
        if (agora.servicos) return completo({ cliente: memoria.campos.cliente });
        break;
      case "valor": {
        const valor = acharValor(t);
        if (valor) return completo({ valor, descricao: memoria.campos.descricao ?? agora.descricao });
        break;
      }
      case "descricao":
        if (agora.descricao) return completo({ valor: memoria.campos.valor });
        break;
      case "cliente":
        if (agora.cliente && n.split(" ").length <= 6) return completo({});
        break;
    }
    // "e na sexta?", "amanhã", "e esse mês?": a mesma pergunta para outro dia
    const resto = n.split(" ").filter((w) => !SOBRA.has(w) && !/\d/.test(w) && !["essa", "esse", "nessa", "nesse", "este", "esta"].includes(w));
    const mudou = agora.dia || agora.periodo || agora.turno || (agora.hora && memoria.intencao === "agendar");
    if (mudou && resto.length === 0) return completo({ cliente: memoria.campos.cliente });
  }

  if (OBRIGADO.test(n) && !forte) return diz("agradecimento", {});
  if (!a) return ABRIR.test(n) && acharCliente(t, new Set(), false) ? diz("cliente", acharCampos(texto, ctx, "cliente"), "baixa") : diz("fora", acharCampos(texto, ctx), "baixa");

  const campos = acharCampos(texto, ctx, a.i);
  // "deixa para as 16" no meio do agendar continua o mesmo pedido
  if (a.i === memoria.intencao && memoria.falta) return diz(a.i, juntar(memoria.campos, campos), claro ? "alta" : "baixa");
  return diz(a.i, campos, claro ? "alta" : "baixa");
}
