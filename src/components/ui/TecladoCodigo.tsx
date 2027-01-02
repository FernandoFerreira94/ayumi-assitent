"use client";

// Casas do código + teclado de vidro (Liquid Code Input com Liquid Pin Pad, prancha 11). Só quem tem vidro baixa este arquivo.
// O Pin Pad da biblioteca esconde os dígitos (é para senha); aqui eles aparecem, porque a pessoa confere com o WhatsApp.
import { useEffect, useRef, useSyncExternalStore } from "react";
// Primeiro: desliga a fusão entre teclas vizinhas antes de o kit desenhar
import "@/components/ui/vidro-motor";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import GlassCodeInput from "@/components/liquid-glass/glass-code-input";
import { GlassIcon } from "@/components/liquid-glass/glass-kit";
import { useMediaQuery } from "@/lib/use-media";
import { useTranslations } from "next-intl";

const TOTAL = 6;
const TECLAS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
const tecla = "size-16! px-0! text-2xl! font-medium!";

const podeColar = () => typeof navigator !== "undefined" && !!navigator.clipboard?.readText;

/**
 * Código de 6 números. No computador, só as casas: o teclado físico já serve. No celular, o teclado de vidro entra no
 * lugar do teclado do aparelho; colar nas casas continua valendo, e a tecla Colar busca o código copiado do WhatsApp.
 * O último número já confere (`onComplete`).
 */
export default function TecladoCodigo({
  label,
  name,
  value,
  onChange,
  onComplete,
  disabled,
}: {
  label: string;
  name?: string;
  value: string;
  onChange: (code: string) => void;
  onComplete: (code: string) => void;
  disabled: boolean;
}) {
  const t = useTranslations("ui");
  const dedo = useMediaQuery("(pointer: coarse)");
  const colar = useSyncExternalStore(
    () => () => {},
    podeColar,
    () => false,
  );
  const casas = useRef<HTMLDivElement>(null);
  // Dois toques no mesmo quadro: o segundo não pode partir do valor antigo
  const atual = useRef(value);
  useEffect(() => {
    atual.current = value;
  }, [value]);

  useEffect(() => {
    const campo = casas.current?.querySelector("input");
    if (campo) campo.inputMode = dedo ? "none" : "numeric";
    // Chega depois do "Enviar código", maior que o campo de antes: sem isto as últimas teclas nascem fora da tela
    if (dedo) casas.current?.parentElement?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [dedo]);

  const escreve = (texto: string) => {
    const novo = texto.replace(/\D/g, "").slice(0, TOTAL);
    if (disabled || novo === atual.current) return;
    atual.current = novo;
    onChange(novo);
    if (novo.length === TOTAL) onComplete(novo);
  };
  const cola = async () => {
    const texto = await navigator.clipboard.readText().catch(() => "");
    const codigo = texto.match(/\d+/g)?.find((n) => n.length === TOTAL);
    if (codigo) escreve(codigo);
    else casas.current?.querySelector("input")?.focus();
  };
  const digito = (d: string) => (
    <GlassButton
      key={d}
      tint={0.86}
      pull={false}
      disabled={disabled}
      onClick={() => escreve(atual.current + d)}
      className={tecla}
    >
      {d}
    </GlassButton>
  );

  return (
    <div className="grid gap-4">
      <div ref={casas}>
        <GlassCodeInput
          aria-label={label}
          name={name}
          value={value}
          onValueChange={onChange}
          onComplete={onComplete}
          disabled={disabled}
          tint={0.86}
          className="link-codigo"
        />
      </div>
      {dedo ? (
        <div role="group" aria-label={t("tecladoCodigo")} className="grid grid-cols-3 gap-3 justify-self-center">
          {TECLAS.map(digito)}
          {colar ? (
            <GlassButton
              tint={0.86}
              pull={false}
              disabled={disabled}
              onClick={() => void cola()}
              className={`${tecla} text-sm! font-bold!`}
            >
              {t("colar")}
            </GlassButton>
          ) : (
            <span />
          )}
          {digito("0")}
          <GlassButton
            tint={0.86}
            pull={false}
            aria-label={t("apagar")}
            disabled={disabled || !value}
            onClick={() => escreve(atual.current.slice(0, -1))}
            className={tecla}
          >
            <GlassIcon name="erase" className="size-6!" />
          </GlassButton>
        </div>
      ) : null}
    </div>
  );
}
