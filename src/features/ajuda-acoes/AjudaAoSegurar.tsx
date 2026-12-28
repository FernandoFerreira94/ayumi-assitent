"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Botao } from "@/components/ui/Botao";
import { IconTile } from "@/components/ui/Icon";
import { useDespedida } from "@/components/ui/despedida";
import { VidroDialogo } from "@/components/ui/Pergunta";
import { haptic } from "@/features/native/haptics";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { acharAjuda, acharBotao } from "./achar";
import type { Ajuda } from "./tipos";

const SEGURAR_MS = 500;
/** Mexeu mais que isto, a pessoa está rolando, deslizando ou arrastando. */
const FOLGA_PX = 10;
/** O clique que o navegador solta ao levantar o dedo chega logo depois do `pointerup`. */
const CLIQUE_MS = 400;

/** Segurar um botão de ação explica o que ela faz, sem executar. Um ouvinte só para o app inteiro. */
export function AjudaAoSegurar() {
  const [aberta, setAberta] = useState<{ ajuda: Ajuda; onde: Element } | null>(null);

  useEffect(() => {
    let espera: { id: number; x: number; y: number; desde: number; timer: ReturnType<typeof setTimeout>; abre: () => void } | null = null;
    let engole = false;
    let solta: ReturnType<typeof setTimeout> | undefined;

    const cancela = () => {
      if (espera) clearTimeout(espera.timer);
      espera = null;
    };
    const desce = (e: PointerEvent) => {
      clearTimeout(solta);
      engole = false;
      // Segundo dedo (pinça) também cancela
      const livre = !espera;
      cancela();
      if (!livre || e.button !== 0) return;
      const botao = acharBotao(e.target);
      const achada = botao && acharAjuda(botao);
      if (!achada) return;
      const abre = () => {
        cancela();
        if (!botao.isConnected) return;
        engole = true;
        haptic("light");
        setAberta({ ajuda: achada, onde: casa(botao) });
      };
      espera = { id: e.pointerId, x: e.clientX, y: e.clientY, desde: e.timeStamp, timer: setTimeout(abre, SEGURAR_MS), abre };
    };
    const mexe = (e: PointerEvent) => {
      if (espera?.id === e.pointerId && Math.hypot(e.clientX - espera.x, e.clientY - espera.y) > FOLGA_PX) cancela();
    };
    const sobe = (e: PointerEvent) => {
      // Aparelho ocupado desenhando entrega o soltar antes do relógio: vale o tempo que o dedo ficou
      if (e.type === "pointerup" && espera?.id === e.pointerId && e.timeStamp - espera.desde >= SEGURAR_MS) espera.abre();
      cancela();
      if (engole) solta = setTimeout(() => (engole = false), CLIQUE_MS);
    };
    // Soltar o dedo depois de abrir não faz a ação nem fecha o diálogo
    const clica = (e: MouseEvent) => {
      if (!engole) return;
      engole = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    // O toque longo do Android abriria o menu do link por cima
    const menu = (e: Event) => {
      if (espera || engole) e.preventDefault();
    };
    const tecla = (e: KeyboardEvent) => {
      engole = false;
      if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
      const botao = acharBotao(e.target);
      const achada = botao && acharAjuda(botao);
      if (!achada) return;
      e.preventDefault();
      setAberta({ ajuda: achada, onde: casa(botao) });
    };

    // Em `window` e na captura: antes de a folha ou o botão tratarem o gesto
    const o = { capture: true };
    window.addEventListener("pointerdown", desce, o);
    window.addEventListener("pointermove", mexe, o);
    window.addEventListener("pointerup", sobe, o);
    window.addEventListener("pointercancel", sobe, o);
    window.addEventListener("scroll", cancela, o);
    window.addEventListener("click", clica, o);
    window.addEventListener("contextmenu", menu, o);
    window.addEventListener("keydown", tecla, o);
    return () => {
      cancela();
      clearTimeout(solta);
      window.removeEventListener("pointerdown", desce, o);
      window.removeEventListener("pointermove", mexe, o);
      window.removeEventListener("pointerup", sobe, o);
      window.removeEventListener("pointercancel", sobe, o);
      window.removeEventListener("scroll", cancela, o);
      window.removeEventListener("click", clica, o);
      window.removeEventListener("contextmenu", menu, o);
      window.removeEventListener("keydown", tecla, o);
    };
  }, []);

  return aberta ? createPortal(<Explica ajuda={aberta.ajuda} onClose={() => setAberta(null)} />, aberta.onde) : null;
}

/**
 * Dentro da folha ou do diálogo do botão: para eles, tocar na explicação continua sendo "dentro" e não os fecha.
 * A explicação vai para a camada de cima do navegador de qualquer jeito.
 */
const casa = (botao: Element) => botao.closest('dialog, [role="dialog"], [role="alertdialog"]') ?? document.body;

function Explica({ ajuda, onClose }: { ajuda: Ajuda; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useCloseOnHide(ref);
  useDespedida(ref);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!el.open) el.showModal();
    // A folha de baixo fecha com toque fora, foco fora ou Esc, e escuta o documento: paramos antes, na janela
    const para = (e: Event) => {
      if (e.target instanceof Node && el.contains(e.target)) e.stopPropagation();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      el.close();
    };
    window.addEventListener("pointerdown", para, true);
    window.addEventListener("focusin", para, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", para, true);
      window.removeEventListener("focusin", para, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="ajuda-acao-titulo"
      aria-describedby="ajuda-acao-texto"
      className="notif-dialog opiniao-vidro pointer-events-auto"
      data-glass-skip=""
      onClose={(e) => {
        e.stopPropagation();
        if (!e.currentTarget.open) onClose();
      }}
      onCancel={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) ref.current?.close();
      }}
    >
      <div data-glass-host="" className="notif-panel relative w-[min(92vw,360px)] rounded-[34px]">
        <VidroDialogo />
        <div className="relative z-10 grid gap-5 p-3 pt-6">
          <div className="grid justify-items-center gap-2 px-3 text-center">
            <IconTile name={ajuda.icone} tint={ajuda.cor} size="lg" />
            <h2 id="ajuda-acao-titulo" className="text-xl font-bold">
              {ajuda.titulo}
            </h2>
            <p id="ajuda-acao-texto" className="text-[16px] leading-snug font-semibold text-muted">
              {ajuda.texto}
            </p>
          </div>
          <Botao
            type="button"
            data-ajuda=""
            autoFocus
            onClick={() => ref.current?.close()}
            className="btn-glass min-h-12 w-full rounded-full px-4 font-bold text-primary-text"
          >
            Entendi
          </Botao>
        </div>
      </div>
    </dialog>
  );
}
