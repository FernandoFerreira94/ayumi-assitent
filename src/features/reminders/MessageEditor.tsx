"use client";

import { useActionState, useEffect, useState } from "react";
import { useSalvo } from "@/components/feedback/useSalvo";
import { Botao } from "@/components/ui/Botao";
import { SaveButton } from "@/components/feedback/SaveButton";
import { SHEET_SCROLL } from "@/components/ui/AdaptiveSheet";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import type { ActionResult } from "@/lib/errors";
import { renderTemplate, TEMPLATE_OF_MESSAGE } from "@/features/messaging/templates";
import { saveMessage } from "./actions";
import { isOn } from "./center";
import type { MessageKey, MessageSettings } from "./core";
import { BubbleText } from "./BubbleText";
import { fallbackOf, lockedPart, previewFor, templateOf, type MessageDraft } from "./preview";
import { InsertBar, keepFocus, TemplateField, useTemplateField } from "./TemplateField";
import { varsFor } from "./template-insert";
import { repeatsDayWord, TEMPLATE_MAX, type SalonMessageOpts } from "./text";
import { Aba, Abas } from "@/components/ui/Abas";

const HOUR_PRESETS = [12, 24, 48];
const segment =
  "min-h-11 flex-1 rounded-full px-2 text-sm font-bold text-muted transition-colors aria-checked:bg-primary aria-checked:text-on-primary";

/** Folha de uma mensagem: quando sai (só o 1º aviso) e o texto. Ligar e desligar fica na lista. */
export function MessageEditor({
  k,
  s,
  salon,
  panel,
  official,
  confirmed: confirmedProp,
  onDraft,
  onClose,
  onSaved,
}: {
  k: Exclude<MessageKey, "replies" | "second">;
  s: MessageSettings;
  salon: SalonMessageOpts;
  /** Desktop: editor fixo ao lado da lista; a prévia e o "Prévia para" ficam no celular ao lado */
  panel: boolean;
  /** WhatsApp oficial: fora das 24h sai o texto padrão aprovado pela Meta. */
  official?: boolean;
  /** No painel, quem escolhe "Não confirmou/Já confirmou" é o celular */
  confirmed?: boolean;
  /** Avisa o rascunho a cada mudança (celular ao vivo e aviso de mudança sem salvar) */
  onDraft?: (d: MessageDraft & { dirty: boolean }) => void;
  onClose: () => void;
  onSaved: (s: MessageSettings) => void;
}) {
  const [start] = useState(() => ({ hours: String(s.hours), template: templateOf(k, s) ?? fallbackOf(k) }));
  const on = isOn(k, s);
  const timed = k === "first";
  const [hours, setHours] = useState(start.hours);
  const [custom, setCustom] = useState(!HOUR_PRESETS.includes(s.hours));
  const [template, setTemplate] = useState(start.template);
  const [showPreview, setShowPreview] = useState(false);
  const [ownConfirmed, setConfirmed] = useState(false);
  const confirmed = confirmedProp ?? ownConfirmed;
  const field = useTemplateField({ value: template, onChange: setTemplate, vars: varsFor(k) });

  const preview = previewFor(k, template, salon, confirmed);
  const locked = lockedPart(k, confirmed);
  const dirty = template !== start.template || (timed && hours !== start.hours);

  useEffect(() => {
    onDraft?.({ key: k, on, preview, tab: "confirm", confirmed, dirty });
  }, [onDraft, k, on, preview, confirmed, dirty]);

  const nextSettings = (): MessageSettings => {
    const own = template.trim() && template.trim() !== fallbackOf(k) ? template.trim() : null;
    switch (k) {
      case "booking":
        return { ...s, bookingTemplate: own };
      case "first":
        return { ...s, hours: Number(hours), reminderTemplate: own, secondTemplate: own };
      case "deposit":
        return { ...s, depositTemplate: own };
      case "reschedule":
        return { ...s, rescheduleTemplate: own };
      case "cancel":
        return { ...s, cancelTemplate: own };
    }
  };

  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (_prev: ActionResult | null, fd: FormData) => {
    const res = await saveMessage(k, fd).catch(() => null);
    if (!res) {
      notify.error("UNKNOWN");
      return null;
    }
    if (res.ok) {
      await salvo("Mensagem salva");
      onSaved(nextSettings());
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const err = state && !state.ok && state.code === "VALIDATION" ? state.field : undefined;

  const link = "min-h-11 rounded-full px-2 text-sm font-bold text-primary-text";

  return (
    <form action={action} className={panel ? "grid content-start gap-3" : "flex min-h-0 flex-col"} noValidate>
      <input type="hidden" name="on" value={on ? "1" : ""} />
      <input type="hidden" name="template" value={template} />
      {timed ? <input type="hidden" name="hours" value={hours} /> : null}

      <div className={panel ? "grid content-start gap-3" : `${SHEET_SCROLL} grid content-start gap-3`}>
        {!on ? (
          <p className="rounded-2xl bg-soft px-4 py-2.5 text-sm font-semibold text-muted">
            Desativada: o cliente não recebe. Ligue na lista.
          </p>
        ) : null}

        {timed ? (
          <div className="grid gap-2">
            <p className="text-sm font-bold">Quanto tempo antes</p>
            <Abas
              papel="radiogroup"
              label="Quanto tempo antes"
              value={custom ? "Outro" : hours}
              antes="flex gap-1 rounded-full bg-soft p-1"
            >
              {[...HOUR_PRESETS.map(String), "Outro"].map((v) => {
                const other = v === "Outro";
                const checked = other ? custom : !custom && hours === v;
                return (
                  <Aba
                    key={v}
                    on={checked}
                    role="radio"
                    aria-checked={checked}
                    onClick={() => {
                      setCustom(other);
                      if (!other) setHours(v);
                    }}
                    antes={segment}
                    className="flex-1 px-2 text-sm"
                  >
                    {other ? v : `${v} h`}
                  </Aba>
                );
              })}
            </Abas>
            {custom ? (
              <label className="flex items-center justify-between gap-3 text-sm font-bold">
                Horas antes
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={72}
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  aria-invalid={err === "hours"}
                  className="min-h-11 w-20 rounded-xl border border-line px-3 text-center text-base font-bold tabular-nums"
                />
              </label>
            ) : null}
          </div>
        ) : null}

        {official && TEMPLATE_OF_MESSAGE[k] ? (
          <div>
            <p className="font-bold">Seu texto</p>
            <p className="text-sm font-semibold text-muted">Sai quando o cliente falou com você nas últimas 24h.</p>
          </div>
        ) : null}

        <TemplateField field={field} label="Mensagem" invalid={err === "template"} />
        <InsertBar field={field} />

        <div className="flex flex-wrap items-center justify-between gap-x-2">
          {template !== fallbackOf(k) ? (
            <button type="button" onClick={() => setTemplate(fallbackOf(k))} className={`${link} text-muted underline`}>
              Voltar ao texto original
            </button>
          ) : null}
          {panel ? null : (
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              aria-expanded={showPreview}
              className={link}
            >
              Ver como chega
            </button>
          )}
        </div>

        {showPreview && !panel ? (
          <>
            {timed ? (
              <Abas
                papel="radiogroup"
                label="Prévia para"
                value={String(confirmed)}
                antes="flex gap-1 rounded-full bg-soft p-1"
              >
                {(
                  [
                    [false, "Não confirmou"],
                    [true, "Já confirmou"],
                  ] as const
                ).map(([v, text]) => (
                  <Aba
                    key={text}
                    on={confirmed === v}
                    role="radio"
                    aria-checked={confirmed === v}
                    onClick={() => setConfirmed(v)}
                    antes={segment}
                    className="flex-1 px-2 text-sm"
                  >
                    {text}
                  </Aba>
                ))}
              </Abas>
            ) : null}
            <div className="grid gap-1.5 rounded-2xl bg-chat-bg p-3">
              <p
                className="ml-auto min-w-0 max-w-[94%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-chat-out px-3.5 py-2.5 text-sm font-semibold leading-5"
                aria-live="polite"
              >
                <BubbleText text={preview} salon={salon} />
              </p>
              {locked ? (
                <p className="flex items-start gap-1.5 text-xs font-semibold text-muted">
                  <Icon name="lock" size={14} className="mt-0.5" />
                  <span>Automático: {locked}</span>
                </p>
              ) : null}
            </div>
          </>
        ) : null}

        {official && TEMPLATE_OF_MESSAGE[k] ? (
          <section aria-label="Texto padrão" className="grid gap-2 rounded-3xl border border-line p-4">
            <h3 className="font-bold">Texto padrão</h3>
            <p className="text-sm font-semibold text-muted">
              Sai nos outros casos. É aprovado pela Meta e não dá para editar.
            </p>
            <p className="ml-auto min-w-0 max-w-[94%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-chat-out px-3.5 py-2.5 text-sm font-semibold leading-5">
              {renderTemplate(TEMPLATE_OF_MESSAGE[k]!, {
                nome: "Marina",
                data: "amanhã",
                hora: "15:00",
                servico: "Manicure",
                salao: salon.name ?? "",
                valor: "R$ 40,00",
                link: "o link de pagamento",
              })}
            </p>
          </section>
        ) : null}

        {repeatsDayWord(template) ? (
          <p role="status" className="rounded-2xl bg-wait-bg px-3.5 py-2.5 text-sm font-semibold text-wait">
            O {"{dia}"} já escreve “hoje”, “amanhã” ou a data. Tire o “hoje”/“amanhã” do texto para não repetir (e não
            ficar errado no aviso da véspera).
          </p>
        ) : null}
        {err ? (
          <p role="alert" className="text-sm font-semibold text-fail">
            {err === "hours"
              ? "Escolha entre 1 e 72 horas, mais que o 2º aviso."
              : `O texto pode ter até ${TEMPLATE_MAX} caracteres.`}
          </p>
        ) : null}

        <div onMouseDown={keepFocus} className={`grid items-center gap-2 pt-1 ${panel ? "grid-cols-[1fr_1.7fr]" : ""}`}>
          {panel ? (
            <Botao
              data-ajuda="desfazer-texto"
              type="button"
              onClick={onClose}
              disabled={!dirty}
              className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-50"
            >
              Desfazer
            </Botao>
          ) : null}
          <SaveButton
            pendingLabel="Salvando…"
            savedLabel="Mensagem salva"
            salvar={salvar}
            className="w-full !rounded-full"
          >
            Salvar
          </SaveButton>
        </div>
      </div>

    </form>
  );
}
