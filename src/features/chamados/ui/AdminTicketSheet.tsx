"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { SHEET_SCROLL, sheetClass, SidePanelClose, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { SUPPORT_MAX_LEN } from "@/features/support/rules";
import { SupportThread } from "@/features/support/ui/SupportThread";
import type { AdminTicketDetail, WaStatus } from "../admin";
import { answerTicket, retryTicketMessage } from "../admin-actions";
import type { ManualKind } from "../admin-write";
import { STATUS_LABEL } from "../rules";
import { ticketContext } from "./AdminTickets";
import { SuggestionCard, suggestionView } from "./SuggestionCard";

const SENT: Record<ManualKind, string> = { reply: "Resposta enviada", ask: "Pergunta enviada", resolve: "Chamado concluído" };

/** Chamado no /admin (folha no celular, painel à direita no desktop). Abre pelo ?chamado=. */
export function AdminTicketSheet({ ticket, closeHref }: { ticket: AdminTicketDetail | null; closeHref: string }) {
  const side = useSheetSide();
  const router = useRouter();
  return (
    <Drawer.Root
      direction={side}
      open={Boolean(ticket)}
      onOpenChange={(open) => !open && router.replace(closeHref, { scroll: false })}
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto h-[88dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none", "sheet z-50 flex flex-col")}
        >
          <SidePanelClose />
          {ticket ? <TicketBody key={ticket.number} ticket={ticket} /> : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function TicketBody({ ticket }: { ticket: AdminTicketDetail }) {
  return (
    <>
      <div className="px-5 pb-3 md:px-0">
        <Drawer.Title className="pr-12 text-xl font-bold leading-tight">{ticket.title}</Drawer.Title>
        <Drawer.Description className="text-sm font-semibold text-muted">
          {ticketContext(ticket)} · {STATUS_LABEL[ticket.status]}
        </Drawer.Description>
      </div>
      <div className={`${SHEET_SCROLL} flex flex-col gap-3`}>
        <SuggestionCard status={ticket.status} suggestion={ticket.suggestion} />
        {ticket.summary ? (
          <div className="shrink-0 rounded-2xl bg-surface p-4">
            <h3 className="font-bold">Resumo da Bubbly</h3>
            <p className="text-sm font-semibold text-muted">{ticket.summary}</p>
          </div>
        ) : null}
        <SupportThread
          me="team"
          label={`Conversa do chamado #${ticket.number}`}
          empty="Sem mensagens."
          messages={ticket.messages.map((m) => ({
            ...m,
            createdAt: m.createdAt.toISOString(),
            note: m.waStatus === "none" ? null : <WaNote id={m.id} status={m.waStatus} noRetry={m.noRetry} />,
          }))}
          className="shrink-0"
        />
        <AnswerForm
          number={ticket.number}
          hasAccount={ticket.tenantId !== null}
          hasPhone={ticket.phone !== null}
          inApp={ticket.inApp}
          resolved={ticket.status === "resolved"}
          tucked={suggestionView(ticket.suggestion, ticket.status) === "ready"}
        />
        {ticket.phone && !ticket.inApp ? (
          <a
            href={`https://wa.me/${ticket.phone.replace(/\D/g, "")}`}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 shrink-0 items-center justify-center text-sm font-bold text-primary-text"
          >
            Abrir no WhatsApp
          </a>
        ) : null}
      </div>
    </>
  );
}

const WA_LABEL: Record<Exclude<WaStatus, "none">, string> = {
  pending: "Na fila do WhatsApp",
  sending: "Na fila do WhatsApp",
  sent: "Enviado no WhatsApp",
  failed: "Falhou no WhatsApp",
  skipped: "A pessoa pediu para parar",
};

/** Selo do envio sob cada aviso; a falha oferece reenviar. */
function WaNote({ id, status, noRetry }: { id: string; status: Exclude<WaStatus, "none">; noRetry?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const retry = () =>
    start(async () => {
      const res = await retryTicketMessage(id).catch(() => null);
      if (!res?.ok) return void notify.error(res ? res.code : "NETWORK");
      notify.success("Na fila para enviar");
      router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-x-2 px-1 text-xs font-semibold text-muted">
      <span className={status === "failed" ? "text-fail" : undefined}>{WA_LABEL[status]}</span>
      {status === "failed" && !noRetry ? (
        <button type="button" onClick={retry} disabled={pending} className="min-h-11 font-bold underline disabled:opacity-60">
          {pending ? "Enviando…" : "Enviar de novo"}
        </button>
      ) : null}
      {status === "failed" && !noRetry ? <p className="basis-full">Pode ter saído: confira no WhatsApp antes de reenviar.</p> : null}
    </div>
  );
}

const FIELD = "w-full resize-none rounded-2xl border border-line bg-bg px-3 py-2.5 text-base font-semibold";

/**
 * Responder ou pedir informação num campo; concluir troca o campo pela nota, na mesma folha. O texto só sai do
 * campo quando o servidor confirma. Num chamado resolvido o formulário some, a não ser que ainda tenha texto não
 * enviado (resolvido em outra aba): ele fica à vista para copiar.
 */
function AnswerForm({
  number,
  hasAccount,
  hasPhone,
  inApp,
  resolved,
  tucked,
}: {
  number: number;
  hasAccount: boolean;
  hasPhone: boolean;
  inApp: boolean;
  resolved: boolean;
  /** Há uma sugestão para aprovar: o envio manual fica atrás de um toque. */
  tucked: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [closing, setClosing] = useState(false);
  const [opened, setOpened] = useState(false);
  const [pending, start] = useTransition();
  const blocked = pending || resolved || !text.trim();
  /** Voltou da nota: o foco retorna ao botão que a abriu, quando ele reaparece. */
  const returning = useRef(false);
  const concludeRef = (el: HTMLButtonElement | null) => {
    if (!el || !returning.current) return;
    returning.current = false;
    el.focus();
  };

  function send(kind: ManualKind) {
    const body = (kind === "resolve" ? note : text).trim();
    if (!body) return;
    start(async () => {
      const res = await answerTicket({ number, kind, body }).catch(() => null);
      if (!res?.ok) {
        if (res?.code === "TICKET_CLOSED") {
          // Texto próprio: o do catálogo fala com o salão. A tela atualiza e mostra a situação de agora
          notify.problem("Esse chamado já foi concluído", hasAccount ? "A pessoa pode reabrir pelo app." : undefined);
          router.refresh();
          return;
        }
        // Sem "Tentar de novo" no aviso: reenviaria o texto de antes; o texto e os botões continuam na tela
        notify.error(res ? res.code : "NETWORK");
        return;
      }
      if (kind === "resolve") {
        setNote("");
        setClosing(false);
      } else setText("");
      notify.success(SENT[kind]);
      router.refresh();
    });
  }

  if (resolved && !text && !(closing && note)) return null;

  if (closing) {
    return (
      <div className="grid shrink-0 gap-2">
        <h3 className="font-bold">Concluir chamado #{number}</h3>
        <label className="grid gap-1 text-sm font-bold">
          Nota de conclusão
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            readOnly={pending}
            maxLength={SUPPORT_MAX_LEN}
            rows={3}
            autoFocus
            className={FIELD}
          />
        </label>
        <p className="px-1 text-xs font-semibold text-muted">
          {resolved ? "Este chamado já está concluído." : "A nota fica no chamado e a pessoa consegue ler."}
        </p>
        <Botao
          type="button"
          onClick={() => send("resolve")}
          disabled={pending || resolved || !note.trim()}
          className="btn-tint min-h-12 rounded-2xl px-4 font-bold disabled:opacity-60"
        >
          Concluir
        </Botao>
        <Botao
          type="button"
          onClick={() => {
            returning.current = true;
            setClosing(false);
          }}
          disabled={pending}
          className="btn-glass min-h-12 rounded-2xl px-4 font-bold disabled:opacity-60"
        >
          Voltar
        </Botao>
      </div>
    );
  }

  const conclude = (
    <Botao
      ref={concludeRef}
      type="button"
      onClick={() => setClosing(true)}
      disabled={pending || resolved}
      className="btn-tint min-h-12 rounded-2xl px-4 font-bold disabled:opacity-60"
    >
      Concluir chamado
    </Botao>
  );

  // Quem já começou a escrever continua vendo o campo quando a sugestão chega
  if (tucked && !opened && !text) {
    return (
      <div className="grid shrink-0 gap-2">
        <button
          type="button"
          onClick={() => setOpened(true)}
          className="flex min-h-11 items-center justify-center text-sm font-bold text-primary-text"
        >
          Responder de outro jeito
        </button>
        {conclude}
      </div>
    );
  }

  return (
    <div className="grid shrink-0 gap-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        readOnly={pending}
        maxLength={SUPPORT_MAX_LEN}
        rows={3}
        aria-label={`Sua mensagem no chamado #${number}`}
        placeholder="Escreva sua mensagem"
        className={FIELD}
      />
      <p className="px-1 text-xs font-semibold text-muted">
        {resolved
          ? "Este chamado já está concluído."
          : !inApp
            ? "Sem acesso ao sistema: vai pelo WhatsApp."
            : hasPhone
              ? "Ela lê e responde no sistema. No WhatsApp vai só o aviso."
              : "Ela lê e responde no sistema."}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Botao type="button" onClick={() => send("reply")} disabled={blocked} className="btn-glass min-h-12 rounded-2xl px-3 font-bold disabled:opacity-60">
          Responder
        </Botao>
        <Botao type="button" onClick={() => send("ask")} disabled={blocked} className="btn-glass min-h-12 rounded-2xl px-3 font-bold disabled:opacity-60">
          Pedir informação
        </Botao>
      </div>
      {conclude}
    </div>
  );
}
