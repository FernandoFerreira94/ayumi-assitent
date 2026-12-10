"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon, IconTile, TileTitle } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { ERROR_MESSAGES, messageFor } from "@/lib/errors";
import { togglePublicBookingAction } from "./actions";
import { SettingsSheet } from "./SettingsSheet";
import type { PublicSettings } from "./settings";

const noop = () => () => {};
/** Endereço do site (sem http); vazio no servidor, para o HTML não divergir na hidratação. */
const useHost = () =>
  useSyncExternalStore(
    noop,
    () => window.location.host,
    () => "",
  );

function paymentSummary(s: PublicSettings): string {
  if (s.needsOk) return "Decide ao aprovar";
  return s.payFull && s.payOnline ? "Sinal ou total" : "No atendimento";
}

/**
 * Ajustes > Agendamento online. Cartão 1: chave de ligar, link e compartilhar. Cartão 2: resumo do que vale
 * ("Como funciona"); "Editar" abre a folha. Sem WhatsApp conectado não dá para LIGAR (o código do cliente vai por ele).
 */
export function OnlineCard({ settings }: { settings: PublicSettings }) {
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(settings.on);
  const [pending, start] = useTransition();
  const host = useHost();
  const locked = !settings.whatsappConnected;
  const shown = settings.slug ? `${host || "bubbly.app.br"}/s/${settings.slug}` : "";

  /** Otimista: a chave vira na hora e volta se o servidor recusar (mensagem do catálogo). */
  function toggle(next: boolean) {
    setOn(next);
    start(async () => {
      const res = await togglePublicBookingAction(next).catch(() => null);
      if (!res?.ok) {
        setOn(!next);
        notify.problem(messageFor(res && !res.ok ? res.code : "NETWORK"));
        return;
      }
      notify.success(next ? "Agendamento online ligado" : "Agendamento online desligado");
    });
  }

  const fullUrl = () => `${window.location.origin}/s/${settings.slug}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(fullUrl());
      notify.success("Link copiado");
    } catch {
      notify.problem(ERROR_MESSAGES.CLIPBOARD);
    }
  }

  async function share() {
    if (typeof navigator.share !== "function") return copy();
    try {
      await navigator.share({ title: "Agendamento online", url: fullUrl() });
    } catch (e) {
      // Fechar a folha de compartilhar não é erro
      if (!(e instanceof DOMException && e.name === "AbortError")) await copy();
    }
  }

  const rows: [string, string][] = [
    ["Confirmação", settings.needsOk ? "Espera meu ok" : "Na hora"],
    ["Agenda aberta", `Próximos ${settings.windowDays} dias`],
    ["Pagamento", paymentSummary(settings)],
    ["Fila de espera", settings.waitlistOn ? `Ligada · ${settings.waitlistCount} na fila` : "Desligada"],
    ["Serviços no link", `${settings.services.filter((s) => s.visible).length} de ${settings.services.length}`],
  ];

  return (
    <div className="grid gap-4">
      <div className="glass grid gap-3 rounded-[1.4rem] p-4">
        <div className="flex items-center gap-3">
          <IconTile name="calLink" tint="blue" size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="font-bold">Agendamento online</h2>
            <p className="text-sm font-semibold text-muted">Clientes marcam sozinhos</p>
          </div>
          <Switch checked={on} onChange={toggle} label="Agendamento online" disabled={!on && locked} busy={pending} />
        </div>
        {locked ? (
          <>
            <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">{ERROR_MESSAGES.WHATSAPP_REQUIRED}</p>
            <Link href="/ajustes/whatsapp" className="btn-tint flex min-h-12 items-center justify-center rounded-full px-5 font-bold">
              Conectar o WhatsApp
            </Link>
          </>
        ) : null}
        {on && settings.slug ? (
          <>
            <p className="flex min-h-11 items-center gap-2 rounded-2xl bg-soft px-4 text-sm font-semibold">
              <Icon name="link" size={16} />
              <span className="min-w-0 truncate" data-testid="public-link">
                {shown}
              </span>
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={share} className="btn-tint min-h-12 flex-1 rounded-full px-5 font-bold">
                Compartilhar
              </button>
              <button type="button" onClick={copy} className="min-h-12 flex-1 rounded-full border border-line px-5 font-bold">
                Copiar link
              </button>
            </div>
          </>
        ) : null}
      </div>

      <div className="glass grid gap-3 rounded-[1.4rem] p-4">
        <div className="flex items-center justify-between gap-3">
          <TileTitle icon="sliders" tint="lavender" as="h2">
            Como funciona
          </TileTitle>
          {!locked || on ? (
            <button type="button" onClick={() => setOpen(true)} className="min-h-11 px-2 text-sm font-bold text-primary">
              Editar
            </button>
          ) : null}
        </div>
        <dl className="grid gap-2.5">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 text-sm">
              <dt className="font-semibold text-muted">{k}</dt>
              <dd className="font-bold">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <SettingsSheet settings={settings} on={on} open={open} onOpenChange={setOpen} />
    </div>
  );
}
