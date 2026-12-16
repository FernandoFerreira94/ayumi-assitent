"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Drawer } from "vaul";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import { Icon, IconTile } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import type { ActionResult } from "@/lib/errors";
import { useMediaQuery } from "@/lib/use-media";
import { sessionMessageLine } from "@/features/wallet/session-use";
import { renderTemplate, TEMPLATE_OF_MESSAGE } from "@/features/messaging/templates";
import { saveMessage, saveMessagePrefs, setMessageOn } from "./actions";
import {
  activeSummary,
  isEdited,
  isOn,
  MESSAGE_GROUPS,
  MESSAGE_NAME,
  OFF_CONSEQUENCE,
  offLine,
  REPLY_TABS,
  whenLabel,
} from "./center";
import type { MessageKey, MessageSettings } from "./core";
import { MessagesHowItWorks } from "./MessagesHowItWorks";
import { MessagesPhone } from "./MessagesPhone";
import { BubbleText } from "./BubbleText";
import { fallbackOf, lockedPart, previewFor, SAMPLE, sampleNow, templateOf, type MessageDraft } from "./preview";
import {
  DEFAULT_BOOKING,
  DEFAULT_CANCEL,
  DEFAULT_DEPOSIT_DUE,
  DEFAULT_REMINDER,
  DEFAULT_REPLY,
  DEFAULT_RESCHEDULE,
  DEFAULT_SECOND,
  repeatsDayWord,
  replyText,
  TEMPLATE_MAX,
  type ReplyKind,
  type SalonMessageOpts,
} from "./text";

const CHIPS = [
  ["{nome}", "nome do cliente"],
  ["{servico}", "serviço"],
  ["{dia}", "hoje, amanhã ou a data"],
  ["{hora}", "horário"],
  ["{valor}", "valor do atendimento"],
  ["{estabelecimento}", "nome do estabelecimento"],
  ["{endereco}", "endereço do estabelecimento"],
  ["{mapa}", "link do mapa do estabelecimento"],
  ["{profissional}", "quem atende (some se o estabelecimento tem só uma)"],
] as const;
/** No sinal pendente entra também o valor que falta do sinal. */
const DEPOSIT_CHIPS = [...CHIPS.slice(0, 4), ["{sinal}", "valor do sinal que falta"] as const, ...CHIPS.slice(4)];
/** Nas respostas o app só sabe o dia e a hora do horário (e o nome dela). */
const REPLY_CHIPS = CHIPS.filter(([t]) => ["{nome}", "{dia}", "{hora}", "{estabelecimento}"].includes(t));

/** As respostas da cliente moram dentro do 1º e do 2º aviso (03/12): o card próprio sai da lista. */
const SHOWN_GROUPS = MESSAGE_GROUPS.filter((g) => !g.keys.includes("replies"));

/** Desktop (lg do Tailwind): lista, editor fixo e celular ao vivo lado a lado, sem folha. */
const DESK_QUERY = "(min-width: 64rem)";

const SHEET_BOTTOM =
  "fixed inset-x-0 bottom-0 mx-auto flex max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-20px))] max-w-[560px] flex-col rounded-t-3xl pt-4 outline-none";

/**
 * Central de mensagens: as mensagens automáticas em 4 grupos pela jornada. Cada linha mostra o estado de três jeitos
 * (ponto, selo e switch); o toque abre o editor numa folha (painel à direita no desktop). Desligar pede uma
 * confirmação curta que diz o que a cliente deixa de receber.
 */
export function MessagesCenter({
  settings: initial,
  salonName,
  address,
  compact = false,
  extra,
  official = false,
}: {
  settings: MessageSettings;
  salonName: string;
  /** Endereço do estúdio (Meu perfil); vazio = {endereco}/{mapa} somem da mensagem */
  address: string;
  /**
   * Primeiro acesso: só a prévia de como a cliente recebe e os grupos (mesmas linhas, switches e editor).
   * Resumo, preferências e rodapé ficam em Ajustes > Mensagens.
   */
  compact?: boolean;
  /** Bloco no fim da lista (Ajustes > Mensagens põe a Leitura das respostas). */
  extra?: React.ReactNode;
  /** WhatsApp oficial: fora das 24h sai o texto padrão aprovado pela Meta. */
  official?: boolean;
}) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  // A chave fica guardada ao fechar: o texto da folha não some durante a animação de saída
  const [editing, setEditing] = useState<{ key: MessageKey; open: boolean }>({ key: "booking", open: false });
  const [turningOff, setTurningOff] = useState<{ key: MessageKey; open: boolean }>({ key: "booking", open: false });
  const [busy, setBusy] = useState<MessageKey | null>(null);
  const [, start] = useTransition();
  const salon: SalonMessageOpts = { name: salonName, fullName: s.fullName, address };
  const summary = activeSummary(s);

  // Desktop: lista + celular; ao abrir uma mensagem a lista sai e ficam o editor e o celular com o rascunho ao vivo
  const desk = useMediaQuery(DESK_QUERY) && !compact;
  const [selected, setSelected] = useState<MessageKey | null>(null);
  const [version, setVersion] = useState(0);
  const [draft, setDraft] = useState<(MessageDraft & { dirty: boolean }) | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [leaving, setLeaving] = useState<{ key: MessageKey | null; open: boolean }>({ key: null, open: false });

  /** `null` volta para a lista. Com texto sem salvar, pergunta antes. */
  function choose(key: MessageKey | null) {
    if (key === selected) return;
    if (draft?.dirty) return setLeaving({ key, open: true });
    select(key);
  }
  function select(key: MessageKey | null) {
    setDraft(null);
    setConfirmed(false);
    setSelected(key);
    window.scrollTo({ top: 0 });
  }

  function toggle(key: MessageKey, on: boolean) {
    const before = s;
    setBusy(key);
    // Otimista: o switch muda na hora; falhou, volta e avisa
    setS(applyOn(s, key, on));
    // O editor aberto ao lado recomeça com o estado novo (senão o Salvar dele desfaria o switch)
    if (desk && key === selected) setVersion((v) => v + 1);
    start(async () => {
      const res = await setMessageOn(key, on).catch(() => null);
      setBusy(null);
      if (!res?.ok) {
        setS(before);
        if (desk && key === selected) setVersion((v) => v + 1);
        notify.error(res && !res.ok ? res.code : "UNKNOWN", () => toggle(key, on));
        return;
      }
      notify.success(on ? `${MESSAGE_NAME[key]} ativada` : `${MESSAGE_NAME[key]} desativada`);
      router.refresh();
    });
  }

  // Primeiro acesso: a prévia é o lembrete (1º aviso) como chega no WhatsApp, com "Pode me confirmar?" e o menu 1/2/3
  const bookingPreview = isOn("first", s)
    ? previewFor("first", templateOf("first", s) ?? fallbackOf("first"), salon, false)
    : null;

  const head = compact ? (
    bookingPreview ? (
      <div className="grid gap-1.5 rounded-[1.75rem] bg-chat-bg p-3 text-left">
        <p className="flex items-center gap-2 text-xs font-bold text-muted">
          <IconTile name="chat" tint="green" />
          Assim o cliente recebe o lembrete, {s.hours} h antes
        </p>
        <p className="ml-auto min-w-0 max-w-[94%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-chat-out px-3.5 py-2.5 text-sm font-semibold leading-5">
          <BubbleText text={bookingPreview} salon={salon} />
        </p>
      </div>
    ) : null
  ) : (
    <div className="glass flex items-center gap-3 rounded-[1.75rem] px-4 py-3">
      <Ring on={summary.on} total={summary.total} />
      <div className="min-w-0 flex-1">
        <p className="font-bold" aria-live="polite">
          {summary.on} de {summary.total} mensagens ativas
        </p>
        <p className="text-sm font-semibold text-muted">{offLine(summary.off)}</p>
      </div>
    </div>
  );

  const groups = (
    <div
      className={`grid min-w-0 gap-3 ${compact ? "text-left" : ""}`}
    >
      {(compact ? [...SHOWN_GROUPS].sort((a, b) => Number(b.keys.includes("first")) - Number(a.keys.includes("first"))) : SHOWN_GROUPS).map((g) => {
        const on = g.keys.filter((k) => isOn(k, s)).length;
        return (
          <section key={g.title} aria-label={g.title} className="glass min-w-0 overflow-hidden rounded-[1.75rem]">
            <header className="flex items-center gap-3 px-4 pb-2 pt-3">
              <IconTile name={g.icon} tint={g.tint} />
              <div className="min-w-0 flex-1">
                <h2 className="font-bold">{g.title}</h2>
                <p className="text-xs font-semibold text-muted">{g.hint}</p>
              </div>
              <span className="shrink-0 text-xs font-bold text-muted">
                {on} de {g.keys.length} {g.keys.length === 1 ? "ativa" : "ativas"}
              </span>
            </header>
            <ul>
              {g.keys.map((key) => (
                <Row
                  key={key}
                  k={key}
                  s={s}
                  salon={salon}
                  busy={busy === key}
                  selected={desk && key === selected}
                  onOpen={() => (desk ? choose(key) : setEditing({ key, open: true }))}
                  onToggle={(next) => (next ? toggle(key, true) : setTurningOff({ key, open: true }))}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );

  const footer = compact ? null : (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-muted">
          <Icon name="lock" size={16} />
          Sempre enviadas: aviso para parar (SAIR) e código Pix.
        </p>
        <MessagesHowItWorks />
      </div>
      {!address ? (
        <p className="px-1 text-sm font-semibold text-muted">
          Para usar {"{endereco}"} e {"{mapa}"}, cadastre o{" "}
          <Link href="/perfil#endereco" className="font-bold text-primary-text underline">
            endereço do estabelecimento
          </Link>
          .
        </p>
      ) : null}
    </>
  );

  const confirmOff = (
    <ConfirmOff
      k={turningOff.key}
      open={turningOff.open}
      onClose={() => setTurningOff({ ...turningOff, open: false })}
      onConfirm={(key) => {
        setTurningOff({ key, open: false });
        toggle(key, false);
      }}
    />
  );

  if (desk) {
    const phone = (
      <MessagesPhone
        selected={selected}
        s={s}
        salon={salon}
        salonName={salonName}
        draft={draft}
        locked={selected ? lockedPart(selected, confirmed) : null}
        confirmControl={
          selected === "first" || selected === "second" ? (
            <Segmented
              label="Prévia para"
              options={[
                [false, "Não confirmou"],
                [true, "Já confirmou"],
              ]}
              value={confirmed}
              onChange={setConfirmed}
            />
          ) : null
        }
      />
    );
    return (
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_380px]">
        {selected ? (
          <section
            aria-label={`Editar ${MESSAGE_NAME[selected]}`}
            className="glass grid w-full min-w-0 max-w-[880px] gap-1 justify-self-center rounded-[1.75rem] px-6 pb-6 pt-4"
          >
            <button
              type="button"
              onClick={() => choose(null)}
              className="-ml-2 flex min-h-11 items-center gap-1 justify-self-start rounded-full px-2 text-sm font-bold text-primary-text"
            >
              <span aria-hidden="true" className="text-lg leading-none">
                ‹
              </span>
              Todas as mensagens
            </button>
            <h2 className="text-2xl font-bold">{MESSAGE_NAME[selected]}</h2>
            <p className="pb-2 text-sm font-semibold text-muted">{whenLabel(selected, s)}</p>
            <EditorForm
              key={`${selected}-${version}`}
              k={selected}
              s={s}
              salon={salon}
              panel
              official={official}
              confirmed={confirmed}
              onDraft={setDraft}
              onClose={() => {
                setDraft(null);
                setVersion((v) => v + 1);
              }}
              onSaved={(next) => {
                setS(next);
                setDraft(null);
                setVersion((v) => v + 1);
                router.refresh();
              }}
            />
          </section>
        ) : (
          <div className="grid min-w-0 gap-3">
            {head}
            <Prefs settings={s} onSaved={(p) => setS({ ...s, ...p })} />
            {groups}
            {footer}
            {extra}
          </div>
        )}
        {phone}
        {confirmOff}
        <SheetShell
          open={leaving.open}
          onClose={() => setLeaving({ ...leaving, open: false })}
          title="Descartar as mudanças?"
          description={`O que você mudou em ${selected ? MESSAGE_NAME[selected] : "a mensagem"} ainda não foi salvo.`}
        >
          <div className={SHEET_SCROLL}>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLeaving({ ...leaving, open: false })}
                className="btn-glass min-h-12 rounded-full px-4 font-bold"
              >
                Continuar editando
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeaving({ ...leaving, open: false });
                  select(leaving.key);
                }}
                className="min-h-12 rounded-full bg-fg px-4 font-bold text-white"
              >
                Descartar
              </button>
            </div>
          </div>
        </SheetShell>
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-3">
      {head}
      {compact ? null : <Prefs settings={s} onSaved={(p) => setS({ ...s, ...p })} />}
      {groups}
      {footer}
      {extra}
      {confirmOff}
      <Editor
        k={editing.key}
        open={editing.open}
        s={s}
        salon={salon}
        official={official}
        onClose={() => setEditing({ ...editing, open: false })}
        onSaved={(next) => {
          setS(next);
          setEditing({ ...editing, open: false });
          router.refresh();
        }}
      />
    </div>
  );
}

function applyOn(s: MessageSettings, key: MessageKey, on: boolean): MessageSettings {
  switch (key) {
    case "booking":
      return { ...s, bookingOn: on };
    case "first":
      return { ...s, first: on };
    case "second":
      return { ...s, secondHours: on ? (s.secondHours ?? Math.max(1, Math.min(3, s.hours - 1))) : null };
    case "deposit":
      return { ...s, depositOn: on };
    case "reschedule":
      return { ...s, rescheduleOn: on };
    case "cancel":
      return { ...s, cancelOn: on };
    case "replies":
      return { ...s, replyOn: on };
  }
}

function Ring({ on, total }: { on: number; total: number }) {
  const pct = total ? Math.round((on / total) * 100) : 0;
  return (
    <span
      aria-hidden="true"
      className="grid size-12 shrink-0 place-content-center rounded-full"
      style={{ background: `conic-gradient(var(--ok) 0 ${pct}%, var(--line) ${pct}% 100%)` }}
    >
      <span className="grid size-9 place-content-center rounded-full bg-surface text-xs font-bold tabular-nums text-ok">
        {on}/{total}
      </span>
    </span>
  );
}

/** Prévia de uma linha (texto do app ou da dona, com as chaves preenchidas). */
function rowPreview(key: MessageKey, s: MessageSettings, salon: SalonMessageOpts): string {
  if (key === "replies") return REPLY_TABS.map((t) => t.label).join(" · ");
  return previewFor(key, templateOf(key, s) ?? fallbackOf(key), salon, false).split("\n")[0];
}

function Row({
  k,
  s,
  salon,
  busy,
  selected = false,
  onOpen,
  onToggle,
}: {
  k: MessageKey;
  s: MessageSettings;
  salon: SalonMessageOpts;
  busy: boolean;
  /** Desktop: a mensagem aberta no editor ao lado */
  selected?: boolean;
  onOpen: () => void;
  onToggle: (on: boolean) => void;
}) {
  const on = isOn(k, s);
  const edited = isEdited(k, s);
  // 2º aviso repete o 1º, só mais perto do horário: só liga/desliga, sem editar o texto
  const fixed = k === "second";
  const hoursTag = k === "first" ? `${s.hours} h antes` : k === "second" && on ? `${s.secondHours} h antes` : "";
  return (
    <li
      className={`flex min-w-0 items-center gap-2 border-t border-line pr-4 transition-colors ${selected ? "bg-soft shadow-[inset_3px_0_0_var(--primary)]" : ""}`}
    >
      <button
        type="button"
        onClick={fixed ? undefined : onOpen}
        disabled={fixed}
        aria-label={fixed ? MESSAGE_NAME[k] : `Editar ${MESSAGE_NAME[k]}`}
        aria-current={selected ? "true" : undefined}
        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left"
      >
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${on ? "bg-ok" : "bg-muted/40"}`} />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className={`flex flex-wrap items-center gap-1.5 font-bold ${on ? "" : "text-muted"}`}>
            {MESSAGE_NAME[k]}
            {hoursTag ? <span className="font-semibold text-muted">{hoursTag}</span> : null}
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${on ? "bg-ok-bg text-ok" : "bg-soft text-muted"}`}
            >
              {on ? "Ativa" : "Desativada"}
            </span>
            {edited ? (
              <span className="rounded-full bg-soft px-2 py-0.5 text-[11px] font-bold text-primary-text">Editada</span>
            ) : null}
          </span>
          <span className={`truncate text-sm font-semibold text-muted ${on ? "" : "italic"}`}>
            {on ? (fixed ? "Igual ao 1º aviso, mais perto do horário" : rowPreview(k, s, salon)) : "O cliente não recebe"}
          </span>
        </span>
        {fixed ? null : (
          <span aria-hidden="true" className="shrink-0 text-muted/60">
            ›
          </span>
        )}
      </button>
      <Switch checked={on} busy={busy} onChange={onToggle} label={`${MESSAGE_NAME[k]} ativa`} />
    </li>
  );
}

function SheetShell({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content className={sheetClass(side, SHEET_BOTTOM, "sheet z-50 flex flex-col")}>
          <SidePanelClose />
          <div className="px-5 md:px-0 md:pr-10">
            <Drawer.Title className="pb-0.5 text-xl font-bold">{title}</Drawer.Title>
            <Drawer.Description className="pb-3 text-sm font-semibold text-muted">{description}</Drawer.Description>
          </div>
          {children}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function ConfirmOff({
  k: key,
  open,
  onClose,
  onConfirm,
}: {
  k: MessageKey;
  open: boolean;
  onClose: () => void;
  onConfirm: (k: MessageKey) => void;
}) {
  return (
    <SheetShell
      open={open}
      onClose={onClose}
      title={`Desativar ${MESSAGE_NAME[key]}?`}
      description={OFF_CONSEQUENCE[key]}
    >
      <div className={SHEET_SCROLL}>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-glass min-h-12 rounded-full px-4 font-bold">
            Manter ativa
          </button>
          <button
            type="button"
            onClick={() => onConfirm(key)}
            className="min-h-12 rounded-full bg-fg px-4 font-bold text-white"
          >
            Desativar
          </button>
        </div>
      </div>
    </SheetShell>
  );
}

function Prefs({
  settings,
  onSaved,
}: {
  settings: MessageSettings;
  onSaved: (p: { fullName: boolean; packageLine: boolean }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState(settings.fullName);
  const [packageLine, setPackageLine] = useState(settings.packageLine);
  const [pending, start] = useTransition();
  function openSheet() {
    setFullName(settings.fullName);
    setPackageLine(settings.packageLine);
    setOpen(true);
  }
  function save() {
    start(async () => {
      const res = await saveMessagePrefs({ fullName, packageLine }).catch(() => null);
      if (!res?.ok) {
        notify.error(res && !res.ok ? res.code : "UNKNOWN", save);
        return;
      }
      notify.success("Preferências salvas");
      onSaved({ fullName, packageLine });
      setOpen(false);
    });
  }
  const pill = "min-h-11 whitespace-nowrap rounded-full border border-line bg-surface px-3 text-sm font-semibold";
  return (
    <>
      <div className="flex flex-wrap gap-2" aria-label="Preferências das mensagens">
        <button type="button" onClick={openSheet} className={pill}>
          Nome: <b className="text-primary-text">{settings.fullName ? "contato" : "primeiro"}</b>
        </button>
        <button type="button" onClick={openSheet} className={pill}>
          Pacote: <b className="text-primary-text">{settings.packageLine ? "mostrar" : "ocultar"}</b>
        </button>
      </div>
      <SheetShell
        open={open}
        onClose={() => setOpen(false)}
        title="Preferências"
        description="Valem para todas as mensagens."
      >
        <div className={`${SHEET_SCROLL} grid content-start gap-4`}>
          <fieldset className="grid gap-2">
            <legend className="pb-2 font-bold">Como chamar o cliente</legend>
            <div
              className="grid grid-cols-2 gap-1 rounded-full bg-soft p-1"
              role="radiogroup"
              aria-label="Nome nas mensagens"
            >
              {(
                [
                  [false, "Só o primeiro nome"],
                  [true, "Nome do contato"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={fullName === value}
                  onClick={() => setFullName(value)}
                  className="min-h-11 rounded-full px-3 text-sm font-bold text-muted transition-colors aria-checked:bg-primary aria-checked:text-on-primary aria-checked:shadow-sm"
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-sm font-semibold text-muted">
              {"{nome}"} vira “{fullName ? "Maria Silva Cliente" : "Maria"}”.
            </p>
          </fieldset>
          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold">Sessão do pacote</p>
                <p className="text-sm font-semibold text-muted">Uma linha curta no fim, sem valores.</p>
              </div>
              <Switch checked={packageLine} onChange={setPackageLine} label="Mostrar a sessão do pacote" />
            </div>
            {packageLine ? (
              <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                {sessionMessageLine({ n: 3, total: 6 })}
              </p>
            ) : null}
          </div>
          <SubmitButton type="button" pending={pending} pendingLabel="Salvando…" onClick={save}>
            Salvar
          </SubmitButton>
        </div>
      </SheetShell>
    </>
  );
}

function Editor({
  k,
  open,
  s,
  salon,
  official,
  onClose,
  onSaved,
}: {
  official: boolean;
  k: MessageKey;
  open: boolean;
  s: MessageSettings;
  salon: SalonMessageOpts;
  onClose: () => void;
  onSaved: (s: MessageSettings) => void;
}) {
  return (
    <SheetShell open={open} onClose={onClose} title={MESSAGE_NAME[k]} description={whenLabel(k, s)}>
      {/* A chave remonta o formulário a cada mensagem aberta (estado novo, sem resto da anterior) */}
      {open ? <EditorForm key={k} k={k} s={s} salon={salon} official={official} onClose={onClose} onSaved={onSaved} /> : null}
    </SheetShell>
  );
}

function EditorForm({
  k,
  s,
  salon,
  panel = false,
  official,
  confirmed: confirmedProp,
  onDraft,
  onClose,
  onSaved,
}: {
  k: MessageKey;
  s: MessageSettings;
  salon: SalonMessageOpts;
  official: boolean;
  /** Desktop: editor fixo ao lado da lista; a prévia e o "Prévia para" ficam no celular ao lado */
  panel?: boolean;
  /** No painel, quem escolhe "Não confirmou/Já confirmou" é o celular */
  confirmed?: boolean;
  /** Avisa o rascunho a cada mudança (celular ao vivo e aviso de mudança sem salvar) */
  onDraft?: (d: MessageDraft & { dirty: boolean }) => void;
  onClose: () => void;
  onSaved: (s: MessageSettings) => void;
}) {
  const [start] = useState(() => ({
    on: isOn(k, s),
    hours: String(k === "first" ? s.hours : (s.secondHours ?? 3)),
    template: templateOf(k, s) ?? fallbackOf(k),
    replies: {
      confirm: s.replyConfirm ?? DEFAULT_REPLY.confirm,
      reschedule: s.replyReschedule ?? DEFAULT_REPLY.reschedule,
      cancel: s.replyCancel ?? DEFAULT_REPLY.cancel,
    } as Record<ReplyKind, string>,
  }));
  const [on, setOn] = useState(start.on);
  const reminder = k === "first" || k === "second";
  const [hours, setHours] = useState(start.hours);
  const [template, setTemplate] = useState(start.template);
  const [replies, setReplies] = useState<Record<ReplyKind, string>>(start.replies);
  const [tab, setTab] = useState<ReplyKind>("confirm");
  const [ownConfirmed, setConfirmed] = useState(false);
  const confirmed = confirmedProp ?? ownConfirmed;
  // Desktop: nos avisos, as 3 respostas da cliente ficam no mesmo editor (a pessoa vê a conversa inteira)
  const withReplies = reminder;
  const [replyOn, setReplyOn] = useState(s.replyOn);
  const repliesDirty = replyOn !== s.replyOn || REPLY_TABS.some((t) => replies[t.kind] !== start.replies[t.kind]);

  const own = (t: string, d: string) => (t.trim() && t.trim() !== d ? t.trim() : null);
  const ownReplies = (): MessageSettings =>
    withReplies && repliesDirty
      ? {
          ...s,
          replyOn,
          replyConfirm: own(replies.confirm, DEFAULT_REPLY.confirm),
          replyReschedule: own(replies.reschedule, DEFAULT_REPLY.reschedule),
          replyCancel: own(replies.cancel, DEFAULT_REPLY.cancel),
        }
      : s;
  const nextSettings = (): MessageSettings => {
    const h = Number(hours);
    switch (k) {
      case "booking":
        return { ...s, bookingOn: on, bookingTemplate: own(template, DEFAULT_BOOKING) };
      case "first":
        return { ...ownReplies(), first: on, hours: h, reminderTemplate: own(template, DEFAULT_REMINDER) };
      case "second":
        return { ...ownReplies(), secondHours: on ? h : null, secondTemplate: own(template, DEFAULT_SECOND) };
      case "deposit":
        return { ...s, depositOn: on, depositTemplate: own(template, DEFAULT_DEPOSIT_DUE) };
      case "reschedule":
        return { ...s, rescheduleOn: on, rescheduleTemplate: own(template, DEFAULT_RESCHEDULE) };
      case "cancel":
        return { ...s, cancelOn: on, cancelTemplate: own(template, DEFAULT_CANCEL) };
      case "replies":
        return {
          ...s,
          replyOn: on,
          replyConfirm: own(replies.confirm, DEFAULT_REPLY.confirm),
          replyReschedule: own(replies.reschedule, DEFAULT_REPLY.reschedule),
          replyCancel: own(replies.cancel, DEFAULT_REPLY.cancel),
        };
    }
  };

  const [state, action] = useActionState(async (_prev: ActionResult | null, fd: FormData) => {
    // Respostas mudadas junto com o aviso: salva as respostas antes (mesmo liga/desliga de hoje)
    if (withReplies && repliesDirty) {
      const rf = new FormData();
      rf.set("on", replyOn ? "1" : "");
      for (const t of REPLY_TABS) rf.set(t.kind, replies[t.kind]);
      const rr = await saveMessage("replies", rf).catch(() => null);
      if (!rr) {
        notify.error("UNKNOWN");
        return null;
      }
      if (!rr.ok) {
        if (rr.code !== "VALIDATION") notify.error(rr.code);
        return { ...rr, field: "reply" } as ActionResult;
      }
    }
    const res = await saveMessage(k, fd).catch(() => null);
    if (!res) {
      notify.error("UNKNOWN");
      return null;
    }
    if (res.ok) {
      notify.success("Mensagem salva");
      onSaved(nextSettings());
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const err = state && !state.ok && state.code === "VALIDATION" ? state.field : undefined;

  const current = k === "replies" ? replies[tab] : template;
  const setCurrent = (v: string) => (k === "replies" ? setReplies({ ...replies, [tab]: v }) : setTemplate(v));
  const preview =
    k === "replies"
      ? replyText(tab, SAMPLE, sampleNow, { ...salon, replies: { [tab]: current } })
      : previewFor(k, current, salon, confirmed);
  const locked = lockedPart(k, confirmed);
  const dayWordWarning = repeatsDayWord(current);
  const dirty =
    on !== start.on ||
    (reminder && hours !== start.hours) ||
    (k === "replies" ? repliesDirty : template !== start.template || (withReplies && repliesDirty));
  // "" = respostas desligadas no rascunho: o celular não mostra resposta
  const reply =
    panel && withReplies
      ? replyOn
        ? replyText(tab, SAMPLE, sampleNow, { ...salon, replies: { [tab]: replies[tab] } })
        : ""
      : undefined;

  useEffect(() => {
    onDraft?.({ key: k, on, preview, tab, confirmed, dirty, reply });
  }, [onDraft, k, on, preview, tab, confirmed, dirty, reply]);

  return (
    <form action={action} className={`${panel ? "" : SHEET_SCROLL} grid content-start gap-3`} noValidate>
      <input type="hidden" name="on" value={on ? "1" : ""} />
      {k === "replies" ? (
        REPLY_TABS.map((t) => <input key={t.kind} type="hidden" name={t.kind} value={replies[t.kind]} />)
      ) : (
        <input type="hidden" name="template" value={template} />
      )}

      <div
        className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 font-bold ${on ? "bg-ok-bg text-ok" : "bg-soft text-muted"}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${on ? "bg-ok" : "bg-muted/50"}`} />
          {on ? "Ativa: o cliente recebe" : "Desativada: o cliente não recebe"}
        </span>
        <Switch checked={on} onChange={setOn} label={`${MESSAGE_NAME[k]} ativa`} />
      </div>
      {!on ? <p className="text-sm font-semibold text-muted">{OFF_CONSEQUENCE[k]}</p> : null}

      {reminder ? (
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="msg-hours" className="min-w-0 text-sm font-bold">
            Horas antes do horário
          </label>
          <input
            id="msg-hours"
            name="hours"
            type="number"
            inputMode="numeric"
            min={1}
            max={72}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            aria-invalid={err === "hours"}
            className="min-h-11 w-20 rounded-xl border border-line px-3 text-center text-base font-bold tabular-nums"
          />
        </div>
      ) : null}

      {k === "replies" ? (
        <Segmented
          label="Qual resposta"
          options={REPLY_TABS.map((t) => [t.kind, t.label] as const)}
          value={tab}
          onChange={setTab}
        />
      ) : null}

      {official && TEMPLATE_OF_MESSAGE[k] ? (
        <div>
          <p className="font-bold">Seu texto</p>
          <p className="text-sm font-semibold text-muted">Sai quando o cliente falou com você nas últimas 24h.</p>
        </div>
      ) : null}

      <TemplateArea
        label={
          k === "replies" ? `Texto da resposta ${REPLY_TABS.find((t) => t.kind === tab)!.label}` : "Texto da mensagem"
        }
        value={current}
        onChange={setCurrent}
        chips={k === "replies" ? REPLY_CHIPS : k === "deposit" ? DEPOSIT_CHIPS : CHIPS}
        tall={panel}
        invalid={err === "template"}
        onReset={() => setCurrent(k === "replies" ? DEFAULT_REPLY[tab] : fallbackOf(k))}
      />
      {dayWordWarning ? (
        <p role="status" className="rounded-2xl bg-wait-bg px-3.5 py-2.5 text-sm font-semibold text-wait">
          O {"{dia}"} já escreve “hoje”, “amanhã” ou a data. Tire o “hoje”/“amanhã” do texto para não repetir (e não
          ficar errado no aviso da véspera).
        </p>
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

      {withReplies ? (
        <section aria-label="Respostas do cliente" className="mt-2 grid gap-2.5 rounded-3xl bg-soft/60 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-bold">Quando o cliente responde</h3>
              <p className="text-sm font-semibold text-muted">
                {replyOn
                  ? "Resposta automática para quem ainda não confirmou. Vale para o 1º e o 2º aviso."
                  : "Desativada: o app entende a resposta e avisa você, mas ele não recebe nada."}
              </p>
            </div>
            <Switch checked={replyOn} onChange={setReplyOn} label="Respostas ativas" />
          </div>
          <Segmented
            label="Qual resposta"
            options={REPLY_TABS.map((t) => [t.kind, t.label] as const)}
            value={tab}
            onChange={setTab}
          />
          <TemplateArea
            label={`Texto da resposta ${REPLY_TABS.find((t) => t.kind === tab)!.label}`}
            value={replies[tab]}
            onChange={(v) => setReplies({ ...replies, [tab]: v })}
            chips={REPLY_CHIPS}
            invalid={err === "reply"}
            onReset={() => setReplies({ ...replies, [tab]: DEFAULT_REPLY[tab] })}
          />
          {panel ? null : (
            <p className="ml-auto min-w-0 max-w-[94%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-chat-out px-3.5 py-2.5 text-sm font-semibold leading-5">
              {replyText(tab, SAMPLE, sampleNow, { ...salon, replies: { [tab]: replies[tab] } })}
            </p>
          )}
        </section>
      ) : null}

      {reminder && !panel ? (
        <Segmented
          label="Prévia para"
          options={[
            [false, "Não confirmou"],
            [true, "Já confirmou"],
          ]}
          value={confirmed}
          onChange={setConfirmed}
        />
      ) : null}

      <div className={`grid gap-1.5 rounded-2xl bg-chat-bg p-3 ${panel ? "hidden" : ""}`}>
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
          Prévia{reminder ? (confirmed ? " · cliente que já confirmou" : " · cliente que ainda não confirmou") : ""}
        </p>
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

      {err ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          {err === "hours"
            ? k === "second"
              ? "O 2º aviso precisa ser mais perto do horário que o 1º (menos horas, entre 1 e 72)."
              : "Escolha entre 1 e 72 horas, mais que o 2º aviso."
            : `O texto pode ter até ${TEMPLATE_MAX} caracteres.`}
        </p>
      ) : null}

      <div className="grid grid-cols-[1fr_1.7fr] items-center gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          disabled={panel && !dirty}
          className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-50"
        >
          {panel ? "Desfazer" : "Fechar"}
        </button>
        <SubmitButton pendingLabel="Salvando…" className="!rounded-full">
          Salvar
        </SubmitButton>
      </div>
    </form>
  );
}

function Segmented<T extends string | boolean>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-full bg-soft p-1">
      {options.map(([v, text]) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className="min-h-10 flex-1 rounded-full px-2 text-sm font-bold text-muted transition-colors aria-checked:bg-primary aria-checked:text-white"
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Texto com as {chaves} em botões (entram onde está o cursor). */
function TemplateArea({
  label,
  value,
  onChange,
  chips,
  tall = false,
  invalid,
  onReset,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  chips: readonly (readonly [string, string])[];
  /** Desktop: caixa maior para o texto principal */
  tall?: boolean;
  invalid: boolean;
  onReset: () => void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  function insert(token: string) {
    const el = area.current;
    if (!el) return onChange(value + token);
    const { selectionStart: a, selectionEnd: b } = el;
    onChange(value.slice(0, a) + token + value.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + token.length, a + token.length);
    });
  }
  return (
    <div className="grid min-w-0 gap-2">
      <label className="grid gap-1 text-sm font-bold">
        {label}
        <textarea
          ref={area}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={tall ? 8 : 4}
          maxLength={TEMPLATE_MAX}
          aria-invalid={invalid}
          className={`${tall ? "min-h-52" : "min-h-28"} w-full resize-y rounded-3xl border px-5 py-3 text-base font-semibold leading-6`}
        />
      </label>
      <div className="flex flex-wrap gap-1.5" aria-label="Inserir dados do horário">
        {chips.map(([token, hint]) => (
          <button
            key={token}
            type="button"
            onClick={() => insert(token)}
            title={hint}
            aria-label={`Inserir ${hint}`}
            className="min-h-11 rounded-full bg-soft px-3 text-xs font-bold text-primary-text"
          >
            {token}
          </button>
        ))}
        <button
          type="button"
          onClick={onReset}
          className="min-h-11 rounded-full px-3 text-xs font-bold text-muted underline"
        >
          Restaurar padrão
        </button>
      </div>
    </div>
  );
}
