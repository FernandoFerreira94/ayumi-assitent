"use client";

import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon, IconTile } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { ERROR_MESSAGES } from "@/lib/errors";
import { LinkButton } from "../LinkGlass";
import { Cartao } from "./sheets";

const noop = () => () => {};
/** Endereço do site (sem http); no servidor vai o do app, para o HTML não divergir na hidratação. */
export const useHost = () =>
  useSyncExternalStore(
    noop,
    () => window.location.host,
    () => "app.bubbly.app.br",
  );

export function LinkCard({
  on,
  slug,
  saved,
  whatsapp,
  busy,
  onToggle,
  onTurnOn,
  onAddress,
}: {
  on: boolean;
  /** O salvo, ou o sugerido na primeira vez; vazio = sem sugestão */
  slug: string;
  saved: boolean;
  whatsapp: boolean;
  busy: boolean;
  onToggle: (on: boolean) => void;
  onTurnOn: () => void;
  onAddress: () => void;
}) {
  const router = useRouter();
  const host = useHost();
  const url = () => `${window.location.origin}/s/${slug}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
      notify.success("Link copiado");
    } catch {
      notify.problem(ERROR_MESSAGES.CLIPBOARD);
    }
  }

  async function share() {
    if (typeof navigator.share !== "function") return copy();
    try {
      await navigator.share({ title: "Agendamento online", url: url() });
    } catch (e) {
      // Fechar a folha de compartilhar não é erro
      if (!(e instanceof DOMException && e.name === "AbortError")) await copy();
    }
  }

  return (
    <Cartao label="Seu link">
      <div className="flex items-center gap-3">
        <IconTile name="calLink" tint={on ? "green" : "gray"} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-tight">{on ? "Seu link está no ar" : "Seu link está desligado"}</h2>
          <p className="text-sm font-semibold text-muted">{on ? "Clientes marcam sozinhos" : "Ninguém consegue marcar por ele"}</p>
        </div>
        {/* Desligar sempre vale; ligar pede WhatsApp e endereço salvo */}
        {on || (whatsapp && saved) ? <Switch checked={on} onChange={onToggle} label="Agendamento online" busy={busy} /> : null}
      </div>
      <button type="button" className="ao-link" onClick={onAddress} aria-label={`Endereço do link: ${slug || "sem endereço"}. Mudar`}>
        <span className="flex min-w-0 flex-1 text-left" data-testid="public-link">
          <span className="min-w-0 shrink-[99] truncate text-muted">{host}/s/</span>
          <b className="max-w-full shrink-0 truncate">{slug}</b>
        </span>
        <Icon name="pencil" size={17} className="shrink-0 text-primary-text" />
      </button>
      {!whatsapp ? (
        <>
          <p className="ao-aviso">Conecte o WhatsApp para ligar. É por ele que o cliente recebe o código e a confirmação.</p>
          <LinkButton tone="primary" glass="min-h-13 w-full" onClick={() => router.push("/ajustes/whatsapp")}>
            Conectar o WhatsApp
          </LinkButton>
        </>
      ) : on ? (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
          <LinkButton tone="primary" glass="min-h-12" onClick={() => void share()}>
            <Icon name="share" size={18} />
            <span>Compartilhar</span>
          </LinkButton>
          <LinkButton glass="ao-redondo" aria-label="Copiar link" onClick={() => void copy()}>
            <Icon name="copy" size={19} />
          </LinkButton>
          <LinkButton glass="ao-redondo" aria-label="Ver como o cliente vê" onClick={() => window.open(url(), "_blank", "noopener")}>
            <Icon name="eye" size={19} />
          </LinkButton>
        </div>
      ) : (
        <LinkButton tone="primary" glass="min-h-13 w-full" onClick={onTurnOn} disabled={busy}>
          {busy ? <span className="spin" aria-hidden /> : null}
          <span>Ligar meu link</span>
        </LinkButton>
      )}
    </Cartao>
  );
}
