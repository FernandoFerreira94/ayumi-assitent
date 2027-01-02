"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { Campo } from "@/features/duet/Campo";
import { useMascote } from "@/features/duet/mascote";
import { usePedido } from "@/features/duet/pedido";
import type { Role } from "@/features/team/permissions";
import { useIsWide } from "@/lib/use-media";
import { CartaoDaConversa } from "./cartoes";
import { montarLinha } from "./linha";
import { Novidade, useNovidades } from "./Novidade";
import { cumprimentar, enviar, iniciar, tentarDeNovo, useConversa, verConversa, type Msg } from "./store";
import "./conversa.css";

/** O último envio da barra já respondido: voltar à tela não repete o pedido. */
let atendido = 0;
const FIM_PX = 160;

/** A conversa com a Bubbly. No celular o campo é o da barra; no tablet e no desktop ele mora aqui. */
export function Conversa({ dono, role }: { dono: string; role: Role }) {
  const { msgs, pensando, sugestoes, novidades, corte, saudando } = useConversa();
  const { cartao, folhas } = useNovidades(novidades);
  const [tudo, setTudo] = useState(false);
  const pedido = usePedido();
  const largo = useIsWide();
  /** O que já estava aqui não repete a animação de chegada */
  const [antigas, setAntigas] = useState<number | null>(null);

  useEffect(() => {
    iniciar(dono);
    void Promise.resolve().then(() => setAntigas(Date.now()));
  }, [dono]);
  useEffect(() => {
    // Veio pelo campo de outra tela: responde o pedido; senão, cumprimenta se a conversa estava parada
    if (pedido && pedido.n > atendido) {
      atendido = pedido.n;
      void enviar(pedido.texto);
    } else void cumprimentar();
  }, [pedido]);

  // Com a conversa na tela, tudo o que chegou foi visto
  useEffect(() => {
    if (saudando) return;
    const ver = () => document.visibilityState === "visible" && verConversa();
    ver();
    document.addEventListener("visibilitychange", ver);
    return () => document.removeEventListener("visibilitychange", ver);
  }, [novidades.length, msgs.length, saudando, dono]);

  // Dando bom dia, o que acabou de chegar espera a vez
  const naLinha = saudando ? novidades.filter((n) => n.chegou <= corte) : novidades;
  const linha = montarLinha({ msgs, novidades: naLinha, corte, agora: new Date(), tudo });
  const total = msgs.length + naLinha.length;

  const aoFim = useCallback((suave: boolean) => {
    const reduz = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: suave && !reduz ? "smooth" : "auto" });
  }, []);
  const visto = useRef(0);
  const ultima = msgs.at(-1);
  useLayoutEffect(() => {
    const abriu = visto.current === 0;
    visto.current = total;
    if (!total) return;
    // Lendo o que ficou para trás: fala nova não puxa a tela, a não ser a da própria pessoa
    const resta = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
    if (abriu || ultima?.eu || resta < window.innerHeight * 0.6 + FIM_PX) aoFim(!abriu);
  }, [total, ultima?.eu, pensando, sugestoes.length, aoFim]);

  // O teclado sobe o campo: as últimas falas sobem junto
  useEffect(() => {
    const focou = (e: FocusEvent) => {
      if (!(e.target as HTMLElement).closest?.(".duet-campo")) return;
      setTimeout(() => aoFim(true), 60);
      setTimeout(() => aoFim(true), 380);
    };
    document.addEventListener("focusin", focou);
    return () => document.removeEventListener("focusin", focou);
  }, [aoFim]);

  return (
    <div className="conversa">
      {largo ? <Alto /> : null}
      <div role="log" aria-live="polite" aria-label="Conversa com a Bubbly" className="conv-msgs">
        {linha.map((i) => {
          if (i.t === "dia") return <p key={i.chave} className="conv-dia">{i.rotulo}</p>;
          if (i.t === "novo")
            return (
              <p key={i.chave} className="conv-novo">
                <span>{i.n === 1 ? "Novo" : `Novo · ${i.n}`}</span>
              </p>
            );
          if (i.t === "mais")
            return (
              <button key={i.chave} type="button" data-ajuda="" className="conv-bt conv-ver-mais" onClick={() => setTudo(true)}>
                Ver mais {i.n}
              </button>
            );
          if (i.t === "novidade") return <Novidade key={i.chave} n={i.n}>{cartao(i.n)}</Novidade>;
          return <Falada key={i.chave} m={i.msg} nova={antigas !== null && i.msg.id >= antigas} />;
        })}
        {pensando ? (
          <div className="conv-m conv-ent">
            <p className="duet-pontos conv-pontos">
              <span className="sr-only">Escrevendo</span>
              <i />
              <i />
              <i />
            </p>
          </div>
        ) : null}
      </div>
      {!pensando && sugestoes.length ? (
        <div className="conv-dicas" role="group" aria-label="Sugestões">
          {sugestoes.map((s) => (
            <button key={s} type="button" data-ajuda="" className="duet-dica" onClick={() => void enviar(s)}>
              {s}
            </button>
          ))}
        </div>
      ) : null}
      {folhas}
      {largo ? (
        <div className="conv-pe">
          <Campo role={role} />
        </div>
      ) : null}
    </div>
  );
}

function Falada({ m, nova }: { m: Msg; nova: boolean }) {
  return (
    <>
      <div className={`conv-m ${m.eu ? "conv-eu" : ""} ${nova ? "conv-ent" : ""}`} data-cartao={m.cartao ? "" : undefined}>
        <p>
          <span className="sr-only">{m.eu ? "Você: " : "Bubbly: "}</span>
          {m.texto}
        </p>
        {m.falhou ? (
          <button type="button" className="conv-bt" onClick={() => tentarDeNovo(m.id)}>
            Tentar de novo
          </button>
        ) : null}
        {m.cartao ? (
          <div className="conv-card">
            <CartaoDaConversa m={m} />
          </div>
        ) : null}
      </div>
    </>
  );
}

/** Tablet e desktop não têm o topo com o mascote: ele reage no alto da coluna. */
function Alto() {
  const { fala, pensando } = useMascote();
  return (
    <div className="conv-alto" aria-hidden="true">
      <Mascot size={88} mood={pensando ? "thinking" : fala.mood} objeto={pensando ? undefined : fala.objeto} idle />
    </div>
  );
}
