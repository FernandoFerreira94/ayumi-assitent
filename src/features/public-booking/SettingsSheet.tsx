"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Drawer } from "vaul";
import { notify } from "@/components/feedback/toast";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Switch } from "@/components/ui/Switch";
import { ERROR_MESSAGES, messageFor, type ErrorCode } from "@/lib/errors";
import { savePublicSettingsAction } from "./actions";
import { normalizeSlug, slugProblem } from "./slug";
import type { PublicSettings } from "./settings";

const radio =
  "flex min-h-12 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 text-left font-bold aria-pressed:border-primary aria-pressed:bg-soft";

/** Texto do erro do endereço; vazio quando o endereço serve (o botão Salvar fica apagado enquanto isso). */
function slugMessage(slug: string): string | null {
  if (!slug) return null;
  // O servidor normaliza ao salvar ("Ána" vira "ana"), então a mensagem vale para o endereço já normalizado.
  const p = slugProblem(normalizeSlug(slug));
  if (p === "formato") return "Use de 3 a 30 letras, números ou hífen.";
  if (p === "reservado") return ERROR_MESSAGES.SLUG_RESERVED;
  return null;
}

/**
 * Ajustes > Agendamento online. A seção mostra o estado e o link; a edição é nesta folha (uma folha, um lugar só).
 * Sem WhatsApp conectado não dá para LIGAR (o código de confirmação do cliente vai por ele), mas desligar é sempre possível.
 */
export function SettingsSheet({ settings }: { settings: PublicSettings }) {
  const side = useSheetSide();
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(settings.on);
  const [slug, setSlug] = useState(settings.slug ?? "");
  const [needsOk, setNeedsOk] = useState(settings.needsOk);
  const [picked, setPicked] = useState<string[]>(settings.services.filter((s) => s.visible).map((s) => s.id));
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();

  const locked = !settings.whatsappConnected;
  const problem = slugMessage(slug) ?? (error === "SLUG_TAKEN" ? ERROR_MESSAGES.SLUG_TAKEN : null);
  const link = (s: string) => `${typeof window === "undefined" ? "" : window.location.origin}/s/${s}`;

  function reset() {
    setError(null);
    setOn(settings.on);
    setSlug(settings.slug ?? "");
    setNeedsOk(settings.needsOk);
    setPicked(settings.services.filter((s) => s.visible).map((s) => s.id));
  }

  function save() {
    setError(null);
    start(async () => {
      const res = await savePublicSettingsAction({
        on,
        slug,
        needsOk,
        serviceIds: picked,
        // A tela nova (Task seguinte) edita estes três; até lá a folha mantém o que já está salvo.
        windowDays: settings.windowDays,
        payFull: settings.payFull,
        waitlistOn: settings.waitlistOn,
      }).catch(() => null);
      if (!res?.ok) {
        setError(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      setOpen(false);
      notify.success(on ? "Agendamento online ligado" : "Agendamento online desligado");
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link(settings.slug ?? slug));
      notify.success("Link copiado");
    } catch {
      notify.problem(ERROR_MESSAGES.CLIPBOARD);
    }
  }

  const canSave = !pending && !problem && (!on || !!slug);
  return (
    <>
      <div className="glass grid gap-3 rounded-[1.4rem] p-4">
        <p className="font-bold">{settings.on ? "Ligado" : "Desligado"}</p>
        <p className="text-sm font-semibold text-muted">
          {settings.on && settings.slug
            ? `Seus clientes marcam sozinhos em /s/${settings.slug}. Só aparecem horários livres.`
            : "O cliente escolhe o serviço e o horário livre, confirma o telefone com um código no WhatsApp e agenda sem você."}
        </p>
        {locked ? (
          <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">{ERROR_MESSAGES.WHATSAPP_REQUIRED}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {locked ? (
            <Link href="/ajustes/whatsapp" className="btn-tint flex min-h-12 items-center rounded-full px-5 font-bold">
              Conectar o WhatsApp
            </Link>
          ) : null}
          {!locked || settings.on ? (
            <button type="button" onClick={() => setOpen(true)} className="btn-tint min-h-12 rounded-full px-5 font-bold">
              {settings.on ? "Editar" : "Configurar"}
            </button>
          ) : null}
          {settings.on && settings.slug ? (
            <button type="button" onClick={copy} className="min-h-12 rounded-full border border-line px-5 font-bold">
              Copiar link
            </button>
          ) : null}
        </div>
      </div>

      <Drawer.Root
        direction={side}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          reset();
        }}
        repositionInputs={false}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-h-[90dvh] max-w-[520px] rounded-t-3xl outline-none",
              "sheet z-60 flex flex-col",
            )}
          >
            <SidePanelClose />
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 md:px-0">
              <Drawer.Title className="text-xl font-bold">Agendamento online</Drawer.Title>
              <Drawer.Description className="sr-only">Endereço, serviços e confirmação do agendamento pelo link</Drawer.Description>
              <div className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-bold">Receber agendamentos pelo link</p>
                  <p className="text-sm font-semibold text-muted">{on ? "Ligado" : "Desligado"}</p>
                </div>
                <Switch checked={on} onChange={setOn} label="Receber agendamentos pelo link" disabled={!settings.on && locked} />
              </div>

              <label htmlFor="public-slug" className="block pb-2 pt-2 text-xs font-bold uppercase tracking-wide text-muted">
                Endereço
              </label>
              <div
                className={`flex min-h-12 items-center rounded-2xl border bg-surface px-4 text-sm font-semibold ${problem ? "border-fail" : "border-line"}`}
              >
                <span className="shrink-0 text-muted">/s/</span>
                <input
                  id="public-slug"
                  value={slug}
                  onChange={(e) => {
                    setSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"));
                    if (error === "SLUG_TAKEN") setError(null);
                  }}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={40}
                  aria-invalid={!!problem}
                  aria-describedby="public-slug-help"
                  className="min-w-0 flex-1 bg-transparent py-3 outline-none"
                />
              </div>
              <p id="public-slug-help" role={problem ? "alert" : undefined} className={`pt-2 text-sm font-semibold ${problem ? "text-fail" : "text-muted"}`}>
                {problem ?? 'Use de 3 a 30 letras, números ou hífen. Nomes como "admin" e "login" não podem.'}
              </p>

              <p className="pb-2 pt-5 text-xs font-bold uppercase tracking-wide text-muted">Serviços que aparecem</p>
              {settings.services.length ? (
                <ul className="grid gap-2">
                  {settings.services.map((s) => (
                    <li key={s.id}>
                      <label className="flex min-h-12 items-center gap-3 rounded-2xl border border-line bg-surface px-4 font-bold">
                        <input
                          type="checkbox"
                          checked={picked.includes(s.id)}
                          onChange={() => setPicked(picked.includes(s.id) ? picked.filter((x) => x !== s.id) : [...picked, s.id])}
                          className="size-5 accent-[var(--primary)]"
                        />
                        <span className="min-w-0 flex-1 truncate">{s.name}</span>
                        <span className="shrink-0 text-sm font-semibold text-muted">
                          {s.depositRequired ? "sinal: só WhatsApp" : `${s.durationMin} min`}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm font-semibold text-muted">Nenhum serviço à venda. Cadastre um em Serviços.</p>
              )}

              <p className="pb-2 pt-5 text-xs font-bold uppercase tracking-wide text-muted">Quando o cliente marca</p>
              <div role="group" aria-label="Quando o cliente marca" className="grid gap-2">
                <button type="button" aria-pressed={!needsOk} onClick={() => setNeedsOk(false)} className={radio}>
                  Vale na hora
                </button>
                <button type="button" aria-pressed={needsOk} onClick={() => setNeedsOk(true)} className={radio}>
                  Espera meu ok
                </button>
              </div>
              {needsOk ? (
                <p className="pt-2 text-sm font-semibold text-muted">
                  Você aprova ou recusa cada pedido no sino. Só depois o cliente recebe a confirmação no WhatsApp.
                </p>
              ) : null}

              {error && error !== "SLUG_TAKEN" ? (
                <p role="alert" className="mt-4 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                  {messageFor(error)}
                </p>
              ) : null}
            </div>
            <div className="px-5 pt-3 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0 md:pb-0">
              <button
                type="button"
                onClick={save}
                disabled={!canSave}
                className="btn-tint flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-60"
              >
                {pending ? <span className="spin" aria-hidden="true" /> : null}
                {pending ? "Salvando…" : "Salvar"}
              </button>
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}
