"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { Campo } from "@/features/duet/Campo";
import { useMascote } from "@/features/duet/mascote";
import { usePedido } from "@/features/duet/pedido";
import type { Role } from "@/features/team/permissions";
import { formatTime, todayStr } from "@/lib/dates";
import { useIsWide } from "@/lib/use-media";
import { CartaoDaConversa } from "./cartoes";
import { dizDia } from "./dias";
import { cumprimentar, enviar, iniciar, tentarDeNovo, useConversa, type Msg } from "./store";
import "./conversa.css";

/** O último envio da barra já respondido: voltar à tela não repete o pedido. */
let atendido = 0;
const FIM_PX = 160;

/** A conversa com a Bubbly. No celular o campo é o da barra; no tablet e no desktop ele mora aqui. */
export function Conversa({ dono, role }: { dono: string; role: Role }) {
  const { msgs, pensando, sugestoes } = useConversa();
  const pedido = usePedido();
  const largo = useIsWide();
  const fim = useRef<HTMLDivElement>(null);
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

  const aoFim = useCallback((suave: boolean) => {
    const reduz = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: suave && !reduz ? "smooth" : "auto" });
  }, []);
  const visto = useRef(0);
  const ultima = msgs.at(-1);
  useLayoutEffect(() => {
    const abriu = visto.current === 0;
    visto.current = msgs.length;
    if (!msgs.length) return;
    // Lendo o que ficou para trás: fala nova não puxa a tela, a não ser a da própria pessoa
    const resta = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
    if (abriu || ultima?.eu || resta < window.innerHeight * 0.6 + FIM_PX) aoFim(!abriu);
  }, [msgs.length, ultima?.eu, pensando, sugestoes.length, aoFim]);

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

  const hoje = todayStr();
  return (
    <div className="conversa">
      {largo ? <Alto /> : null}
      <div role="log" aria-live="polite" aria-label="Conversa com a Bubbly" className="conv-msgs">
        {msgs.map((m, i) => {
          const dia = todayStr(new Date(m.em));
          const antes = msgs[i - 1];
          const virou = !antes || todayStr(new Date(antes.em)) !== dia;
          return (
            <Falada key={m.id} m={m} nova={antigas !== null && Date.parse(m.em) >= antigas} quando={virou ? `${dizDia(dia, hoje).dia}, ${formatTime(new Date(m.em))}` : null} />
          );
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
      <div ref={fim} />
      {largo ? (
        <div className="conv-pe">
          <Campo role={role} />
        </div>
      ) : null}
    </div>
  );
}

function Falada({ m, nova, quando }: { m: Msg; nova: boolean; quando: string | null }) {
  return (
    <>
      {quando ? <p className="conv-dia">{quando}</p> : null}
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
