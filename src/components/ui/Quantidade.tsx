"use client";

import { useTranslations } from "next-intl";
import { formatDuration } from "@/features/services/catalog";
import { useGlass } from "@/features/glass/useGlass";
import { Contador } from "./Contador";
import { Vidro } from "./Vidro";

type Passo = { label: string; disabled: boolean; onClick: () => void };

/**
 * Menos, número e mais em uma peça de vidro (prancha 13). Só use em tela que já conferiu `useGlass()`.
 * `texto` é o que o leitor de tela ouve; `children`, o número que rola. `motor={false}`: só o CSS (listas longas).
 */
export function Quantidade({
  texto,
  children,
  menos,
  mais,
  className = "",
  motor = true,
  labelledBy,
}: {
  texto: string;
  children: React.ReactNode;
  menos: Passo;
  mais: Passo;
  className?: string;
  motor?: boolean;
  labelledBy?: string;
}) {
  const botao = (p: Passo, sinal: string) => (
    <button type="button" aria-label={p.label} disabled={p.disabled} onClick={p.onClick}>
      {sinal}
    </button>
  );
  return (
    <div
      role={labelledBy ? "group" : undefined}
      aria-labelledby={labelledBy}
      data-glass-host={motor ? "" : undefined}
      className={`vidro vidro-claro quantidade ${className}`}
    >
      {motor ? <Vidro /> : null}
      {botao(menos, "−")}
      <span className="quantidade-valor">
        <span aria-hidden="true">{children}</span>
        <output aria-live="polite" className="sr-only">
          {texto}
        </output>
      </span>
      {botao(mais, "+")}
    </div>
  );
}

/** "1h30" em que só os números rolam (com a chave); sem a chave, o texto de sempre. */
export function Duracao({ minutes }: { minutes: number }) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const t = useTranslations("ui");
  if (!useGlass()) return formatDuration(minutes);
  if (!h) return <><Contador value={m}>{m}</Contador> {t("minutos")}</>;
  return (
    <>
      <Contador value={h}>{h}</Contador>h
      {m ? (
        <Contador value={m} format={{ minimumIntegerDigits: 2 }}>
          {String(m).padStart(2, "0")}
        </Contador>
      ) : null}
    </>
  );
}
