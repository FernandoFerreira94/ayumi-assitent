"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { notify } from "@/components/feedback/toast";
import type { MpFlash } from "@/features/payments/urls";
import { type ActionResult, type ErrorCode } from "@/lib/errors";
import { togglePublicBookingAction, turnOnPublicBookingAction, updatePublicSettingsAction } from "../actions";
import type { OnlineView } from "../online-view";
import { LinkCard, useHost } from "./LinkCard";
import { LinkRules } from "./LinkRules";
import { PayWays } from "./PayWays";
import { EnderecoSheet, ServicosSheet } from "./sheets";

type Folha = "servicos" | "link" | "ligar";

/**
 * O que foi tocado vale na hora por cima do que veio do servidor e volta se ele recusar. O que veio do servidor só
 * substitui quando não há nada sendo salvo: a resposta de um ajuste não desfaz o seguinte.
 */
function useAutoSave(server: OnlineView) {
  const [seen, setSeen] = useState(server);
  const [over, setOver] = useState<Partial<OnlineView>>({});
  const [pending, setPending] = useState(0);
  if (seen !== server) {
    setSeen(server);
    if (!pending) setOver({});
  }
  const view = { ...server, ...over };

  async function save(change: Partial<OnlineView>, action: () => Promise<ActionResult>, done: [string, string?] = ["Salvo"]) {
    const before = Object.fromEntries(Object.keys(change).map((k) => [k, view[k as keyof OnlineView]]));
    setOver((o) => ({ ...o, ...change }));
    setPending((n) => n + 1);
    const res = await action().catch(() => null);
    setPending((n) => n - 1);
    if (!res?.ok) {
      setOver((o) => ({ ...o, ...before }));
      notify.error(res && !res.ok ? res.code : "NETWORK");
      return res?.code ?? ("NETWORK" as ErrorCode);
    }
    notify.success(...done);
    return null;
  }

  return { view, save, busy: pending > 0 };
}

export function OnlineScreen({ view: server, flash }: { view: OnlineView; flash: MpFlash | null }) {
  const router = useRouter();
  const host = useHost();
  const { view, save, busy } = useAutoSave(server);
  const [folha, setFolha] = useState<Folha | null>(null);
  const [slugError, setSlugError] = useState<ErrorCode | null>(null);
  const close = () => setFolha(null);
  const slug = view.slug ?? view.suggestedSlug ?? "";

  // Volta do Mercado Pago (?mp=ok|erro|cancelado): avisa uma vez e limpa o endereço
  useEffect(() => {
    if (!flash) return;
    if (flash === "ok") notify.success("Mercado Pago conectado", "Já está em uso no seu link.");
    else if (flash === "cancelado") notify.problem("Conexão cancelada", "Nada mudou. Toque em Conectar para tentar de novo.");
    else notify.problem("Não deu para conectar o Mercado Pago", "Nada mudou. Tente de novo em instantes.");
    router.replace("/ajustes/agendamento", { scroll: false });
  }, [flash, router]);

  const toggle = (on: boolean) => void save({ on }, () => togglePublicBookingAction(on), [on ? "Seu link está no ar" : "Link desligado"]);
  const turnOn = (to: string) =>
    save({ on: true, slug: to }, () => turnOnPublicBookingAction(to), ["Seu link está no ar", "Agora é só compartilhar."]);

  function onTurnOn() {
    if (view.slug) return toggle(true);
    if (view.suggestedSlug) return void turnOn(view.suggestedSlug);
    setSlugError(null);
    setFolha("ligar");
  }

  async function saveSlug(to: string) {
    setSlugError(null);
    const error =
      folha === "ligar" ? await turnOn(to) : await save({ slug: to }, () => updatePublicSettingsAction({ slug: to }), ["Endereço salvo"]);
    if (error) setSlugError(error);
    else close();
  }

  return (
    <div className="ao-pagina">
      <div className="ao-col">
        <LinkCard
          on={view.on}
          slug={slug}
          saved={!!view.slug}
          whatsapp={view.whatsappConnected}
          busy={busy}
          onToggle={toggle}
          onTurnOn={onTurnOn}
          onAddress={() => {
            setSlugError(null);
            setFolha("link");
          }}
        />
        <PayWays
          view={view}
          onDeposit={(deposit) => void save({ deposit }, () => updatePublicSettingsAction({ deposit }))}
          onPayFull={(payFull) => void save({ payFull }, () => updatePublicSettingsAction({ payFull }))}
        />
      </div>
      <div className="ao-col">
        <LinkRules
          view={view}
          onNeedsOk={(needsOk) => void save({ needsOk }, () => updatePublicSettingsAction({ needsOk }))}
          onWindow={(windowDays) => void save({ windowDays }, () => updatePublicSettingsAction({ windowDays }))}
          onServices={() => setFolha("servicos")}
          onWaitlist={(waitlistOn) => void save({ waitlistOn }, () => updatePublicSettingsAction({ waitlistOn }))}
        />
      </div>

      <ServicosSheet
        aberta={folha === "servicos"}
        fecha={close}
        services={view.services}
        onToggle={(id, visible) => {
          const services = view.services.map((s) => (s.id === id ? { ...s, visible } : s));
          const serviceIds = services.filter((s) => s.visible).map((s) => s.id);
          void save({ services }, () => updatePublicSettingsAction({ serviceIds }));
        }}
      />
      {folha === "link" || folha === "ligar" ? (
        <EnderecoSheet
          fecha={close}
          slug={slug}
          saved={!!view.slug}
          host={host}
          busy={busy}
          error={slugError}
          submit={folha === "ligar" ? "Salvar e ligar" : "Salvar endereço"}
          onSave={(to) => void saveSlug(to)}
        />
      ) : null}
    </div>
  );
}
