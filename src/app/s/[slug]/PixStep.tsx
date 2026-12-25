"use client";

import { useEffect, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon, TileTitle } from "@/components/ui/Icon";
import type { PixCharge } from "@/features/public-booking/pay-rules";
import { formatBRL, formatTime } from "@/lib/dates";
import { whatsappLink } from "./dates";
import { LinkButton, useLinkGlass } from "@/features/public-booking/LinkGlass";

const button = (primary: boolean) =>
  `${primary ? "btn-tint" : "btn-glass"} flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl px-5 font-bold`;

/** O prazo passou? Começa em "não" (o servidor só manda Pix dentro do prazo) e vira na hora certa, com a tela aberta. */
function useExpired(until: string) {
  const [expired, setExpired] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setExpired(until), Math.max(0, Date.parse(until) - Date.now()));
    return () => clearTimeout(id);
  }, [until]);
  return expired === until;
}

/** Cliente pagando no Pix do estabelecimento: valor, prazo, código e o caminho do comprovante. */
export function PixStep({
  pix,
  when,
  service,
  salon,
  contactPhone,
  full,
}: {
  pix: PixCharge;
  when: string;
  service: string;
  salon: string;
  contactPhone: string | null;
  /** Paga o total: "pagamento" no lugar de "sinal" */
  full: boolean;
}) {
  const expired = useExpired(pix.until);
  const glass = useLinkGlass();
  const [copy, setCopy] = useState<"idle" | "ok" | "failed">("idle");
  const talk = whatsappLink(contactPhone, `Oi! Segue o comprovante do Pix do meu horário: ${when}.`);
  const copied = copy === "ok";

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(pix.code);
      setCopy("ok");
      notify.success("Código Pix copiado");
    } catch {
      setCopy("failed");
      notify.error("CLIPBOARD");
    }
  }

  // No vidro, o que o botão desenha além dele é cortado na borda do cartão: senão o celular alarga a página
  return (
    <section className={`glass grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[1.75rem] p-4${glass ? " overflow-x-clip" : ""}`}>
      <TileTitle icon="hourglass" tint="orange" as="h2">
        {full ? "Falta o pagamento" : "Falta o sinal"}
      </TileTitle>
      <div>
        <p className="text-lg font-bold">{when}</p>
        <p className="font-semibold text-muted">{[service, salon].filter(Boolean).join(" · ")}</p>
      </div>
      {expired ? (
        <p role="status" className="rounded-2xl bg-wait-bg px-4 py-3 text-sm font-bold text-wait">
          O prazo acabou. Agende de novo.
        </p>
      ) : (
        <>
          <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
            Horário guardado para você até <b>{formatTime(new Date(pix.until))}</b>.
          </p>
          <div className="grid gap-1 text-center">
            <p className="font-semibold text-muted">{full ? "Valor" : "Sinal"}</p>
            <p className="text-4xl font-bold tabular-nums">{formatBRL(pix.amountCents)}</p>
          </div>
          <LinkButton tone={copied ? "light" : "primary"} className={button(!copied)} glass="min-h-13 w-full" onClick={copyCode}>
            <Icon name={copied ? "check" : "copy"} size={18} />
            <span>{copied ? "Código copiado" : "Copiar código Pix"}</span>
          </LinkButton>
          {copy === "failed" ? <p className="select-all break-all rounded-2xl border border-line bg-surface px-4 py-3 text-sm">{pix.code}</p> : null}
          {talk ? (
            <>
              <LinkButton
                tone={copied ? "primary" : "light"}
                className={button(copied)}
                glass="min-h-13 w-full"
                onClick={() => window.open(talk, "_blank", "noopener,noreferrer")}
              >
                <Icon name="message" size={18} />
                <span>Enviar comprovante</span>
              </LinkButton>
              <p className="text-center text-sm font-semibold text-muted">
                Recebemos o comprovante no WhatsApp e confirmamos seu horário por lá.
              </p>
            </>
          ) : (
            <p className="text-center text-sm font-semibold text-muted">
              Responda com o comprovante a mensagem que mandamos no WhatsApp.
            </p>
          )}
        </>
      )}
    </section>
  );
}
