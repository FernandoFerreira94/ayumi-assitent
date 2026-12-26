"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao, BotaoLink } from "@/components/ui/Botao";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon, TileTitle } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { ERROR_MESSAGES, messageFor, type ErrorCode } from "@/lib/errors";
import { savePublicSettingsAction } from "./actions";
import { normalizeSlug, slugProblem } from "./slug";
import type { PublicSettings, PublicWindowDays } from "./settings";
import { Aba, Abas } from "@/components/ui/Abas";

const WINDOWS: PublicWindowDays[] = [7, 14, 30];

/** Controle segmentado (botões com aria-pressed, como o resto do app). */
function Segmented<T extends string | number | boolean>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; text: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <Abas
      papel="group"
      label={label}
      value={String(value)}
      antes="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-soft p-1"
      className="grid auto-cols-fr grid-flow-col"
    >
      {options.map((o) => (
        <Aba
          key={String(o.value)}
          on={value === o.value}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          antes="min-h-11 rounded-xl px-3 text-sm font-bold text-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
          className="px-2 text-sm"
        >
          {o.text}
        </Aba>
      ))}
    </Abas>
  );
}

function Setting({ title, hint, checked, onChange }: { title: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="font-bold">{title}</p>
        <p className="text-sm font-semibold text-muted">{hint}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

function Block({ children }: { children: ReactNode }) {
  return <section className="grid gap-3 pt-5">{children}</section>;
}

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
 * Folha "Como funciona" (Ajustes > Agendamento online): confirmação, período, pagamento, fila, serviços e endereço.
 * A chave de ligar fica no cartão; aqui `on` só viaja junto no Salvar.
 */
export function SettingsSheet({
  settings,
  on,
  open,
  onOpenChange,
}: {
  settings: PublicSettings;
  on: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const side = useSheetSide();
  const [slug, setSlug] = useState(settings.slug ?? "");
  const [needsOk, setNeedsOk] = useState(settings.needsOk);
  const [windowDays, setWindowDays] = useState<PublicWindowDays>(settings.windowDays);
  const [payFull, setPayFull] = useState(settings.payFull);
  const [waitlistOn, setWaitlistOn] = useState(settings.waitlistOn);
  const [picked, setPicked] = useState<string[]>(settings.services.filter((s) => s.visible).map((s) => s.id));
  const [showServices, setShowServices] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();

  const problem = slugMessage(slug) ?? (error === "SLUG_TAKEN" ? ERROR_MESSAGES.SLUG_TAKEN : null);

  function reset() {
    setError(null);
    setSlug(settings.slug ?? "");
    setNeedsOk(settings.needsOk);
    setWindowDays(settings.windowDays);
    setPayFull(settings.payFull);
    setWaitlistOn(settings.waitlistOn);
    setPicked(settings.services.filter((s) => s.visible).map((s) => s.id));
    setShowServices(false);
  }

  function save() {
    setError(null);
    start(async () => {
      const res = await savePublicSettingsAction({ on, slug, needsOk, serviceIds: picked, windowDays, payFull, waitlistOn }).catch(() => null);
      if (!res?.ok) {
        setError(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      onOpenChange(false);
      notify.success("Configurações salvas");
    });
  }

  const canSave = !pending && !problem && (!on || !!slug);
  return (
    <Drawer.Root
      direction={side}
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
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
            <Drawer.Title className="text-xl font-bold">Como funciona</Drawer.Title>
            <Drawer.Description className="sr-only">Confirmação, período, pagamento, fila de espera, serviços e endereço do link</Drawer.Description>

            <Block>
              <TileTitle icon="check" tint="green" as="h3">
                Quando o horário vale
              </TileTitle>
              <Segmented
                label="Quando o horário vale"
                value={needsOk}
                onChange={setNeedsOk}
                options={[
                  { value: false, text: "Na hora" },
                  { value: true, text: "Espera meu ok" },
                ]}
              />
              {needsOk ? (
                <p className="text-sm font-semibold text-muted">
                  Você aprova ou recusa cada pedido no sino e decide o sinal ao aprovar. Só depois o cliente recebe a confirmação no WhatsApp.
                </p>
              ) : null}
            </Block>

            <Block>
              <TileTitle icon="calendar" tint="blue" as="h3">
                Agenda aberta para os próximos
              </TileTitle>
              <Segmented
                label="Agenda aberta para os próximos"
                value={windowDays}
                onChange={setWindowDays}
                options={WINDOWS.map((d) => ({ value: d, text: `${d} dias` }))}
              />
            </Block>

            {needsOk ? null : (
              <Block>
                <TileTitle icon="wallet" tint="green" as="h3">
                  Pagamento pelo link
                </TileTitle>
                {settings.payOnline ? (
                  <Setting
                    title="Deixar pagar tudo adiantado"
                    hint="Pix ou cartão no seu Mercado Pago. Serviço com sinal sempre pede o sinal."
                    checked={payFull}
                    onChange={setPayFull}
                  />
                ) : (
                  <>
                    <p className="text-sm font-semibold text-muted">Conecte o Mercado Pago para o cliente pagar pelo link.</p>
                    <BotaoLink href="/pagamentos?aba=configurar" className="btn-tint flex min-h-12 items-center justify-center rounded-full px-5 font-bold">
                      Conectar Mercado Pago
                    </BotaoLink>
                  </>
                )}
              </Block>
            )}

            <Block>
              <TileTitle icon="hourglass" tint="orange" as="h3">
                Fila de espera
              </TileTitle>
              <Setting
                title="Cliente entra na fila pelo link"
                hint="Quando alguém desistir, quem está na fila recebe o horário no WhatsApp."
                checked={waitlistOn}
                onChange={setWaitlistOn}
              />
            </Block>

            <Block>
              <div className="flex min-h-11 items-center justify-between gap-3">
                <TileTitle icon="scissors" tint="pink" as="h3">
                  Serviços no link
                </TileTitle>
                <button
                  type="button"
                  aria-expanded={showServices}
                  aria-label={`Serviços no link: ${picked.length} de ${settings.services.length}`}
                  onClick={() => setShowServices(!showServices)}
                  className="flex min-h-11 shrink-0 items-center gap-1 text-sm font-bold text-primary"
                >
                  {picked.length} de {settings.services.length}
                  <Icon name={showServices ? "chevronUp" : "chevronRight"} size={16} />
                </button>
              </div>
              {showServices ? (
                settings.services.length ? (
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
                )
              ) : null}
            </Block>

            <Block>
              <TileTitle icon="link" tint="gray" as="h3">
                <label htmlFor="public-slug">Endereço do link</label>
              </TileTitle>
              <div
                className={`flex min-h-12 items-center rounded-2xl border bg-surface px-4 text-base font-semibold ${problem ? "border-fail" : "border-line"}`}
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
              <p id="public-slug-help" role={problem ? "alert" : undefined} className={`text-sm font-semibold ${problem ? "text-fail" : "text-muted"}`}>
                {problem ?? 'Use de 3 a 30 letras, números ou hífen. Nomes como "admin" e "login" não podem.'}
              </p>
            </Block>

            {error && error !== "SLUG_TAKEN" ? (
              <p role="alert" className="mt-4 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                {messageFor(error)}
              </p>
            ) : null}
          </div>
          <div className="flex gap-2 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0 md:pb-0">
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                reset();
              }}
              className="min-h-13 flex-1 rounded-full border border-line px-5 font-bold"
            >
              Cancelar
            </button>
            <Botao
              type="button"
              onClick={save}
              disabled={!canSave}
              className="btn-tint flex min-h-13 flex-1 items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-60"
            >
              {pending ? <span className="spin" aria-hidden="true" /> : null}
              {pending ? "Salvando…" : "Salvar"}
            </Botao>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
