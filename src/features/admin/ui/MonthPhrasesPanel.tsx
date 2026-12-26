"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { approveMonthAction, regenerateMonthAction, savePhraseAction } from "@/features/owner-notices/month-actions";
import { monthName } from "@/features/owner-notices/month-name";
import type { NoticeMonth } from "@/features/owner-notices/months";
import {
  BANKS,
  fillHello,
  GREETING_BANK,
  MAX_GENERATIONS,
  phraseProblem,
  type BankKey,
} from "@/features/owner-notices/phrases";
import { dayEndText, morningText, weekFallback, type NoticeText } from "@/features/owner-notices/texts";
import { messageFor, type ActionResult } from "@/lib/errors";
import { TONE_CLASS } from "./format";
import { AdminBlock, AdminBlockBody, adminRows } from "./AdminBlock";
import { adminInput } from "./styles";

const NAME = "Ana";
const SALON = "Studio Exemplo";

/* Os avisos de exemplo saem dos mesmos montadores que o worker usa, com nome e números inventados. */
const morning = (line: string, hello: string) =>
  morningText(line, hello, {
    names: ["Bia", "Carla", "Duda"],
    firstTime: "09:00",
    confirmed: 2,
    pending: 1,
    reschedule: 0,
    cancel: 0,
    birthdays: [],
  });
const dayEnd = (line: string, title: string) =>
  dayEndText(
    line,
    title,
    { served: 5, noShow: 0, cancelled: 1, reschedule: 0 },
    { off: false, count: 3, firstTime: "09:00" },
  );
const week = (opener: string, tip: string): NoticeText => ({
  title: "Seu roteiro da semana 🗓️",
  body: weekFallback(
    [
      { date: "", label: "Seg", off: false, count: 3, holiday: null },
      { date: "", label: "Ter", off: false, count: 0, holiday: null },
    ],
    opener,
    tip,
  ),
});

const GROUPS: { key: BankKey; title: string; preview: (phrase: string) => NoticeText }[] = [
  { key: "hello.manha", title: "Bom dia", preview: (p) => morning("Seu dia está organizado.", fillHello(p, NAME)) },
  { key: "opener", title: "Dia com clientes", preview: (p) => morning(p, `Bom dia, ${NAME}!`) },
  { key: "empty", title: "Agenda livre", preview: (p) => morningText(p, `Bom dia, ${NAME}!`, null) },
  { key: "dayEnd", title: "Fim do expediente", preview: (p) => dayEnd(p, "Fim do expediente ✨") },
  { key: "hello.noite", title: "Boa noite", preview: (p) => dayEnd("Bom descanso.", `${fillHello(p, NAME)} 🌙`) },
  { key: "dayEndLate", title: "Depois das 19h", preview: (p) => dayEnd(p, `Boa noite, ${NAME}! 🌙`) },
  { key: "weekOpener", title: "Semana", preview: (p) => week(p, "Confira os horários livres.") },
  { key: "weekTip", title: "Dica da semana", preview: (p) => week("Semana nova chegando!", p) },
];

type Group = {
  id: string;
  title: string;
  rule: BankKey | "greeting";
  min: number;
  phrases: string[];
  preview: (phrase: string) => NoticeText;
};

function groupsOf(data: NoticeMonth, dates: { date: string; name: string }[]): Group[] {
  return [
    ...GROUPS.map((g) => ({
      id: g.key,
      title: g.title,
      rule: g.key,
      min: BANKS[g.key].min,
      phrases: data.phrases.banks[g.key] ?? [],
      preview: g.preview,
    })),
    ...dates.map((d) => ({
      id: d.date,
      title: d.name,
      rule: "greeting" as const,
      min: GREETING_BANK.min,
      phrases: data.phrases.greetings[d.date] ?? [],
      preview: (p: string) => ({ title: "Mensagem para as clientes", body: p.replaceAll("{salao}", SALON) }),
    })),
  ];
}

/** Roda a action numa transição; queda de rede vira o mesmo formato de erro. */
function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  function run(action: () => Promise<ActionResult>, onDone: (res: ActionResult) => void) {
    start(async () => {
      const res = await action().catch((): ActionResult => ({ ok: false, code: "NETWORK" }));
      if (res.ok || res.code === "PHRASE_STALE") router.refresh();
      onDone(res);
    });
  }
  return [pending, run] as const;
}

const failureText = (res: Extract<ActionResult, { ok: false }>) =>
  res.code === "PHRASE_REJECTED" && res.field ? res.field : messageFor(res.code);

const smallButton = "min-h-11 rounded-2xl px-4 font-bold disabled:opacity-60";

function Phrase({ month, group, index }: { month: string; group: Group; index: number }) {
  const saved = group.phrases[index]!;
  const [mode, setMode] = useState<"read" | "edit" | "remove">("read");
  const [text, setText] = useState(saved);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, run] = useAction();
  const problem = mode === "edit" ? phraseProblem(group.rule, text.trim()) : null;
  const shown = problem ?? failure;
  const errorId = `erro-${group.id}-${index}`;

  function save(next: string | null) {
    setFailure(null);
    run(
      () => savePhraseAction({ month, group: group.id, index, expected: saved, text: next }),
      (res) => {
        if (!res.ok) return setFailure(failureText(res));
        notify.success(next === null ? "Frase removida" : "Frase salva");
        setMode("read");
      },
    );
  }
  function close() {
    setMode("read");
    setText(saved);
    setFailure(null);
  }

  return (
    <li className="grid gap-2 border-t border-line py-2">
      {mode === "edit" ? (
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setFailure(null);
          }}
          aria-label="Texto da frase"
          aria-invalid={!!shown}
          aria-describedby={shown ? errorId : undefined}
          rows={group.rule === "greeting" ? 5 : 3}
          className={`${adminInput} py-3`}
        />
      ) : (
        <div className="flex items-start gap-1">
          <p className="min-w-0 flex-1 whitespace-pre-wrap break-words py-2.5 font-semibold">{saved}</p>
          <button
            type="button"
            onClick={() => setMode("edit")}
            aria-label={`Editar: ${saved}`}
            title="Editar"
            className="grid size-11 shrink-0 place-content-center rounded-xl text-primary-text hover:bg-soft"
          >
            <Icon name="pencil" size={18} />
          </button>
          <button
            type="button"
            onClick={() => setMode("remove")}
            aria-label={`Remover: ${saved}`}
            title="Remover"
            className="grid size-11 shrink-0 place-content-center rounded-xl text-fail hover:bg-fail-bg"
          >
            <Icon name="trash" size={18} />
          </button>
        </div>
      )}
      {shown ? (
        <p id={errorId} role="alert" className="text-sm font-bold text-fail">
          {shown}
        </p>
      ) : null}
      {mode === "read" ? null : (
        <div className="flex flex-wrap gap-2">
          <Botao
            type="button"
            onClick={() => save(mode === "edit" ? text.trim() : null)}
            disabled={pending || !!problem}
            className={`btn-tint ${smallButton}`}
          >
            {mode === "edit" ? "Salvar frase" : "Remover frase"}
          </Botao>
          <Botao type="button" onClick={close} disabled={pending} className={`btn-glass ${smallButton}`}>
            Cancelar
          </Botao>
        </div>
      )}
    </li>
  );
}

function GroupCard({ month, group, open }: { month: string; group: Group; open: boolean }) {
  const short = group.phrases.length < group.min;
  const preview = group.phrases[0] ? group.preview(group.phrases[0]) : null;
  return (
    <details open={open} className="group px-4">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 py-2 [&::-webkit-details-marker]:hidden">
        <span className="grid min-w-0 flex-1">
          <h3 className="font-bold">{group.title}</h3>
          {short ? (
            <span className="text-sm font-bold text-wait">Com poucas frases, este grupo usa as fixas.</span>
          ) : null}
        </span>
        <span className="rounded-full bg-soft px-2.5 text-sm font-bold text-primary-text tabular-nums">
          {group.phrases.length}
        </span>
        <Icon name="chevronRight" size={18} className="shrink-0 text-muted transition-transform group-open:rotate-90" />
      </summary>
      <div className="grid gap-2 pb-3">
        {preview ? (
          <figure className="grid gap-1 rounded-2xl bg-bg p-3">
            <figcaption className="text-xs font-bold text-muted">Como chega (exemplo)</figcaption>
            <p className="font-bold">{preview.title}</p>
            <p className="whitespace-pre-line text-sm font-semibold text-muted">{preview.body}</p>
          </figure>
        ) : null}
        <ul>
          {group.phrases.map((p, index) => (
            // A chave leva o texto: depois de salvar ou remover, a linha recomeça limpa
            <Phrase key={`${index}:${p}`} month={month} group={group} index={index} />
          ))}
        </ul>
      </div>
    </details>
  );
}

/** Botão de gerar: primeira vez direto; "Gerar de novo" avisa antes que troca as frases. */
function Generate({ month, data, replaces }: { month: string; data: NoticeMonth | null; replaces: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, run] = useAction();
  const left = MAX_GENERATIONS - (data?.generations ?? 0);
  const name = monthName(month);

  function generate() {
    setFailure(null);
    run(
      () => regenerateMonthAction({ month }),
      (res) => {
        setConfirming(false);
        if (res.ok) notify.success(`Frases de ${name} geradas`, "Leia e aprove.");
        else setFailure(failureText(res));
      },
    );
  }

  if (left <= 0)
    return <p className="text-sm font-bold text-muted">As {MAX_GENERATIONS} gerações deste mês já foram usadas.</p>;
  return (
    <div className="grid justify-items-start gap-2">
      {failure ? (
        <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-bold text-fail">
          {failure}
        </p>
      ) : null}
      {confirming ? (
        <>
          <p className="text-sm font-bold">
            Troca as frases de {name} por novas e pede sua aprovação outra vez.{" "}
            {left === 1 ? "Resta 1 geração" : `Restam ${left} gerações`} neste mês.
          </p>
          <div className="flex flex-wrap gap-2">
            <Botao type="button" onClick={generate} disabled={pending} className={`btn-tint ${smallButton}`}>
              {pending ? "Gerando…" : "Sim, trocar as frases"}
            </Botao>
            <Botao
              type="button"
              onClick={() => setConfirming(false)}
              disabled={pending}
              className={`btn-glass ${smallButton}`}
            >
              Cancelar
            </Botao>
          </div>
        </>
      ) : (
        <Botao
          type="button"
          onClick={replaces ? () => setConfirming(true) : generate}
          disabled={pending}
          className={`${data ? "btn-glass" : "btn-tint"} flex items-center gap-2 ${smallButton}`}
        >
          <Icon name="refresh" size={18} />
          {pending ? "Gerando…" : data ? "Gerar de novo" : `Gerar as frases de ${name}`}
        </Botao>
      )}
    </div>
  );
}

function situation(data: NoticeMonth, hasPhrases: boolean): { label: string; tone: keyof typeof TONE_CLASS } {
  if (data.running) return { label: "Gerando", tone: "info" };
  if (data.approvedAt) return { label: "Aprovado", tone: "ok" };
  return hasPhrases ? { label: "Esperando você", tone: "wait" } : { label: "Falhou", tone: "fail" };
}

export function MonthPhrasesPanel({
  month,
  data,
  dates,
  canGenerateFirst,
  emptyText,
  months = [],
}: {
  /** YYYY-MM que está na tela */
  month: string;
  data: NoticeMonth | null;
  dates: { date: string; name: string }[];
  canGenerateFirst: boolean;
  emptyText: string;
  /** Troca entre o mês a preparar e o mês atual, quando são diferentes */
  months?: { month: string; label: string }[];
}) {
  const [pending, run] = useAction();
  const hasPhrases =
    !!data && (Object.keys(data.phrases.banks).length > 0 || Object.keys(data.phrases.greetings).length > 0);
  const status = data ? situation(data, hasPhrases) : null;
  const canApprove = hasPhrases && !data!.approvedAt && !data!.running;

  function approve() {
    run(
      () => approveMonthAction({ month }),
      (res) =>
        res.ok ? notify.success("Mês aprovado", "As frases já entram nos avisos.") : notify.error(res.code, approve),
    );
  }

  return (
    <div className="group/frases grid grid-cols-1 gap-4">
      {months.length > 1 ? (
        <nav aria-label="Mês" className="flex flex-wrap gap-2">
          {months.map((m) => (
            <Link
              key={m.month}
              href={`/admin/frases?mes=${m.month}`}
              aria-current={m.month === month ? "page" : undefined}
              className={`${m.month === month ? "btn-tint" : "btn-glass"} flex min-h-11 items-center rounded-2xl px-4 font-bold`}
            >
              {m.label}
            </Link>
          ))}
        </nav>
      ) : null}

      <AdminBlock
        id="frases-situacao"
        title="Situação do mês"
        icon="calendar"
        tint="lavender"
        aside={
          status ? (
            <span className={`rounded-full px-2.5 py-0.5 text-sm font-bold ${TONE_CLASS[status.tone]}`}>{status.label}</span>
          ) : null
        }
      >
        <AdminBlockBody>
        {status ? (
          <p className="text-sm font-semibold text-muted">
            {data!.running
              ? "Volte em alguns minutos."
              : data!.approvedAt
                ? "Estas frases entram nos avisos deste mês."
                : hasPhrases
                  ? "Leia, ajuste e aprove. Sem aprovação, valem as frases fixas."
                  : "A última geração não deu certo. Os avisos seguem com as frases fixas."}
          </p>
        ) : (
          <p className="font-semibold text-muted">{emptyText}</p>
        )}
        {!data?.running && (data || canGenerateFirst) ? <Generate month={month} data={data} replaces={hasPhrases} /> : null}
        </AdminBlockBody>
      </AdminBlock>

      {hasPhrases ? (
        <AdminBlock id="frases-grupos" title="Frases por grupo" icon="message" tint="teal">
          <div className={adminRows}>
            {groupsOf(data!, dates).map((g, i) => (
              <GroupCard key={g.id} month={month} group={g} open={i === 0} />
            ))}
          </div>
        </AdminBlock>
      ) : null}

      {/* No celular some enquanto há um campo aberto, para não cobrir o Salvar */}
      {canApprove ? (
        <div className="max-md:group-has-[textarea]/frases:hidden sticky bottom-0 -mx-4 border-t border-line bg-surface px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 md:static md:mx-0 md:justify-self-start md:border-0 md:bg-transparent md:p-0">
          <Botao
            type="button"
            onClick={approve}
            disabled={pending}
            className={`btn-tint w-full md:w-auto md:px-8 ${smallButton} min-h-13`}
          >
            {pending ? "Aprovando…" : "Aprovar o mês"}
          </Botao>
        </div>
      ) : null}
    </div>
  );
}
