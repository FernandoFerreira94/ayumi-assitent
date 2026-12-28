"use client";

import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Icon, IconTile } from "@/components/ui/Icon";
import {
  MP_FEES_URL,
  MP_GUIDE_FAQ,
  MP_GUIDE_STEPS,
  MP_SITE,
  mpGuideProgress,
  mpGuideStatus,
  type MpGuideFacts,
  type MpGuideStep,
  type MpGuideStepId,
} from "../mp-guide";

const CONNECT = "/api/payments/mercadopago/connect";

/** Texto com trechos **assim** em negrito. */
function Rich({ text }: { text: string }) {
  return text.split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

/**
 * "Como configurar o Mercado Pago": folha (painel lateral no tablet/desktop) com os 4 passos e as dúvidas comuns.
 * Prancha aprovada em 03/12/2026 (prancha-guia-mercado-pago.html). Um passo aberto por vez, começando pelo
 * primeiro que falta.
 */
export function MpGuideSheet({
  facts,
  open: shown,
  onOpenChange,
  connectHref = CONNECT,
}: {
  facts: MpGuideFacts;
  /** Aberta por quem chama (sem o botão do próprio guia) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  connectHref?: string;
}) {
  const side = useSheetSide();
  const progress = mpGuideProgress(facts);
  const [open, setOpen] = useState<MpGuideStepId | null>(progress.firstOpen);
  const pct = Math.max(4, Math.round((progress.done / progress.total) * 100));
  const started = facts.hasAccount;

  return (
    <Drawer.Root
      direction={side}
      repositionInputs={false}
      open={shown}
      onOpenChange={(o) => {
        if (o) setOpen(progress.firstOpen);
        onOpenChange?.(o);
      }}
    >
      {shown === undefined ? (
        <Drawer.Trigger className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-dashed border-primary/40 bg-white px-4 py-3 text-left">
          <IconTile name="compass" tint="lavender" />
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="font-bold">{started ? "Passo a passo e dúvidas" : "Como configurar o Mercado Pago"}</span>
            <span className="text-sm font-semibold text-muted">
              {progress.done === progress.total
                ? "Tudo pronto"
                : started
                  ? `${progress.done} de ${progress.total} feitos`
                  : "4 passos · cerca de 10 min"}
            </span>
          </span>
          <Icon name="arrowRight" size={18} className="shrink-0 text-muted" />
        </Drawer.Trigger>
      ) : null}
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(90dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="px-5 pb-3 md:px-0 md:pr-12">
            <div className="flex items-start gap-3">
              <IconTile name="compass" tint="lavender" />
              <div className="min-w-0">
                <Drawer.Title className="text-xl font-bold leading-tight">
                  Receber o sinal pelo Mercado Pago
                </Drawer.Title>
                <Drawer.Description className="text-base font-semibold text-muted">
                  O dinheiro cai direto na sua conta.
                </Drawer.Description>
              </div>
            </div>
            <div className="mt-3 flex justify-between text-sm font-semibold text-muted">
              <span>
                {progress.done} de {progress.total} feitos
              </span>
              <span>cerca de 10 min</span>
            </div>
            <div
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-soft"
              role="progressbar"
              aria-label="Passos feitos"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
            >
              <span
                className="block h-full rounded-full bg-primary transition-[width] duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <div className={SHEET_SCROLL}>
            <ol className="grid gap-2.5 pb-4" aria-label="Passos">
              {MP_GUIDE_STEPS.map((s, i) => (
                <Step
                  key={s.id}
                  n={i + 1}
                  step={s}
                  status={mpGuideStatus(s.id, facts)}
                  open={open === s.id}
                  onToggle={() => setOpen((cur) => (cur === s.id ? null : s.id))}
                  active={facts.active}
                  connectHref={connectHref}
                />
              ))}
            </ol>

            <h3 className="px-1 pb-2 text-xs font-bold uppercase tracking-wide text-muted">Dúvidas comuns</h3>
            <div className="mb-4 divide-y divide-line rounded-[1.4rem] border border-line bg-white px-4">
              {MP_GUIDE_FAQ.map((f) => (
                <details key={f.q} className="group py-3">
                  <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-3 font-bold [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <Icon
                      name="plus"
                      size={18}
                      className="shrink-0 text-primary-text transition-transform group-open:rotate-45"
                    />
                  </summary>
                  <p className="pt-2 text-base font-semibold text-muted">
                    <Rich text={f.a} />
                    {f.q.startsWith("Quanto") ? (
                      <>
                        {" "}
                        <a
                          href={MP_FEES_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-primary-text underline"
                        >
                          Ver taxas
                        </a>
                      </>
                    ) : null}
                  </p>
                </details>
              ))}
            </div>

            <div className="mb-3 flex items-center gap-3 rounded-2xl border border-line bg-white/70 px-4 py-3">
              <IconTile name="pix" tint="teal" />
              <p className="text-sm font-semibold">
                <strong>Prefere sem Mercado Pago?</strong> Escolha <strong>Pix próprio</strong>: o cliente paga na sua
                chave e manda o comprovante, que o Bubbly confere.
              </p>
            </div>
            <p className="pb-2 text-center text-sm font-semibold text-muted">
              Os nomes dos menus do Mercado Pago podem mudar. Conferido em dezembro de 2026.
            </p>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function Step({
  n,
  step,
  status,
  open,
  onToggle,
  active,
  connectHref,
}: {
  n: number;
  step: MpGuideStep;
  status: ReturnType<typeof mpGuideStatus>;
  open: boolean;
  onToggle: () => void;
  active: boolean;
  connectHref: string;
}) {
  const done = status === "done";
  const bodyId = `mp-guia-${step.id}`;
  return (
    <li
      className={`overflow-hidden rounded-[1.4rem] border ${done ? "border-ok/25 bg-ok-bg/40" : "border-line bg-white"}`}
    >
      <button
        data-ajuda=""
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span
          aria-hidden="true"
          className={`grid size-8 shrink-0 place-content-center rounded-full font-bold ${
            done ? "bg-ok text-white" : "bg-soft text-primary-text"
          }`}
        >
          {done ? <Icon name="check" size={16} /> : n}
        </span>
        <span className="grid min-w-0 flex-1">
          <span className="font-bold">{step.title}</span>
          {!done ? <span className="text-sm font-semibold text-muted">{step.hint}</span> : null}
        </span>
        {done ? (
          <span className="shrink-0 rounded-full bg-ok-bg px-2.5 py-1 text-xs font-bold text-ok">
            {step.id === "conectar" ? "Conectado" : "Feito"}
          </span>
        ) : status === "check" ? (
          <span className="shrink-0 rounded-full bg-wait-bg px-2.5 py-1 text-xs font-bold text-wait">
            Confira no app
          </span>
        ) : null}
        {status === "todo" ? <span className="sr-only">a fazer</span> : null}
        <Icon
          name="chevronUp"
          size={18}
          className={`shrink-0 text-muted transition-transform ${open ? "" : "rotate-180"}`}
        />
      </button>
      {open ? (
        <div id={bodyId} className="grid gap-3 px-4 pb-4">
          {step.path ? (
            <div>
              <p className="pb-1.5 text-sm font-semibold text-muted">No app do Mercado Pago:</p>
              <p className="flex flex-wrap items-center gap-1 text-sm font-bold">
                {step.path.map((p, i) => (
                  <span key={p} className="flex items-center gap-1">
                    {i > 0 ? (
                      <span aria-hidden="true" className="text-muted">
                        ›
                      </span>
                    ) : null}
                    <span className="rounded-lg bg-soft px-2 py-0.5 text-primary-text">{p}</span>
                  </span>
                ))}
              </p>
            </div>
          ) : null}
          <ol className="grid gap-2">
            {step.items.map((it, i) => (
              <li key={it} className="grid grid-cols-[24px_1fr] gap-2 text-base font-semibold">
                <span
                  aria-hidden="true"
                  className="mt-0.5 grid size-6 place-content-center rounded-full bg-soft text-xs font-bold text-primary-text"
                >
                  {String.fromCharCode(97 + i)}
                </span>
                <span>
                  <Rich text={it} />
                </span>
              </li>
            ))}
          </ol>
          {step.tips.map((t) => (
            <p
              key={t.text}
              className={`flex gap-2 rounded-2xl px-3 py-2.5 text-sm font-semibold ${
                t.tone === "good" ? "bg-ok-bg text-ok" : "bg-wait-bg text-wait"
              }`}
            >
              <Icon name={t.tone === "good" ? "sparkles" : "alert"} size={16} className="mt-0.5 shrink-0" />
              <span>{t.text}</span>
            </p>
          ))}
          {step.id === "conta" ? (
            <Botao
              como="a"
              href={MP_SITE}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-glass flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-bold"
            >
              <Icon name="external" size={18} />
              Abrir o Mercado Pago
            </Botao>
          ) : null}
          {step.id === "conectar" && !active ? (
            <Botao
              como="a"
              href={connectHref}
              className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full px-4 font-bold"
            >
              <Icon name="link" size={18} />
              Conectar Mercado Pago
            </Botao>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
