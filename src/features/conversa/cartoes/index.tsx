"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { Icon, IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { initials } from "@/components/nav/AppMenu";
import { avatarColor } from "@/features/notifications/core";
import { openRecentActions } from "@/features/recent-actions/RecentActionsHost";
import { formatBRL, todayStr } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { maskPhone } from "@/lib/phone";
import { dizDia, duracao } from "../dias";
import { gravar, type CartaoQueGrava } from "../gravar";
import { comentar, enviar, lerMemoria, marcar, type Msg } from "../store";
import type { Cartao } from "../tipos";

type Props<K extends Cartao["k"]> = { c: Extract<Cartao, { k: K }>; m: Msg };

function Cabeca({ icone, tint, titulo, detalhe }: { icone: IconName; tint: Tint; titulo: string; detalhe?: string }) {
  return (
    <div className="conv-cab">
      <IconTile name={icone} tint={tint} />
      <div className="min-w-0">
        <b>{titulo}</b>
        {detalhe ? <small>{detalhe}</small> : null}
      </div>
    </div>
  );
}
function Pessoa({ id, nome }: { id: string; nome: string }) {
  const cor = avatarColor(id);
  return (
    <span aria-hidden="true" className="conv-avatar" style={{ background: `var(--svc-${cor}-soft)`, color: `var(--svc-${cor}-ink)` }}>
      {initials(nome)}
    </span>
  );
}

const FEITO = { agendar: "Agendado", despesa: "Despesa lançada", novo_cliente: "Cliente na lista" } as const;
const BOTAO = { agendar: "Confirmar", despesa: "Lançar despesa", novo_cliente: "Cadastrar" } as const;
const INDO = { agendar: "Agendando…", despesa: "Lançando…", novo_cliente: "Cadastrando…" } as const;

/** Confirmar ou deixar. O que grava é a mesma ação da folha; o resultado fica no próprio cartão. */
function Confirma({ c, m }: { c: CartaoQueGrava; m: Msg }) {
  const router = useRouter();
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState<ErrorCode | null>(null);
  /** O segundo toque chega antes de a tela desabilitar o botão */
  const trava = useRef(false);

  async function confirmar() {
    if (trava.current) return;
    trava.current = true;
    setIndo(true);
    setErro(null);
    const r = await gravar(c);
    setIndo(false);
    trava.current = false;
    if (!r.ok) return setErro(r.code);
    marcar(m.id, "ok", r.data.id);
    router.refresh();
    const mem = lerMemoria();
    if (c.k === "novo_cliente" && r.data.id && mem.intencao === "agendar" && mem.falta === "cliente") void enviar(c.nome, { id: r.data.id, nome: c.nome });
    else if (c.k === "agendar") comentar(r.data.avisou ? "Marcado! Já mandei a mensagem no WhatsApp." : "Marcado! Está na sua agenda.", ["Como está meu dia?"]);
    else if (c.k === "despesa") comentar("Lancei no Financeiro.", ["Quanto entrou este mês?"]);
    else comentar(`Pronto, ${c.nome.split(" ")[0]} está na sua lista.`, [`Marcar ${c.nome}`]);
  }

  if (m.feito === "ok")
    return (
      <div className="conv-bts">
        <span className="conv-feito" role="status">
          <Icon name="check" size={18} />
          {FEITO[c.k]}
        </span>
        {c.k === "agendar" ? (
          <button type="button" data-ajuda="" className="conv-bt" onClick={() => openRecentActions()}>
            Desfazer
          </button>
        ) : null}
        <Link className="conv-bt" href={c.k === "agendar" ? `/calendario?d=${c.dia}&a=${m.alvo ?? ""}` : c.k === "despesa" ? "/financeiro" : `/clientes?c=${m.alvo ?? ""}`}>
          Ver
        </Link>
      </div>
    );
  if (m.feito) return <p className="conv-nota">{m.feito === "nao" ? "Não gravei." : "Trocado pelo mais novo."}</p>;
  return (
    <>
      {erro ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          {messageFor(erro)}
        </p>
      ) : null}
      <div className="conv-bts">
        <Botao type="button" data-ajuda="" className="btn-tint flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full px-4 font-bold disabled:opacity-60" disabled={indo} aria-busy={indo} onClick={() => void confirmar()}>
          <Icon name="check" size={18} />
          {indo ? INDO[c.k] : BOTAO[c.k]}
        </Botao>
        <button
          type="button"
          className="conv-bt"
          disabled={indo}
          onClick={() => {
            marcar(m.id, "nao");
            comentar("Tudo bem, deixei como estava.", ["Como está meu dia?"]);
          }}
        >
          Agora não
        </button>
      </div>
    </>
  );
}

function Agendar({ c, m }: Props<"agendar">) {
  const d = dizDia(c.dia, todayStr());
  return (
    <>
      <div className="conv-cab">
        <Pessoa id={c.clienteId} nome={c.cliente} />
        <div className="min-w-0">
          <b>{c.cliente}</b>
          <small>{c.servicos.map((s) => s.nome).join(" + ")}</small>
        </div>
      </div>
      <p className="conv-grande">
        {d.dia}, {c.hora}
      </p>
      <p className="conv-linha">
        <span>
          {duracao(c.minutos)}
          {c.profissional ? ` com ${c.profissional}` : ""}
        </span>
        <b>{formatBRL(c.centavos)}</b>
      </p>
      {c.avisa && !m.feito ? <p className="conv-nota">Ao confirmar, a mensagem de agendamento segue as suas regras de envio.</p> : null}
      <Confirma c={c} m={m} />
    </>
  );
}

function Despesa({ c, m }: Props<"despesa">) {
  return (
    <>
      <Cabeca icone="arrowDown" tint="red" titulo={c.descricao} detalhe={`${c.categoria.nome}, ${dizDia(c.dia, todayStr()).diaMin}`} />
      <p className="conv-grande">{formatBRL(c.centavos)}</p>
      <Confirma c={c} m={m} />
    </>
  );
}

function NovoCliente({ c, m }: Props<"novo_cliente">) {
  const [nome, setNome] = useState(c.nome);
  const [telefone, setTelefone] = useState(c.telefone);
  const parado = !!m.feito;
  return (
    <>
      <Cabeca icone="user" tint="blue" titulo="Novo cliente" />
      <label className="conv-campo">
        Nome
        <input value={nome} disabled={parado} maxLength={80} autoComplete="off" onChange={(e) => setNome(e.target.value)} />
      </label>
      <label className="conv-campo">
        WhatsApp (opcional)
        <input value={telefone} disabled={parado} inputMode="tel" autoComplete="off" placeholder="(11) 99999-9999" onChange={(e) => setTelefone(e.target.value.startsWith("+") ? e.target.value : maskPhone(e.target.value))} />
      </label>
      <Confirma c={{ ...c, nome: nome.trim(), telefone }} m={m} />
    </>
  );
}

function Agenda({ c }: Props<"agenda">) {
  return (
    <ul className="conv-lista">
      {c.itens.map((i) => (
        <li key={i.id}>
          <Link href={i.href}>
            <b className="conv-hora">{i.hora}</b>
            <span className="min-w-0 flex-1">
              <b>{i.cliente}</b>
              <small>{i.servico}</small>
            </span>
            {i.aviso ? <em>{i.aviso}</em> : <Icon name="chevronRight" size={18} />}
          </Link>
        </li>
      ))}
      {c.mais ? (
        <li>
          <Link href={`/calendario?d=${c.dia}`} className="conv-mais">
            Ver mais {c.mais}
          </Link>
        </li>
      ) : null}
    </ul>
  );
}

function Livres({ c, m }: Props<"livres">) {
  return (
    <div className="conv-horas">
      {c.itens.map((i) => (
        <button key={i.hora} type="button" data-ajuda="" className="conv-bt" disabled={!!m.feito} onClick={() => void enviar(i.manda)}>
          {i.hora}
        </button>
      ))}
    </div>
  );
}

function Valor({ c }: Props<"valor">) {
  return (
    <>
      <Cabeca icone="coins" tint="green" titulo={c.rotulo} />
      <p className="conv-grande">{formatBRL(c.centavos)}</p>
      {c.linhas.map((l) => (
        <p key={l.rotulo} className="conv-linha">
          <span>{l.rotulo}</span>
          <b>{formatBRL(l.centavos)}</b>
        </p>
      ))}
      {c.href ? (
        <Link href={c.href} className="conv-bt">
          Abrir o Financeiro
        </Link>
      ) : null}
    </>
  );
}

function Clientes({ c, m }: Props<"clientes">) {
  const corpo = (i: (typeof c.itens)[number]) => (
    <>
      <Pessoa id={i.id} nome={i.nome} />
      <span className="min-w-0 flex-1">
        <b>{i.nome}</b>
        <small>{i.detalhe}</small>
      </span>
      <Icon name="chevronRight" size={18} />
    </>
  );
  return (
    <ul className="conv-lista">
      {c.itens.map((i) => (
        <li key={i.id + i.detalhe}>
          {c.ao === "escolher" ? (
            <button type="button" data-ajuda="" disabled={!!m.feito} onClick={() => void enviar(i.nome, { id: i.id, nome: i.nome })}>
              {corpo(i)}
            </button>
          ) : (
            <Link href={`/clientes?c=${i.id}`}>{corpo(i)}</Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function Horario({ c }: Props<"horario">) {
  return (
    <>
      <Cabeca icone="calendar" tint="lavender" titulo={c.cliente} detalhe={c.servico} />
      <p className="conv-grande conv-quando">{c.quando}</p>
      <Link href={c.href} className="conv-bt">
        {c.acao === "remarcar" ? "Abrir para remarcar" : "Abrir para cancelar"}
      </Link>
    </>
  );
}

function Pendencias({ c }: Props<"pendencias">) {
  return (
    <ul className="conv-lista">
      {c.itens.map((i) => (
        <li key={i.titulo}>
          <Link href={i.href}>
            <b className="conv-hora">{i.n}</b>
            <span className="flex-1 font-bold">{i.titulo}</span>
            <Icon name="chevronRight" size={18} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** O cartão da resposta. Os que gravam só gravam no toque da pessoa. */
export function CartaoDaConversa({ m }: { m: Msg }) {
  const c = m.cartao!;
  switch (c.k) {
    case "agenda": return <Agenda c={c} m={m} />;
    case "livres": return <Livres c={c} m={m} />;
    case "valor": return <Valor c={c} m={m} />;
    case "clientes": return <Clientes c={c} m={m} />;
    case "agendar": return <Agendar c={c} m={m} />;
    case "despesa": return <Despesa c={c} m={m} />;
    case "novo_cliente": return <NovoCliente c={c} m={m} />;
    case "horario": return <Horario c={c} m={m} />;
    case "pendencias": return <Pendencias c={c} m={m} />;
    case "desfazer":
      return (
        <>
          <Cabeca icone="undo" tint="lavender" titulo={c.titulo} detalhe={c.quando} />
          <button type="button" data-ajuda="" className="conv-bt" onClick={() => openRecentActions()}>
            Ver e desfazer
          </button>
        </>
      );
    case "abrir":
      return (
        <Link href={c.href} className="conv-abrir">
          <b>{c.titulo}</b>
          <Icon name="arrowRight" size={20} />
        </Link>
      );
  }
}
