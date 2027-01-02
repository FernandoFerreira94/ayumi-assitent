"use client";

// A aba laranja e a gaveta dela. Só a conta com a chave baixa este arquivo (React.lazy na Barra).
import { useCallback, useEffect, useRef, useState } from "react";
import { Aba, Abas } from "@/components/ui/Abas";
import { Botao } from "@/components/ui/Botao";
import { GlassFill, useSurfaceGlass } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { PendenciasLista } from "@/features/appointments/PendenciasLista";
import { DrawerGlass } from "@/features/dashboard/drawer-glass";
import { ProximosCorpo } from "@/features/dashboard/ProximosCorpo";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { carregarGaveta, type DadosDaGaveta } from "./gaveta-dados";
import { falar } from "./mascote";

type Vista = "pendencias" | "proximos";

/** Puxar a aba mais que isso para a esquerda abre; a gaveta para a direita mais que isso fecha. */
const ABRE_PX = 40;
const FECHA_PX = 60;
/** Fim do deslize de saída (.next-drawer): só então o vidro é desmontado. */
const SAIDA_MS = 500;
/** Onde a pessoa deixou a aba, em px a partir do lugar dela. */
const LUGAR = "bubbly-duet-aba";

function lerLugar() {
  try {
    return Number(localStorage.getItem(LUGAR)) || 0;
  } catch {
    return 0;
  }
}

export default function Gaveta({ pendencias }: { pendencias: number }) {
  const ref = useRef<HTMLDialogElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  useCloseOnHide(ref);
  const [aba, setAba] = useState<Vista>("pendencias");
  const [dia, setDia] = useState(0);
  const [dados, setDados] = useState<DadosDaGaveta | null>(null);
  const [erro, setErro] = useState<ErrorCode | null>(null);
  const [naTela, setNaTela] = useState(false);
  const [y, setY] = useState(lerLugar);
  const saindo = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(saindo.current), []);
  const vidro = useSurfaceGlass() && naTela;
  const vez = useRef(0);

  const buscar = useCallback(async () => {
    const minha = ++vez.current;
    setErro(null);
    const r = await orOffline(carregarGaveta());
    // Só a busca mais nova vale
    if (minha !== vez.current) return;
    if (r.ok) setDados(r.data);
    else setErro(r.code);
  }, []);

  const mostrar = (a: Vista) => {
    setAba(a);
    setDia(0);
    if (corpo.current) corpo.current.scrollTop = 0;
  };
  const abrir = () => {
    if (ref.current?.open) return;
    mostrar(pendencias > 0 ? "pendencias" : "proximos");
    clearTimeout(saindo.current);
    setNaTela(true);
    ref.current?.showModal();
    void buscar();
  };
  const fechar = () => ref.current?.close();

  // Resolveu a última: a Bubbly comemora e a aba murcha (o CSS muda pelo data-pend)
  const antes = useRef(pendencias);
  useEffect(() => {
    if (antes.current > 0 && pendencias === 0) falar({ mood: "orgulho", texto: "Tudo em dia!" });
    antes.current = pendencias;
  }, [pendencias]);

  // A aba: para a esquerda abre, para cima e para baixo muda de lugar
  const gesto = useRef<{ x: number; y: number; de: number; movendo: boolean } | null>(null);
  const arrastou = useRef(false);
  const limite = (v: number) => {
    const h = window.innerHeight;
    return Math.round(Math.min(Math.max(v, -h * 0.08), h * 0.34));
  };
  const soltar = () => {
    if (gesto.current?.movendo) {
      try {
        localStorage.setItem(LUGAR, String(y));
      } catch {}
    }
    gesto.current = null;
  };

  const puxa = useRef<{ x: number; y: number } | null>(null);
  const segue = (dx: number) => {
    if (ref.current) ref.current.style.translate = dx > 0 ? `${dx}px 0` : "";
  };
  const larga = (x: number) => {
    if (!puxa.current) return;
    const dx = x - puxa.current.x;
    puxa.current = null;
    segue(0);
    if (dx > FECHA_PX) fechar();
  };

  const numero = pendencias > 9 ? "9+" : pendencias;
  return (
    <>
      <button
        type="button"
        data-ajuda=""
        className="duet-alca"
        data-pend={pendencias > 0 || undefined}
        style={{ "--ay": `${y}px` } as React.CSSProperties}
        aria-haspopup="dialog"
        aria-label={pendencias ? `Abrir pendências (${pendencias})` : "Abrir próximos de hoje, nada pendente"}
        onClick={() => {
          if (arrastou.current) arrastou.current = false;
          else abrir();
        }}
        onPointerDown={(e) => {
          arrastou.current = false;
          gesto.current = { x: e.clientX, y: e.clientY, de: y, movendo: false };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const g = gesto.current;
          if (!g) return;
          const dx = e.clientX - g.x;
          const dy = e.clientY - g.y;
          if (!g.movendo && dx < -ABRE_PX && Math.abs(dx) > Math.abs(dy)) {
            gesto.current = null;
            arrastou.current = true;
            abrir();
          } else if (g.movendo || (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx))) {
            g.movendo = true;
            arrastou.current = true;
            setY(limite(g.de + dy));
          }
        }}
        onPointerUp={soltar}
        onPointerCancel={soltar}
      >
        {pendencias ? <b key={numero}>{numero}</b> : null}
      </button>

      <dialog
        ref={ref}
        aria-label="Pendências e próximos"
        className="next-drawer duet-gaveta"
        onClick={(e) => {
          if (e.target === e.currentTarget) fechar();
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") puxa.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (puxa.current) segue(e.clientX - puxa.current.x);
        }}
        onPointerUp={(e) => larga(e.clientX)}
        onPointerCancel={() => larga(puxa.current?.x ?? 0)}
        onClose={() => {
          saindo.current = setTimeout(() => setNaTela(false), SAIDA_MS);
        }}
      >
        <DrawerGlass value={vidro}>
          <header className="next-head">
            <h2>{aba === "pendencias" ? "Pendências" : "Próximos"}</h2>
            <button
              type="button"
              aria-label="Fechar"
              onClick={fechar}
              data-glass-host={vidro || undefined}
              className={vidro ? "next-x is-vidro" : "btn-glass next-x"}
            >
              {vidro ? <GlassFill kind="clear" /> : null}
              <Icon name="close" size={18} />
            </button>
          </header>
          <div ref={corpo} className="next-drawer-body">
            <Abas papel="tablist" label="O que ver" value={aba} antes="grid grid-cols-2 gap-1 rounded-3xl bg-soft p-1" className="grid grid-cols-2">
              {(["pendencias", "proximos"] as const).map((v) => (
                <Aba
                  key={v}
                  type="button"
                  role="tab"
                  data-ajuda=""
                  on={aba === v}
                  aria-selected={aba === v}
                  antes={`min-h-11 rounded-full text-[15px] font-bold ${aba === v ? "bg-surface text-primary-text shadow-sm" : "text-muted"}`}
                  className="min-h-11 text-[15px] font-bold"
                  onClick={() => mostrar(v)}
                >
                  {v === "pendencias" ? (pendencias ? `Pendências · ${pendencias}` : "Pendências") : "Próximos"}
                </Aba>
              ))}
            </Abas>
            {erro ? (
              <div role="alert" className="grid gap-3 rounded-2xl bg-fail-bg p-4 text-base font-semibold text-fail">
                {messageFor(erro)}
                <Botao type="button" data-ajuda="" onClick={() => void buscar()} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
                  Tentar de novo
                </Botao>
              </div>
            ) : !dados ? (
              <div className="grid gap-3" aria-busy="true" aria-label="Carregando">
                <div className="skel h-28 rounded-2xl" />
                <div className="skel h-28 rounded-2xl" />
              </div>
            ) : aba === "proximos" ? (
              <ProximosCorpo data={dados.proximos} isToday glass={vidro} tab={dia} show={setDia} close={fechar} />
            ) : (
              // As folhas dos cartões vão para o body e ficariam por baixo da gaveta modal: toda ação a fecha antes
              <div
                onClick={(e) => {
                  const alvo = (e.target as Element).closest("button, a");
                  if (alvo && !alvo.closest("[data-keep-open]")) fechar();
                }}
              >
                <PendenciasLista {...dados.pendencias} />
              </div>
            )}
          </div>
        </DrawerGlass>
      </dialog>
    </>
  );
}
