"use client";

import { useEffect, useMemo, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { EmptyState } from "@/components/feedback/EmptyState";
import { CampoBusca } from "@/components/ui/CampoBusca";
import { Icon } from "@/components/ui/Icon";
import { SummaryCard, type SummaryTone } from "@/components/ui/SummaryCard";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Dot } from "@/features/team/Dot";
import { formatBRL, formatTime, todayStr } from "@/lib/dates";
import { useIsWide } from "@/lib/use-media";
import { AppointmentCard } from "./AppointmentCard";
import { ProfessionalColumns } from "./ProfessionalColumns";
import {
  byDay,
  byProfessional,
  dayHeading,
  depositGroup,
  DEPOSIT_GROUPS,
  GROUP_LABEL,
  inPeriod,
  inProfessional,
  inSearch,
  PERIOD_LABEL,
  PERIODS,
  summarize,
  type DepositGroup,
  type DepositItem,
  type Period,
  type ProOption,
} from "./deposit-list";
import type { Status } from "./schema";
import { statusLabel } from "./status-label";
import { Aba, Abas } from "@/components/ui/Abas";

export type AgendaItem = DepositItem & {
  minutes: number;
  clientId: string;
  clientPhone: string;
  clientOptedOut?: boolean;
  serviceId: string;
  priceCents: number;
  status: Status;
  cancelAskedAt?: Date | null;
};

const STATUS_LABEL: Partial<Record<Status, string>> = {
  pending_confirmation: "Aguardando confirmação",
  confirmed: "Confirmado",
  done: "Concluído",
  no_show: "Faltou",
};

/** Cor de cada grupo: pago/sinal pago em verde, pedido em âmbar, sem sinal em lavanda. */
const TONE: Record<DepositGroup, { tone: SummaryTone; text: string; icon: "check" | "wallet" | "clock" }> = {
  deposit: { tone: "ok", text: "text-ok", icon: "check" },
  requested: { tone: "wait", text: "text-wait", icon: "clock" },
  none: { tone: "primary", text: "text-primary-text", icon: "wallet" },
  paid: { tone: "ok", text: "text-ok", icon: "check" },
};

/** Frase curta do resumo, embaixo do número. */
const HINT: Record<DepositGroup, string> = {
  deposit: "já entrou de sinal",
  requested: "esperando o cliente",
  none: "a receber no dia",
  paid: "pago tudo",
};

const chip =
  "flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-bold aria-pressed:bg-surface aria-pressed:shadow-sm";

/** Chip de profissional: o escolhido fica escuro. */
const proChip =
  "escolha flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-surface text-sm font-bold [box-shadow:var(--card-shadow)] aria-pressed:bg-fg aria-pressed:text-surface";

/** Lista ou colunas: a escolha fica no aparelho. */
type View = "list" | "pros";
const VIEW_KEY = "bubbly.agendamentos.view";
const VIEWS: { id: View; label: string; icon: "list" | "columns" }[] = [
  { id: "list", label: "Lista", icon: "list" },
  { id: "pros", label: "Por profissional", icon: "columns" },
];

/** Valor grande da linha e a frase embaixo, por grupo. */
function amountOf(x: DepositItem): { main: string; sub: string } {
  const p = x.payment;
  switch (depositGroup(p)) {
    case "deposit":
      return { main: formatBRL(p.paidCents), sub: `falta ${formatBRL(p.remainingCents)}` };
    case "requested":
      return { main: formatBRL(p.requestedCents), sub: "sinal pedido" };
    case "none":
      return { main: formatBRL(p.remainingCents), sub: "sem sinal" };
    default:
      return { main: formatBRL(p.paidCents), sub: "pago" };
  }
}

/** Uma linha da lista: hora, (quem atende), cliente e o valor do sinal. Tocar abre a folha do atendimento. */
function AgendaRow({
  x,
  now,
  hideMoney,
  by,
  compact = false,
  onOpen,
}: {
  x: AgendaItem;
  now: Date;
  hideMoney: boolean;
  /** Bolinha e nome de quem atende (lista com 2 ou mais profissionais). */
  by?: ProOption;
  /** Medidas menores, para caber na coluna. */
  compact?: boolean;
  onOpen: (id: string) => void;
}) {
  const g = depositGroup(x.payment);
  const a = amountOf(x);
  const label = statusLabel(
    {
      status: x.status,
      startsAt: x.startsAt,
      depositRequestedCents: x.payment.requestedCents,
      paidCents: x.payment.paidCents,
      cancelAskedAt: x.cancelAskedAt,
    },
    now,
    true,
  );
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(x.id)}
        data-group={g}
        className={`flex min-h-16 w-full items-center rounded-xl py-2.5 text-left ${compact ? "gap-2.5 px-1.5" : "gap-3 px-2"}`}
      >
        <span
          className={`shrink-0 font-bold tabular-nums text-primary-text ${compact ? "w-11 text-[15px]" : "w-12 text-base"}`}
        >
          {formatTime(x.startsAt)}
        </span>
        {by ? (
          <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-muted md:w-32">
            <Dot name={by.name} color={by.color} size="sm" />
            {/* No celular só a bolinha; o nome continua para o leitor de tela */}
            <span className="sr-only min-w-0 md:not-sr-only">
              <span className="block truncate">{by.name}</span>
            </span>
          </span>
        ) : null}
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-bold ${compact ? "text-[14.5px]" : ""}`}>{x.clientName}</span>
          <span className="block truncate text-xs font-semibold text-muted">
            {x.serviceName}
            {label.reserved || x.status === "reschedule_requested"
              ? ` · ${label.text}`
              : STATUS_LABEL[x.status]
                ? ` · ${STATUS_LABEL[x.status]}`
                : ""}
          </span>
        </span>
        {hideMoney ? null : (
          <span className="grid shrink-0 justify-items-end leading-tight">
            <span className={`font-bold tabular-nums ${compact ? "text-[15px]" : "text-lg"} ${TONE[g].text}`}>{a.main}</span>
            <span
              className={`font-semibold ${compact ? "text-[11px]" : "text-xs"} ${g === "none" ? "text-muted" : TONE[g].text}`}
            >
              {a.sub}
            </span>
          </span>
        )}
      </button>
    </li>
  );
}

/**
 * Agendamentos em lista, com o sinal de cada um: só visão. Filtro de período e de sinal sem sair da tela
 * (a URL acompanha, sem recarregar); tocar na linha abre o atendimento numa folha, onde dá marcar "Sinal recebido".
 */
export function DepositAgenda({
  items,
  initialPeriod,
  initialGroup,
  fixedRange = false,
  hideMoney = false,
  pros = [],
  initialPro = null,
}: {
  /** Profissionais ativas quando há 2 ou mais; vazio = sem filtro por profissional. */
  pros?: ProOption[];
  initialPro?: string | null;
  items: AgendaItem[];
  initialPeriod: Period;
  initialGroup: DepositGroup | null;
  /** Intervalo já escolhido no servidor (Ver atendimentos da Gestão): sem chips de período, só a busca. */
  fixedRange?: boolean;
  /** Sem R$ (gerente no Ver atendimentos): a soma do intervalo seria o "Recebido" que a Gestão esconde dela. */
  hideMoney?: boolean;
}) {
  const side = useSheetSide();
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [group, setGroup] = useState<DepositGroup | null>(initialGroup);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const team = !fixedRange && pros.length >= 2;
  const [pro, setPro] = useState<string | null>(team ? initialPro : null);
  const wide = useIsWide();
  const [view, setView] = useState<View>("list");
  // Lido depois da montagem: o servidor não conhece o aparelho e a primeira pintura precisa bater com a dele
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (window.localStorage.getItem(VIEW_KEY) === "pros") setView("pros");
    } catch {
      // armazenamento bloqueado: fica na Lista
    }
  }, []);
  // No celular é sempre a lista: a alternância não aparece lá
  const columns = team && wide && view === "pros";
  // Nas colunas os chips somem, então o escolhido não filtra (volta a valer na Lista)
  const selected = columns ? null : pro;
  // "Agora" fixo na montagem: a lista não muda de dia sozinha enquanto a pessoa olha
  const [now] = useState(() => new Date());

  const scoped = useMemo(
    () => (fixedRange ? inSearch(items, q) : inPeriod(items, period, q, now)),
    [items, period, q, now, fixedRange],
  );
  const filtered = useMemo(() => inProfessional(scoped, selected), [scoped, selected]);
  const sum = useMemo(() => summarize(filtered), [filtered]);
  const shown = group ? filtered.filter((x) => depositGroup(x.payment) === group) : filtered;
  const days = byDay(shown);
  const detail = openId ? items.find((x) => x.id === openId) : undefined;

  function syncUrl(p: Period, g: DepositGroup | null, who: string | null) {
    const u = new URL(window.location.href);
    u.searchParams.set("periodo", p);
    if (g) u.searchParams.set("sinal", g);
    else u.searchParams.delete("sinal");
    if (who) u.searchParams.set("quem", who);
    else u.searchParams.delete("quem");
    window.history.replaceState(window.history.state, "", u);
  }

  function chooseView(next: View) {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // sem armazenamento a escolha vale só nesta visita
    }
  }

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      {/* Resumo: cada caixa também é o filtro do grupo */}
      {hideMoney ? null : (
      <div
        className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2.5 lg:grid-cols-[repeat(4,minmax(0,1fr))] lg:gap-3.5"
        role="group"
        aria-label="Filtrar pelo sinal"
      >
        {DEPOSIT_GROUPS.map((g) => (
          <SummaryCard
            key={g}
            tone={TONE[g].tone}
            icon={TONE[g].icon}
            label={GROUP_LABEL[g]}
            count={sum[g].count}
            value={formatBRL(sum[g].cents)}
            zero={sum[g].cents === 0}
            hint={HINT[g]}
            pressed={group === g}
            onClick={() => {
              const next = group === g ? null : g;
              setGroup(next);
              syncUrl(period, next, pro);
            }}
          />
        ))}
      </div>
      )}

      {team && !columns ? (
        <div
          role="group"
          aria-label="Quem atende"
          className="-mx-4 -mb-2 flex gap-2 overflow-x-auto px-4 pb-3 pt-0.5 [scrollbar-width:none] md:mx-0 md:px-0"
        >
          <button
            type="button"
            aria-pressed={pro === null}
            onClick={() => {
              setPro(null);
              syncUrl(period, group, null);
            }}
            className={`${proChip} px-4`}
          >
            Todos
          </button>
          {pros.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={pro === p.id}
              onClick={() => {
                const next = pro === p.id ? null : p.id;
                setPro(next);
                syncUrl(period, group, next);
              }}
              className={`${proChip} pl-1.5 pr-3.5`}
            >
              <Dot name={p.name} color={p.color} size="sm" />
              {p.name} · {inProfessional(scoped, p.id).length}
            </button>
          ))}
        </div>
      ) : null}

      <div className="grid gap-2 md:flex md:flex-wrap md:items-center">
        {fixedRange ? null : (
          <Abas papel="group" label="Período" value={period} antes="flex gap-1 rounded-full bg-soft p-1 md:w-auto">
            {PERIODS.map((p) => (
              <Aba
                key={p}
                on={period === p}
                aria-pressed={period === p}
                onClick={() => {
                  setPeriod(p);
                  syncUrl(p, group, pro);
                }}
                antes={`${chip} flex-1`}
                className="flex-1 whitespace-nowrap px-4 text-sm"
              >
                {PERIOD_LABEL[p]}
              </Aba>
            ))}
          </Abas>
        )}
        {team && wide ? (
          <Abas papel="group" label="Visão" value={view} antes="flex gap-1 rounded-full bg-soft p-1">
            {VIEWS.map((v) => (
              <Aba
                key={v.id}
                on={view === v.id}
                aria-pressed={view === v.id}
                onClick={() => chooseView(v.id)}
                antes={chip}
                className="whitespace-nowrap px-4 text-sm"
              >
                <Icon name={v.icon} size={16} />
                {v.label}
              </Aba>
            ))}
          </Abas>
        ) : null}
        <div className="relative md:ml-auto md:w-72">
          <CampoBusca
            enterKeyHint="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Buscar cliente"
            placeholder="Buscar cliente"
            icone={<Icon name="search" size={18} className="pointer-events-none absolute right-4 top-3.5 text-muted" />}
            className="min-h-12 w-full rounded-full border px-4 pr-11 text-base font-semibold"
          />
        </div>
      </div>

      {group ? (
        <p className="flex items-center gap-2 px-1 text-sm font-semibold text-muted">
          Mostrando só <b className={TONE[group].text}>{GROUP_LABEL[group].toLowerCase()}</b>
          <button
            type="button"
            onClick={() => {
              setGroup(null);
              syncUrl(period, null, pro);
            }}
            className="min-h-11 rounded-full px-3 font-bold text-primary-text underline"
          >
            Ver todos
          </button>
        </p>
      ) : null}

      {columns ? (
        <div data-full-width className="min-w-0">
          <ProfessionalColumns
            columns={byProfessional(shown, pros)}
            now={now}
            hideMoney={hideMoney}
            renderRow={(x) => <AgendaRow key={x.id} x={x} now={now} hideMoney={hideMoney} compact onOpen={setOpenId} />}
          />
        </div>
      ) : days.length === 0 ? (
        <EmptyState
          icon="calendar"
          title={q ? "Nenhum cliente com esse nome" : "Nada por aqui"}
          description={
            q
              ? "Confira o nome ou limpe a busca."
              : group
                ? `Nenhum agendamento com "${GROUP_LABEL[group].toLowerCase()}" nesse período.`
                : "Nenhum agendamento nesse período."
          }
        />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          {days.map((d) => (
            <section key={d.date} aria-labelledby={`dia-${d.date}`} className="grid grid-cols-[minmax(0,1fr)] gap-2">
              <h2 id={`dia-${d.date}`} className="px-1 text-sm font-bold uppercase tracking-wide text-muted">
                {dayHeading(d.date, now)} <span className="normal-case tracking-normal">· {d.items.length}</span>
              </h2>
              <ul className="glass divide-y divide-line rounded-2xl px-2">
                {d.items.map((x) => (
                  <AgendaRow
                    key={x.id}
                    x={x}
                    now={now}
                    hideMoney={hideMoney}
                    by={team && selected === null ? pros.find((p) => p.id === x.professionalId) : undefined}
                    onOpen={setOpenId}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <Drawer.Root
        direction={side}
        repositionInputs={false}
        open={Boolean(detail)}
        onOpenChange={(open) => !open && setOpenId(null)}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
              // O miolo rola: atendimento com pedido de remarcar e sinal passa da altura do celular
              "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            <Drawer.Title className="px-5 pb-1 pr-14 text-xl font-bold md:px-0">{detail?.clientName ?? "Agendamento"}</Drawer.Title>
            <Drawer.Description className="px-5 pb-4 text-sm font-semibold text-muted md:px-0">
              {detail ? `${dayHeading(todayStr(detail.startsAt), now)} · ${formatTime(detail.startsAt)}` : ""}
            </Drawer.Description>
            <div className={SHEET_SCROLL}>
            {detail ? (
              <ul className="grid gap-2">
                <AppointmentCard
                  inSheet
                  id={detail.id}
                  time={formatTime(detail.startsAt)}
                  date={todayStr(detail.startsAt)}
                  start={formatTime(detail.startsAt)}
                  minutes={detail.minutes}
                  clientId={detail.clientId}
                  clientName={detail.clientName}
                  clientPhone={detail.clientPhone}
                  optedOut={detail.clientOptedOut}
                  serviceId={detail.serviceId}
                  serviceName={detail.serviceName}
                  price={formatBRL(detail.priceCents)}
                  professionalId={detail.professionalId}
                  status={detail.status}
                  cancelAskedAt={detail.cancelAskedAt}
                  payment={detail.payment}
                  onSettled={() => setOpenId(null)}
                />
              </ul>
            ) : null}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
}
