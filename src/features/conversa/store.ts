"use client";

import { useSyncExternalStore } from "react";
import { calar, falar, pensar } from "@/features/duet/mascote";
import { messageFor } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { apagarConversas, CHAVE_CONVERSA } from "./guardado";
import { abertura, conversar } from "./actions";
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
type Estado = { dono: string | null; msgs: Msg[]; pensando: boolean; sugestoes: string[]; memoria: Memoria };

const MAX = 80;
const DIAS_MS = 7 * 86_400_000;
/** Parado por mais que isso, o assunto esfriou: começa outro. */
const ASSUNTO_MS = 30 * 60_000;
export const ENTRE_FALAS_MS = 420;

const VAZIO: Estado = { dono: null, msgs: [], pensando: false, sugestoes: [], memoria: { campos: {} } };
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
  if (estado.dono && (p.msgs || p.sugestoes || p.memoria)) {
    const { dono, msgs, sugestoes, memoria } = estado;
    try {
      localStorage.setItem(chave(dono), JSON.stringify({ msgs: msgs.slice(-MAX), sugestoes, memoria }));
    } catch {} // sem espaço ou bloqueado: vale só enquanto o app está aberto
  }
  listeners.forEach((l) => l());
}

function lerGuardada(dono: string): Pick<Estado, "msgs" | "sugestoes" | "memoria"> {
  try {
    const g = JSON.parse(localStorage.getItem(chave(dono)) ?? "null") as Partial<Estado> | null;
    const msgs = (Array.isArray(g?.msgs) ? g.msgs : []).filter((m) => typeof m?.texto === "string" && Date.now() - Date.parse(m.em) < DIAS_MS).slice(-MAX);
    return { msgs, sugestoes: g?.sugestoes ?? [], memoria: g?.memoria?.campos ? g.memoria : { campos: {} } };
  } catch {
    return { msgs: [], sugestoes: [], memoria: { campos: {} } };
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
  estado = { ...VAZIO, dono, ...g };
  if (parada()) estado.memoria = { campos: {} };
  listeners.forEach((l) => l());
}

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));
const dizer = (m: Omit<Msg, "id" | "em">) => {
  // Cartão novo do mesmo tipo toma o lugar do que ainda esperava resposta: um toque atrasado não grava o pedido antigo
  const msgs = m.cartao ? estado.msgs.map((v) => (v.cartao?.k === m.cartao!.k && !v.feito ? { ...v, feito: "velho" as const } : v)) : estado.msgs;
  muda({ msgs: [...msgs, { id: novoId(), em: new Date().toISOString(), ...m }] });
};

/** As falas chegam uma de cada vez, como quem digita; o cartão vem com a última. */
async function receber(r: Resposta, minha: number) {
  falar({ mood: r.cara.mood, objeto: r.cara.objeto, texto: r.cara.fala });
  for (const [i, texto] of r.falas.entries()) {
    if (i) await dorme(ENTRE_FALAS_MS);
    if (minha !== rodada) return;
    dizer({ eu: false, texto, ...(i === r.falas.length - 1 && r.cartao ? { cartao: r.cartao } : {}) });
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
    const res = await orOffline(abertura());
    if (minha === rodada && res.ok) await receber(res.data, minha);
  });
}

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
