"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import { Icon, IconTile } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { useGlass } from "@/features/glass/useGlass";
import { useMediaQuery } from "@/lib/use-media";
import { sessionMessageLine } from "@/features/wallet/session-use";
import { saveMessagePrefs, setMessageOn, setRescheduleOfferAuto } from "./actions";
import { activeSummary, isOn, MESSAGE_ABOUT, MESSAGE_GROUPS, MESSAGE_NAME, OFF_CONSEQUENCE, offLine } from "./center";
import type { MessageKey, MessageSettings } from "./core";
import { MessageEditor } from "./MessageEditor";
import { MessageTile } from "./MessageTile";
import { MessagesHowItWorks } from "./MessagesHowItWorks";
import { MessagesPhone } from "./MessagesPhone";
import { RepliesEditor } from "./RepliesEditor";
import { fallbackOf, lockedPart, previewFor, templateOf, type MessageDraft } from "./preview";
import { type SalonMessageOpts } from "./text";
import { Aba, Abas } from "@/components/ui/Abas";

/** Desktop (lg do Tailwind): lista, editor fixo e celular ao vivo lado a lado, sem folha. */
const DESK_QUERY = "(min-width: 64rem)";

const SHEET_BOTTOM =
  "fixed inset-x-0 bottom-0 mx-auto flex max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-20px))] max-w-[560px] flex-col rounded-t-3xl pt-4 outline-none";

/**
 * Central de mensagens: as mensagens automáticas em 3 grupos pela jornada. Cada linha mostra o estado de três jeitos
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
  /** Endereço do estúdio (Ajustes > Estabelecimento); vazio = {endereco}/{mapa} somem da mensagem */
  address: string;
  /**
   * Primeiro acesso: só os grupos (mesmas linhas, switches e editor).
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
    if (desk && key === selected && key !== "replies") setVersion((v) => v + 1);
    start(async () => {
      const res = await setMessageOn(key, on).catch(() => null);
      setBusy(null);
      if (!res?.ok) {
        setS(before);
        if (desk && key === selected && key !== "replies") setVersion((v) => v + 1);
        notify.error(res && !res.ok ? res.code : "UNKNOWN", () => toggle(key, on));
        return;
      }
      notify.success(`${MESSAGE_NAME[key]}: ${on ? "ligado" : "desligado"}`);
      router.refresh();
    });
  }

  const head = compact ? null : (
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

  const glass = useGlass();
  const groups = (
    <div className={`grid min-w-0 gap-3 ${compact ? "text-left" : ""}`}>
      {MESSAGE_GROUPS.map((g) => {
        return (
          <section
            key={g.title}
            aria-label={g.title}
            className={glass ? "min-w-0" : "glass min-w-0 overflow-hidden rounded-[1.75rem]"}
          >
            <header className="flex items-center gap-3 px-4 pb-2 pt-3">
              <IconTile name={g.icon} tint={g.tint} />
              <div className="min-w-0">
                <h2 className="font-bold">{g.title}</h2>
                <p className="text-xs font-semibold text-muted">{g.hint}</p>
              </div>
            </header>
            <ul className={glass ? "grid grid-cols-2 gap-2" : undefined}>
              {g.keys.map((key) => {
                const acoes = {
                  busy: busy === key,
                  onOpen: () => (desk ? choose(key) : setEditing({ key, open: true })),
                  onToggle: (next: boolean) => (next ? toggle(key, true) : setTurningOff({ key, open: true })),
                };
                return glass ? (
                  <MessageTile
                    key={key}
                    k={key}
                    on={isOn(key, s)}
                    tint={g.tint}
                    quando={hoursTag(key, s)}
                    previa={key === "second" ? SECOND_LINE : rowPreview(key, s, salon)}
                    fixa={key === "second"}
                    larga={g.keys.length === 1}
                    {...acoes}
                  />
                ) : (
                  <Row key={key} k={key} s={s} salon={salon} selected={desk && key === selected} {...acoes} />
                );
              })}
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
          <Link href="/ajustes/estabelecimento#endereco" className="-my-3 inline-block py-3 font-bold text-primary-text underline">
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
            <p className="pb-2 text-sm font-semibold text-muted">{MESSAGE_ABOUT[selected]}</p>
            <EditorFor
              key={`${selected}-${version}`}
              k={selected}
              s={s}
              salon={salon}
              panel
              official={official}
              confirmed={confirmed}
              onDraft={setDraft}
              onToggle={(on) => toggle(selected, on)}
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
              <Botao
                type="button"
                onClick={() => setLeaving({ ...leaving, open: false })}
                className="btn-glass min-h-12 rounded-full px-4 font-bold"
              >
                Continuar editando
              </Botao>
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
        onToggle={(on) => toggle(editing.key, on)}
        onClose={() => setEditing({ ...editing, open: false })}
        onSaved={(next) => {
          setS(next);
          // As respostas voltam para as três linhas na mesma folha
          if (editing.key !== "replies") setEditing({ ...editing, open: false });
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

/** O 2º aviso repete o 1º: no lugar da prévia. */
const SECOND_LINE = "Igual ao 1º aviso, mais perto do horário";

/** Quando a mensagem sai; vazio nas que saem na hora. */
const hoursTag = (k: MessageKey, s: MessageSettings) =>
  k === "first" ? `${s.hours} h antes` : k === "second" && isOn(k, s) ? `${s.secondHours} h antes` : "";

/** Prévia de uma linha (texto do app ou da dona, com as chaves preenchidas). */
function rowPreview(key: MessageKey, s: MessageSettings, salon: SalonMessageOpts): string {
  if (key === "replies") return "Quando ele confirma, quer remarcar ou cancelar";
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
  // 2º aviso repete o 1º, só mais perto do horário: só liga/desliga, sem editar o texto
  const fixed = k === "second";
  const hours = hoursTag(k, s);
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
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className={`flex flex-wrap items-center gap-1.5 font-bold ${on ? "" : "text-muted"}`}>
            {MESSAGE_NAME[k]}
            {hours ? <span className="font-semibold text-muted">{hours}</span> : null}
          </span>
          <span className={`truncate text-sm font-semibold text-muted ${on ? "" : "italic"}`}>
            {on ? (fixed ? SECOND_LINE : rowPreview(k, s, salon)) : "O cliente não recebe"}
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
  const glass = useGlass();
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content className={sheetClass(side, SHEET_BOTTOM, "sheet z-50 flex flex-col")}>
          {glass ? (
            <SidePanelClose />
          ) : (
            <Drawer.Close
              aria-label="Fechar"
              className="absolute right-3 top-3 grid size-11 place-content-center rounded-full text-muted focus-visible:outline-2 focus-visible:outline-primary md:right-4 md:top-[max(env(safe-area-inset-top),16px)]"
            >
              <span aria-hidden="true" className="text-2xl leading-none">
                ×
              </span>
            </Drawer.Close>
          )}
          <div className="pl-5 pr-14 md:pl-0 md:pr-10">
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
          <Botao data-ajuda="manter-ativa" type="button" onClick={onClose} className="btn-glass min-h-12 rounded-full px-4 font-bold">
            Manter ativa
          </Botao>
          <button
            data-ajuda="desativar-mensagem"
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
        <button data-ajuda="" type="button" onClick={openSheet} className={pill}>
          Nome: <b className="text-primary-text">{settings.fullName ? "contato" : "primeiro"}</b>
        </button>
        <button data-ajuda="" type="button" onClick={openSheet} className={pill}>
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
            <Abas
              papel="radiogroup"
              label="Nome nas mensagens"
              value={String(fullName)}
              antes="grid grid-cols-2 gap-1 rounded-full bg-soft p-1"
              className="grid grid-cols-2"
            >
              {(
                [
                  [false, "Só o primeiro nome"],
                  [true, "Nome do contato"],
                ] as const
              ).map(([value, label]) => (
                <Aba
                  key={label}
                  on={fullName === value}
                  role="radio"
                  aria-checked={fullName === value}
                  onClick={() => setFullName(value)}
                  antes="min-h-11 rounded-full px-3 text-sm font-bold text-muted transition-colors aria-checked:bg-primary aria-checked:text-on-primary aria-checked:shadow-sm"
                  className="px-2 text-sm"
                >
                  {label}
                </Aba>
              ))}
            </Abas>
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
  onToggle,
  official,
  onClose,
  onSaved,
}: {
  official: boolean;
  k: MessageKey;
  open: boolean;
  s: MessageSettings;
  salon: SalonMessageOpts;
  onToggle: (on: boolean) => void;
  onClose: () => void;
  onSaved: (s: MessageSettings) => void;
}) {
  return (
    <SheetShell open={open} onClose={onClose} title={MESSAGE_NAME[k]} description={MESSAGE_ABOUT[k]}>
      {/* A chave remonta o formulário a cada mensagem aberta (estado novo, sem resto da anterior) */}
      {open ? (
        <EditorFor
          key={k}
          k={k}
          s={s}
          salon={salon}
          panel={false}
          official={official}
          onToggle={onToggle}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </SheetShell>
  );
}

/** Cada assunto na sua folha. */
function EditorFor({
  k,
  onToggle,
  confirmed,
  official,
  ...props
}: Omit<React.ComponentProps<typeof MessageEditor>, "k"> & { k: MessageKey; onToggle: (on: boolean) => void }) {
  if (k === "replies") return <RepliesEditor {...props} onToggle={onToggle} />;
  // O 2º aviso não abre editor: a linha dele só liga e desliga
  if (k === "second") return null;
  const editor = <MessageEditor {...props} k={k} confirmed={confirmed} official={official} />;
  if (k !== "reschedule") return editor;
  return (
    <>
      <OfferModeSetting initial={props.s.rescheduleOfferAuto} />
      {editor}
    </>
  );
}

/** Quando a cliente responde a um dos horários oferecidos: remarcar sozinho (padrão) ou só avisar a profissional. */
function OfferModeSetting({ initial }: { initial: boolean }) {
  const [auto, setAuto] = useState(initial);
  const [, start] = useTransition();
  const choose = (v: boolean) => {
    const before = auto;
    setAuto(v);
    start(async () => {
      const res = await setRescheduleOfferAuto(v).catch(() => null);
      if (!res || !res.ok) {
        setAuto(before);
        notify.error(res ? res.code : "NETWORK");
      }
    });
  };
  return (
    <div className="grid gap-1.5 px-1 pb-3">
      <p className="text-sm font-bold">Quando o cliente escolher um horário que você ofereceu</p>
      <Segmented
        label="Quando o cliente escolher um horário"
        options={[
          [true, "Remarcar sozinho"],
          [false, "Me avisar para eu decidir"],
        ]}
        value={auto}
        onChange={choose}
      />
    </div>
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
    <Abas papel="radiogroup" label={label} value={String(value)} antes="flex gap-1 rounded-full bg-soft p-1">
      {options.map(([v, text]) => (
        <Aba
          key={String(v)}
          on={value === v}
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          antes="min-h-10 flex-1 rounded-full px-2 text-sm font-bold text-muted transition-colors aria-checked:bg-primary aria-checked:text-white"
          className="flex-1 px-2 text-sm"
        >
          {text}
        </Aba>
      ))}
    </Abas>
  );
}
