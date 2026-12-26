"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { seguirVidro } from "@/components/ui/seguirVidro";
import { GlassLayer } from "@/components/ui/vidro-motor";

/** Quanto o dedo anda para o lado até soltar valer a troca de tela. */
export const PASSA_PX = 110;
/** Até aqui não dá para saber se o dedo rola a página ou vai para o lado. */
const FOLGA_PX = 12;
/** Dedo parado antes de andar é o "segurar e arrastar" de um horário (`HOLD_REDUCED_MS` no AgendaDay), não esta passada. */
const PRONTO_MS = 240;
/** Encostado na borda, o gesto é do próprio iPhone (voltar e avançar). */
const BORDA_PX = 22;
/** A gota volta em 0,32 s (globals.css); depois disso ela sai da tela. */
const VOLTA_MS = 340;

const AVISO = { puxa: "Próxima tela", volta: "Próxima tela", solta: "Solte para abrir", abre: "Abrindo…" } as const;

/** O que já tem gesto próprio ou não é a página: ali o dedo continua sendo de quem está embaixo dele. */
const DE_OUTRO = "[data-passa-nao],[popover],dialog,[role=dialog],[role=slider],input,textarea,select";

/** "vai" = para o lado, seguindo para a próxima; "nao" = rolagem, volta ou gesto de outra peça; null = ainda não dá para saber. */
export function rumo(dx: number, dy: number, ms: number): "vai" | "nao" | null {
  if (Math.hypot(dx, dy) < FOLGA_PX) return ms > PRONTO_MS ? "nao" : null;
  return ms <= PRONTO_MS && dx < 0 && -dx > 1.8 * Math.abs(dy) ? "vai" : "nao";
}

/** O toque começou na página, fora de lista que rola de lado e de peça com gesto próprio. */
export function podePassar(alvo: Element, x: number): boolean {
  if (x < BORDA_PX || x > window.innerWidth - BORDA_PX) return false;
  const pagina = alvo.closest("main");
  if (!pagina || alvo.closest(DE_OUTRO)) return false;
  for (let el: Element | null = alvo; el && el !== pagina; el = el.parentElement)
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return false;
  return true;
}

/**
 * Passar para a próxima tela da barra arrastando a página de lado (ideia da Liquid Gallery, prancha 7): a gota de vidro
 * vem da direita com o nome da tela e, solta depois do limite, abre. Antes disso ela volta e nada acontece.
 * Só dedo e só no Painel; quem não arrasta tem a mesma troca na barra.
 */
export default function PassaTela({ href, nome, icone }: { href: string; nome: string; icone: ReactNode }) {
  const router = useRouter();
  const gota = useRef<HTMLDivElement>(null);
  const [fase, setFase] = useState<"" | keyof typeof AVISO>("");

  useEffect(() => {
    let toque: { id: number; x: number; y: number; t: number; indo: boolean } | null = null;
    let andou = 0;
    // A rolagem continua do navegador; só o movimento de lado chega aqui (globals.css)
    document.documentElement.dataset.passa = "";

    const mostra = (px: number) => {
      andou = px;
      gota.current?.style.setProperty("--passa", String(Math.max(0, px / PASSA_PX)));
      seguirVidro(gota.current);
    };
    let volta: ReturnType<typeof setTimeout> | undefined;
    const larga = () => {
      const foi = toque?.indo;
      toque = null;
      if (!foi) return;
      mostra(0);
      setFase("volta");
      volta = setTimeout(() => setFase(""), VOLTA_MS);
    };
    const desce = (e: PointerEvent) => {
      if (toque) return larga(); // segundo dedo: é zoom
      if (e.pointerType !== "touch" || !(e.target instanceof Element) || !podePassar(e.target, e.clientX)) return;
      toque = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, indo: false };
    };
    const anda = (e: PointerEvent) => {
      if (!toque || e.pointerId !== toque.id) return;
      const dx = e.clientX - toque.x;
      if (!toque.indo) {
        const r = rumo(dx, e.clientY - toque.y, e.timeStamp - toque.t);
        if (r === "nao") toque = null;
        if (r !== "vai" || !toque) return;
        toque.indo = true;
        clearTimeout(volta);
        gota.current?.style.setProperty("--passa-y", `${e.clientY}px`);
      }
      const antes = andou >= PASSA_PX;
      mostra(-dx);
      const agora = andou >= PASSA_PX;
      if (agora && !antes) navigator.vibrate?.(8);
      setFase(agora ? "solta" : "puxa");
    };
    const sobe = (e: PointerEvent) => {
      if (!toque || e.pointerId !== toque.id) return;
      const abre = toque.indo && andou >= PASSA_PX;
      // Ao abrir, a gota fica até a tela nova chegar
      if (abre) {
        toque = null;
        setFase("abre");
        router.push(href);
      } else larga();
    };
    const cancela = (e: PointerEvent) => {
      if (toque && e.pointerId === toque.id) larga();
    };

    document.addEventListener("pointerdown", desce);
    document.addEventListener("pointermove", anda);
    document.addEventListener("pointerup", sobe);
    document.addEventListener("pointercancel", cancela);
    return () => {
      clearTimeout(volta);
      delete document.documentElement.dataset.passa;
      document.removeEventListener("pointerdown", desce);
      document.removeEventListener("pointermove", anda);
      document.removeEventListener("pointerup", sobe);
      document.removeEventListener("pointercancel", cancela);
    };
  }, [href, router]);

  return (
    <div
      ref={gota}
      className="passa-gota"
      data-fase={fase || undefined}
      data-glass-host={fase ? "" : undefined}
      aria-hidden="true"
    >
      {/* Mais tinta que um botão: o nome passa por cima dos textos da página */}
      {fase ? <GlassLayer swell={false} pull={false} tint={0.82} blur={6} /> : null}
      <span className="passa-icone">{icone}</span>
      <span className="passa-texto">
        <small>{AVISO[fase || "puxa"]}</small>
        <b>{nome}</b>
      </span>
    </div>
  );
}
