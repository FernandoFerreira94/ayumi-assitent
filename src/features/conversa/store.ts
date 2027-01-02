"use client";

import { useSyncExternalStore } from "react";
import { calar, falar, pensar } from "@/features/duet/mascote";
import { markClientAvisoRead } from "@/features/notifications/actions";
import { keyOf, readSeen, writeSeen } from "@/features/notifications/lidos";
import { messageFor } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { apagarConversas, CHAVE_CONVERSA } from "./guardado";
import { abertura, conversar } from "./actions";
import { desdeQuando } from "./dias";
import { juntar, type Guardada } from "./linha";
import { carregarNovidades } from "./novidades";
import type { Cartao, Memoria, Resposta } from "./tipos";

/**
 * A conversa neste aparelho. Fica fora do React para continuar chegando quando a pessoa troca de tela, e guardada por
 * conta (80 falas, 7 dias). Nada da conversa fica no servidor.
 */
export type Msg = {
  id: number;
  /** ISO de quando foi dita. */
  em: string;
  eu: boolean;
  texto: string;
  cartao?: Cartao;
  /** ok = gravou; nao = "Agora não"; velho = veio um cartão mais novo no lugar. */
  feito?: "ok" | "nao" | "velho";
  /** O que foi criado, para o "Ver". */
  alvo?: string;
  /** Não chegou: "Tentar de novo" reenvia este texto. */
  falhou?: string;
};
export type Escolha = { id: string; nome: string };
type Estado = { dono: string | null; msgs: Msg[]; pensando: boolean; sugestoes: string[]; memoria: Memoria; novidades: Guardada[] } & {
  /** Última vez em que a conversa esteve na tela (ISO). Guardado. */
  visto: string;
  /** O `visto` de quando o app foi aberto: o que chegou depois dele é "Novo". Parado enquanto o app está aberto. */
  corte: string;
  /** Dando bom dia: as novidades esperam a vez. */
  saudando: boolean;
};

const MAX = 80;
const DIAS_MS = 7 * 86_400_000;
/** Parado por mais que isso, o assunto esfriou: começa outro. */
const ASSUNTO_MS = 30 * 60_000;
export const ENTRE_FALAS_MS = 420;

const VAZIO: Estado = { dono: null, msgs: [], pensando: false, sugestoes: [], memoria: { campos: {} }, novidades: [], visto: "", corte: "", saudando: false };
let estado = VAZIO;
/** Muda ao limpar ou trocar de conta: resposta de antes não entra na conversa nova. */
let rodada = 0;
let fila: Promise<void> = Promise.resolve();
let naFila = 0;
let ultimoId = 0;
const listeners = new Set<() => void>();

const chave = (dono: string) => CHAVE_CONVERSA + dono;
const novoId = () => (ultimoId = Math.max(ultimoId + 1, Date.now()));

function muda(p: Partial<Estado>) {
  estado = { ...estado, ...p };
  if (estado.dono && (p.msgs || p.sugestoes || p.memoria || p.novidades || p.visto)) {
    const { dono, msgs, sugestoes, memoria, novidades, visto } = estado;
    try {
      localStorage.setItem(chave(dono), JSON.stringify({ msgs: msgs.slice(-MAX), sugestoes, memoria, novidades, visto }));
    } catch {} // sem espaço ou bloqueado: vale só enquanto o app está aberto
  }
  listeners.forEach((l) => l());
}

function lerGuardada(dono: string): Pick<Estado, "msgs" | "sugestoes" | "memoria" | "novidades" | "visto"> {
  try {
    const g = JSON.parse(localStorage.getItem(chave(dono)) ?? "null") as Partial<Estado> | null;
    const msgs = (Array.isArray(g?.msgs) ? g.msgs : []).filter((m) => typeof m?.texto === "string" && Date.now() - Date.parse(m.em) < DIAS_MS).slice(-MAX);
    return { msgs, sugestoes: g?.sugestoes ?? [], memoria: g?.memoria?.campos ? g.memoria : { campos: {} }, novidades: Array.isArray(g?.novidades) ? g.novidades : [], visto: g?.visto ?? "" };
  } catch {
    return { msgs: [], sugestoes: [], memoria: { campos: {} }, novidades: [], visto: "" };
  }
}
const parada = () => {
  const ultima = estado.msgs.at(-1);
  return !ultima || Date.now() - Date.parse(ultima.em) > ASSUNTO_MS;
};

/** Liga a conversa à conta aberta. Outra conta no mesmo aparelho começa a dela. */
export function iniciar(dono: string) {
  if (estado.dono === dono) return;
  rodada++;
  const g = lerGuardada(dono);
  ultimoId = Math.max(0, ...g.msgs.map((m) => m.id));
  estado = { ...VAZIO, dono, ...g, corte: g.visto };
  if (parada()) estado.memoria = { campos: {} };
  listeners.forEach((l) => l());
}

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));
const dizer = (m: Omit<Msg, "id" | "em"> & { em?: string }) => {
  // Cartão novo do mesmo tipo toma o lugar do que ainda esperava resposta: um toque atrasado não grava o pedido antigo
  const msgs = m.cartao ? estado.msgs.map((v) => (v.cartao?.k === m.cartao!.k && !v.feito ? { ...v, feito: "velho" as const } : v)) : estado.msgs;
  muda({ msgs: [...msgs, { id: novoId(), em: new Date().toISOString(), ...m }] });
};

/** As falas chegam uma de cada vez, como quem digita; o cartão vem com a última. */
async function receber(r: Resposta, minha: number, em?: string) {
  falar({ mood: r.cara.mood, objeto: r.cara.objeto, texto: r.cara.fala });
  for (const [i, texto] of r.falas.entries()) {
    if (i) await dorme(ENTRE_FALAS_MS);
    if (minha !== rodada) return;
    dizer({ eu: false, texto, ...(em ? { em } : {}), ...(i === r.falas.length - 1 && r.cartao ? { cartao: r.cartao } : {}) });
  }
  muda({ sugestoes: r.sugestoes, memoria: r.memoria });
}

/** Um de cada vez: a resposta de um pedido muda a leitura do próximo. */
function enfileira(faz: (minha: number) => Promise<void>): Promise<void> {
  const minha = rodada;
  naFila++;
  muda({ pensando: true });
  pensar(true);
  return (fila = fila.then(async () => {
    try {
      if (minha === rodada) await faz(minha);
    } finally {
      if (--naFila === 0) {
        muda({ pensando: false });
        pensar(false);
      }
    }
  }));
}

export function enviar(texto: string, escolha?: Escolha): Promise<void> {
  const t = texto.trim().slice(0, 400);
  if (!t) return Promise.resolve();
  dizer({ eu: true, texto: t });
  muda({ sugestoes: [] });
  const minhaId = ultimoId;
  return enfileira(async (minha) => {
    const memoria = escolha ? { ...estado.memoria, clienteId: escolha.id, campos: { ...estado.memoria.campos, cliente: escolha.nome } } : estado.memoria;
    const falas = estado.msgs.filter((m) => m.id < minhaId).slice(-12).map((m) => ({ eu: m.eu, texto: m.texto.slice(0, 400) }));
    const res = await orOffline(conversar(t, memoria, falas));
    if (minha !== rodada) return;
    if (res.ok) return receber(res.data, minha);
    calar();
    dizer({ eu: false, texto: messageFor(res.code), falhou: t });
  });
}

/** Troca o aviso de erro por um novo envio do mesmo texto, sem repetir a fala da pessoa. */
export function tentarDeNovo(id: number) {
  const m = estado.msgs.find((x) => x.id === id);
  if (!m?.falhou) return;
  const i = estado.msgs.indexOf(m);
  const minha = estado.msgs.findLastIndex((x, k) => k < i && x.eu && x.texto === m.falhou);
  muda({ msgs: estado.msgs.filter((_, k) => k !== i && k !== minha) });
  void enviar(m.falhou);
}

/** Bom dia e o resumo, só quando a conversa estava parada. */
export function cumprimentar(): Promise<void> {
  if (!parada() || naFila) return Promise.resolve();
  return enfileira(async (minha) => {
    muda({ saudando: true });
    try {
      const [res] = await Promise.all([orOffline(abertura()), buscarNovidades()]);
      if (minha !== rodada || !res.ok) return;
      const novas = novasDesde(estado.corte);
      // O bom dia vem antes do que chegou, mesmo que outra tela já tenha buscado
      const em = novas[0] && new Date(Date.parse(novas[0].chegou) - 1).toISOString();
      await receber(res.data, minha, em);
      if (!novas.length || minha !== rodada) return;
      await dorme(ENTRE_FALAS_MS);
      const desde = estado.corte ? ` desde ${desdeQuando(new Date(estado.corte), new Date())}` : "";
      dizer({ eu: false, texto: novas.length === 1 ? `Chegou 1 novidade${desde}.` : `Chegaram ${novas.length} novidades${desde}.`, em });
    } finally {
      muda({ saudando: false });
    }
  });
}

const novasDesde = (quando: string) => estado.novidades.filter((n) => !n.fim && n.chegou > quando);
/** Quantas chegaram depois da última vez em que a conversa esteve na tela. */
export const contarNovas = (e: Pick<Estado, "novidades" | "visto">) => e.novidades.filter((n) => !n.fim && n.chegou > e.visto).length;

export const lerNovas = () => contarNovas(estado);

let busca: Promise<number> | null = null;
/** Pergunta ao servidor o que há de novo no salão. Devolve quantas entraram agora; sem rede, fica o que já estava. */
export function buscarNovidades(): Promise<number> {
  return (busca ??= orOffline(carregarNovidades())
    .then((res) => {
      if (!res.ok) return 0;
      iniciar(res.data.dono);
      const agora = new Date().toISOString();
      const lidos = new Set(readSeen());
      const novidades = juntar({ guardadas: estado.novidades, vivas: res.data.itens, agora })
        // Visto no sino antes de entrar aqui: não é novidade
        .filter((n) => n.chegou !== agora || !lidos.has(keyOf(n.aviso)))
        .map((n) => (!n.fim && lidos.has(keyOf(n.aviso)) ? { ...n, fim: "Já visto", sozinha: true } : n));
      if (JSON.stringify(novidades) !== JSON.stringify(estado.novidades)) muda({ novidades });
      return novidades.filter((n) => n.chegou === agora).length;
    })
    .finally(() => (busca = null)));
}

const mudaNovidade = (chave: string, p: Partial<Guardada>) => muda({ novidades: estado.novidades.map((n) => (n.chave === chave ? { ...n, sozinha: undefined, ...p } : n)) });
/** Resolvida na conversa: vira história aqui e some do sino. */
export function fecharNovidade(n: Guardada, fim: string) {
  mudaNovidade(n.chave, { fim });
  if (n.aviso.id.startsWith("message-")) void markClientAvisoRead(n.aviso.id.slice("message-".length)).catch(() => null);
  else writeSeen([...readSeen(), keyOf(n.aviso)]);
}
/** Desfez: volta a esperar. A mensagem já lida não volta ao sino, então só conta que foi desfeito. */
export function reabrirNovidade(n: Guardada) {
  mudaNovidade(n.chave, { fim: n.aviso.id.startsWith("message-") ? "Desfeito, voltou como estava" : undefined });
  writeSeen(readSeen().filter((k) => k !== keyOf(n.aviso)));
}
/** A conversa está na tela: o que chegou até aqui foi visto. */
export const verConversa = () => muda({ visto: new Date().toISOString() });
/** Voltou depois de um bom tempo fora: começa outra visita. */
export const novaVisita = () => muda({ corte: estado.visto });

/** O cartão foi resolvido. */
export function marcar(id: number, feito: "ok" | "nao", alvo?: string) {
  muda({ msgs: estado.msgs.map((m) => (m.id === id ? { ...m, feito, ...(alvo ? { alvo } : {}) } : m)) });
}
export const lerMemoria = () => estado.memoria;
/** Uma fala da Bubbly que o próprio aparelho sabe ("Agendado."). */
export const comentar = (texto: string, sugestoes: string[] = []) => {
  dizer({ eu: false, texto });
  muda({ sugestoes, memoria: { campos: {} } });
};

/** Ao sair da conta: some da tela e do aparelho, de todas as contas. */
export function limparConversa() {
  rodada++;
  estado = VAZIO;
  apagarConversas();
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useConversa = () => useSyncExternalStore(subscribe, () => estado, () => VAZIO);
