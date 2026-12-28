"use client";

import { useActionState, useEffect, useState } from "react";
import { useSalvo } from "@/components/feedback/useSalvo";
import { Botao } from "@/components/ui/Botao";
import { SaveButton } from "@/components/feedback/SaveButton";
import { SHEET_SCROLL } from "@/components/ui/AdaptiveSheet";
import { notify } from "@/components/feedback/toast";
import { Switch } from "@/components/ui/Switch";
import type { ActionResult } from "@/lib/errors";
import { saveMessage } from "./actions";
import { OFF_CONSEQUENCE, REPLY_TABS } from "./center";
import type { MessageSettings } from "./core";
import { SAMPLE, sampleNow, type MessageDraft } from "./preview";
import { InsertBar, keepFocus, TemplateField, useTemplateField } from "./TemplateField";
import { varsFor } from "./template-insert";
import { DEFAULT_REPLY, replyText, TEMPLATE_MAX, type ReplyKind, type SalonMessageOpts } from "./text";

const savedReplies = (s: MessageSettings): Record<ReplyKind, string> => ({
  confirm: s.replyConfirm ?? DEFAULT_REPLY.confirm,
  reschedule: s.replyReschedule ?? DEFAULT_REPLY.reschedule,
  cancel: s.replyCancel ?? DEFAULT_REPLY.cancel,
});

/** Folha das respostas: o liga/desliga vale na hora; tocar numa das três troca o conteúdo da mesma folha pelo texto. */
export function RepliesEditor({
  s,
  salon,
  panel,
  onToggle,
  onDraft,
  onClose,
  onSaved,
}: {
  s: MessageSettings;
  salon: SalonMessageOpts;
  panel: boolean;
  onToggle: (on: boolean) => void;
  onDraft?: (d: MessageDraft & { dirty: boolean }) => void;
  onClose: () => void;
  onSaved: (s: MessageSettings) => void;
}) {
  const [replies, setReplies] = useState(() => savedReplies(s));
  const [editing, setEditing] = useState<ReplyKind | null>(null);
  const kind = editing ?? "confirm";
  const field = useTemplateField({
    value: replies[kind],
    onChange: (v) => setReplies((r) => ({ ...r, [kind]: v })),
    vars: varsFor("replies"),
  });

  const text = (k: ReplyKind) => replyText(k, SAMPLE, sampleNow, { ...salon, replies: { [k]: replies[k] } });
  const preview = text(kind);
  const dirty = REPLY_TABS.some((t) => replies[t.kind] !== savedReplies(s)[t.kind]);

  useEffect(() => {
    onDraft?.({ key: "replies", on: s.replyOn, preview, tab: kind, confirmed: false, dirty });
  }, [onDraft, s.replyOn, preview, kind, dirty]);

  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (_prev: ActionResult | null, fd: FormData) => {
    const res = await saveMessage("replies", fd).catch(() => null);
    if (!res) {
      notify.error("UNKNOWN");
      return null;
    }
    if (res.ok) {
      await salvo("Mensagem salva");
      const own = (k: ReplyKind) => {
        const t = replies[k].trim();
        return t && t !== DEFAULT_REPLY[k] ? t : null;
      };
      onSaved({ ...s, replyConfirm: own("confirm"), replyReschedule: own("reschedule"), replyCancel: own("cancel") });
      setEditing(null);
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const invalid = !!state && !state.ok && state.code === "VALIDATION";

  /** Sair sem salvar volta ao texto salvo: a lista nunca mostra o que não foi gravado. */
  function back() {
    setReplies(savedReplies(s));
    setEditing(null);
  }

  const link = "min-h-11 rounded-full px-2 text-sm font-bold text-primary-text";
  const scroll = panel ? "grid content-start gap-3" : `${SHEET_SCROLL} grid content-start gap-3`;

  if (editing === null)
    return (
      <div className={scroll}>
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-soft px-4 py-3">
          <div className="min-w-0">
            <p className="font-bold">Responder sozinho</p>
            <p className="text-sm font-semibold text-muted">Vale para o 1º e o 2º aviso</p>
          </div>
          <Switch checked={s.replyOn} onChange={onToggle} label="Responder sozinho" />
        </div>
        {s.replyOn ? null : <p className="text-sm font-semibold text-muted">{OFF_CONSEQUENCE.replies}</p>}
        <ul className="grid">
          {REPLY_TABS.map((t) => (
            <li key={t.kind} className="border-t border-line first:border-t-0">
              <button
                type="button"
                onClick={() => setEditing(t.kind)}
                aria-label={`Editar ${t.label}`}
                className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left"
              >
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="font-bold">{t.label}</span>
                  <span className="line-clamp-2 text-sm font-semibold text-muted">{text(t.kind)}</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-muted/60">
                  ›
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="text-sm font-semibold text-muted">Toque em uma para mudar o texto.</p>
      </div>
    );

  const tab = REPLY_TABS.find((t) => t.kind === editing)!;
  return (
    <form action={action} className={panel ? "grid content-start gap-3" : "flex min-h-0 flex-col"} noValidate>
      <input type="hidden" name="on" value={s.replyOn ? "1" : ""} />
      {REPLY_TABS.map((t) => (
        <input key={t.kind} type="hidden" name={t.kind} value={replies[t.kind]} />
      ))}
      <div className={scroll}>
        <button type="button" onClick={back} className={`${link} -ml-2 justify-self-start`}>
          ‹ Respostas do cliente
        </button>
        <TemplateField field={field} label={`Resposta ${tab.label}`} invalid={invalid} />
        <InsertBar field={field} />
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          {replies[editing] !== DEFAULT_REPLY[editing] ? (
            <button
              type="button"
              onClick={() => setReplies({ ...replies, [editing]: DEFAULT_REPLY[editing] })}
              className={`${link} text-muted underline`}
            >
              Voltar ao texto original
            </button>
          ) : null}
        </div>
        {invalid ? (
          <p role="alert" className="text-sm font-semibold text-fail">
            O texto pode ter até {TEMPLATE_MAX} caracteres.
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
