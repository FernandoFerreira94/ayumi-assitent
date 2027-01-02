"use client";

import { usePathname, useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { Role } from "@/features/team/permissions";
import { falar } from "./mascote";
import { preparar } from "./mover";
import { pedir } from "./pedido";
import { telaDe } from "./telas";

export const LIMITE = 400;

/**
 * Onde se escreve para a Bubbly. Na barra do celular vem com o + (`esquerda`) e as sugestões da tela sobem ao escrever;
 * na tela da conversa do tablet e do desktop vem sozinho. Enviar sempre termina na conversa.
 */
export function Campo({
  role,
  esquerda,
  aoFocar,
}: {
  role: Role;
  esquerda?: React.ReactNode;
  aoFocar?: (escrevendo: boolean) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [foco, setFoco] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const tela = telaDe(pathname, role);
  const cheio = texto.trim() !== "";

  // Cresce com o texto, de 1 a 4 linhas
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
  }, [texto]);

  const foca = (on: boolean) => {
    setFoco(on);
    aoFocar?.(on);
  };
  const enviar = (t: string) => {
    const limpo = t.trim().slice(0, LIMITE);
    if (!limpo) return ref.current?.focus();
    setTexto("");
    pedir(limpo);
    if (pathname === "/conversa") return;
    ref.current?.blur();
    preparar("/conversa", "barra");
    router.push("/conversa");
  };

  return (
    <>
      <div className="duet-dicas" data-on={foco && !cheio ? "" : undefined} inert={!foco || cheio}>
        {tela.dicas.map((d) => (
          // pointerdown: o campo não perde o foco (e o teclado não fecha) antes de o toque valer
          <button key={d} type="button" data-ajuda="" className="duet-dica" onPointerDown={(e) => e.preventDefault()} onClick={() => enviar(d)}>
            {d}
          </button>
        ))}
      </div>
      <form
        className="duet-vidro duet-campo"
        onSubmit={(e) => {
          e.preventDefault();
          enviar(texto);
        }}
      >
        {esquerda}
        <textarea
          ref={ref}
          rows={1}
          value={texto}
          maxLength={LIMITE}
          enterKeyHint="send"
          aria-label="Mensagem para a Bubbly"
          placeholder={tela.campo}
          onChange={(e) => setTexto(e.target.value)}
          onFocus={() => foca(true)}
          onBlur={() => foca(false)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            enviar(texto);
          }}
        />
        <button
          type={cheio ? "submit" : "button"}
          className="duet-enviar"
          data-ajuda=""
          aria-label={cheio ? "Enviar" : "Falar"}
          onPointerDown={(e) => e.preventDefault()}
          onClick={
            cheio
              ? undefined
              : () => {
                  ref.current?.focus();
                  falar({ mood: "curioso", texto: "Toque no microfone do teclado", ms: 3200 });
                }
          }
        >
          <span key={cheio ? "envia" : "fala"}>
            {cheio ? (
              <Icon name="arrowUp" size={22} />
            ) : (
              <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
              </svg>
            )}
          </span>
        </button>
      </form>
    </>
  );
}
