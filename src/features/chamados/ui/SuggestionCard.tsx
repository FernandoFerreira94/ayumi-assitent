"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { SUPPORT_MAX_LEN } from "@/features/support/rules";
import type { ErrorCode } from "@/lib/errors";
import { approveSuggestionAction, rejectSuggestionAction } from "../admin-actions";
import type { Suggestion } from "../agente/runs";
import type { Fix } from "../agente/rules";
import type { TicketStatus } from "../rules";

const FIX_TEXT: Record<Fix, string> = {
  reenviar_confirmacoes: "Vai mandar de novo as confirmações que falharam",
  link_senha: "Vai mandar à dona o link para criar uma senha nova",
};
/** A tela ficou para trás do servidor: atualiza e mostra a situação de agora. */
const OUTDATED: ReadonlySet<ErrorCode> = new Set<ErrorCode>(["SUGGESTION_STALE", "FIX_UNAVAILABLE", "NOT_FOUND", "TICKET_CLOSED"]);
/** Investigações por chamado: depois disso não há nova. */
const MAX_RUNS = 3;

type View = "running" | "failed" | "redo" | "answer_here" | "team_only" | "ready";

/** O que o cartão mostra; `null` = nada (sem investigação, sugestão já decidida ou chamado resolvido). */
export function suggestionView(s: Suggestion | null, status: TicketStatus): View | null {
  if (!s || status === "resolved") return null;
  if (s.status !== "done") return s.status;
  if (s.decision !== "waiting") return null;
  // Só há investigação nova com o chamado em aberto
  if (s.stale) return s.runs < MAX_RUNS && status === "open" ? "redo" : "answer_here";
  return s.result === "so_equipe" ? "team_only" : "ready";
}

const NOTICE: Partial<Record<View, string>> = {
  running: "A Bubbly está investigando…",
  failed: "Não consegui investigar. Responda por aqui.",
  redo: "A pessoa escreveu de novo. A sugestão vai ser refeita.",
  answer_here: "A pessoa escreveu de novo. Responda por aqui.",
};

const sameText = (a: string, b: string) => a.replace(/\r\n/g, "\n").trim() === b.replace(/\r\n/g, "\n").trim();
const FOCUS = "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary";
const FIELD = "min-h-24 w-full resize-none rounded-2xl border border-line px-3 py-2.5 text-base font-semibold [field-sizing:content]";

/**
 * Sugestão do agente no topo do chamado. Fica montado mesmo sem nada a mostrar: o texto que o dono editou
 * sobrevive à atualização da tela depois de uma recusa.
 */
export function SuggestionCard({
  status,
  suggestion: s,
}: {
  status: TicketStatus;
  suggestion: Suggestion | null;
}) {
  const router = useRouter();
  const [edit, setEdit] = useState<string | null>(null);
  /** Investigação já aprovada ou descartada: some antes de a tela nova chegar, sem segundo envio. */
  const [decided, setDecided] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (s && decided === s.id) return null;
  const view = suggestionView(s, status);
  if (!view && edit === null) return null;

  const text = edit ?? s?.draft ?? "";
  const edited = edit !== null && !sameText(edit, s?.draft ?? "");
  const diagnosis = view === "ready" || view === "team_only" ? s : null;

  function decide(runId: string, action: () => ReturnType<typeof rejectSuggestionAction>, done: string) {
    start(async () => {
      const res = await action().catch(() => null);
      if (!res?.ok) {
        const code = res ? res.code : "NETWORK";
        // O texto do catálogo para chamado encerrado fala com o salão
        if (code === "TICKET_CLOSED") notify.problem("Esse chamado já foi resolvido.", "A pessoa pode reabrir pelo app.");
        else notify.error(code);
        if (OUTDATED.has(code)) router.refresh();
        return;
      }
      setEdit(null);
      setDecided(runId);
      notify.success(done);
      router.refresh();
    });
  }

  return (
    <section aria-label="Sugestão da Bubbly" className="grid shrink-0 gap-2 rounded-2xl bg-surface p-4">
      <h3 className="font-bold">Sugestão da Bubbly</h3>
      {view && NOTICE[view] ? (
        <p role="status" className="text-sm font-semibold text-muted">
          {NOTICE[view]}
        </p>
      ) : null}

      {diagnosis ? (
        <>
          <p className="text-sm font-semibold">{diagnosis.cause}</p>
          {diagnosis.result === "defeito" && diagnosis.failingSalons >= 3 ? (
            <p className="rounded-xl bg-wait-bg px-3 py-2 text-sm font-bold text-wait">
              Outros {diagnosis.failingSalons} salões também tiveram falhas nas últimas 24 h
            </p>
          ) : null}
          {diagnosis.lines.length ? (
            // Sem resposta sugerida, as conferências são o conteúdo: já abertas
            <details key={diagnosis.id} open={view === "team_only"}>
              <summary className={`min-h-11 cursor-pointer py-3 text-sm font-bold text-primary-text ${FOCUS}`}>
                O que foi conferido
              </summary>
              <ul className="grid list-disc gap-1 pl-5 text-sm font-semibold text-muted">
                {diagnosis.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}

      {view === "team_only" ? <p className="text-sm font-bold">Este assunto é com você.</p> : null}

      {view === "ready" && s ? (
        <>
          {s.fix ? <p className="rounded-xl bg-soft px-3 py-2 text-sm font-bold">{FIX_TEXT[s.fix]}</p> : null}
          <label className="grid gap-1 text-sm font-bold">
            Resposta sugerida
            <textarea
              value={text}
              onChange={(e) => setEdit(e.target.value)}
              readOnly={pending}
              maxLength={SUPPORT_MAX_LEN}
              rows={4}
              className={FIELD}
            />
          </label>
          {s.result === "resolvido" || s.result === "nada_errado" ? (
            <p className="px-1 text-xs font-semibold text-muted">O envio termina com &quot;Deu certo por aí?&quot;.</p>
          ) : null}
          <button
            type="button"
            onClick={() => decide(s.id, () => approveSuggestionAction({ runId: s.id, body: text.trim() }), "Resposta enviada")}
            disabled={pending || !text.trim()}
            aria-busy={pending}
            className={`btn-tint min-h-12 rounded-2xl px-4 font-bold disabled:opacity-60 ${FOCUS}`}
          >
            {edited ? "Enviar com a minha edição" : "Aprovar e enviar"}
          </button>
          <button
            type="button"
            onClick={() => decide(s.id, () => rejectSuggestionAction(s.id), "Sugestão descartada")}
            disabled={pending}
            className={`btn-glass min-h-12 rounded-2xl px-4 font-bold disabled:opacity-60 ${FOCUS}`}
          >
            Descartar
          </button>
        </>
      ) : null}

      {view !== "ready" && edit !== null ? (
        // A sugestão deixou de valer: o que foi escrito fica à vista para copiar
        <label className="grid gap-1 text-sm font-bold">
          O que você escreveu
          <textarea value={edit} readOnly rows={3} className={FIELD} />
        </label>
      ) : null}
    </section>
  );
}
