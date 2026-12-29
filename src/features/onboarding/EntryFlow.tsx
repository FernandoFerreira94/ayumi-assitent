"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { segmentOf, writeSegCookie } from "@/lib/segment-device";
import { notify } from "@/components/feedback/toast";
import { LaunchNotice } from "@/features/launch/LaunchNotice";
import { Icon, IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { activeSummary } from "@/features/reminders/center";
import type { MessageSettings } from "@/features/reminders/core";
import { MessagesCenter } from "@/features/reminders/MessagesCenter";
import { authClient } from "@/lib/auth-client";
import { BringClientsCard } from "@/features/contacts/BringClientsCard";
import { ImportSheet } from "@/features/contacts/ImportSheet";
import { declineContacts } from "@/features/contacts/share-actions";
import { AssistantScreen } from "./AssistantScreen";
import type { Day } from "@/features/hours/slots";
import { AppStoreBadge } from "@/features/install/AppStoreBadge";
import { InstallSheet } from "@/features/install/InstallGuide";
import { PlayBadge } from "@/features/install/PlayBadge";
import { useInstall } from "@/features/install/useInstall";
import { detectPlatform } from "@/features/install/platform";
import { isNativeShell } from "@/features/install/platform";
import { nativePushPlatform } from "@/features/native/push";
import { lockPlugin, type LockStatus } from "@/features/native/lock";
import { useWidgetSteps } from "@/features/native/use-widget-steps";
import { WIDGET_PITCH, WIDGET_TITLE } from "@/features/native/widget-hint";
import { LockScreen } from "./LockScreen";
import { locationGranted } from "@/features/owner-notices/device-location";
import { enableDeviceLocation } from "@/features/owner-notices/enable-location";
import { enablePush } from "@/features/push/enable";
import { usePushState } from "@/features/push/use-push-state";
import { finishOnboarding } from "./actions";
import { CalendarArt, PushArt, WeatherArt } from "./EntryArt";
import { EntryHours } from "./EntryHours";
import { EntrySalon } from "./EntrySalon";
import { EntryYou } from "./EntryYou";
import { continuesToHours } from "./profile";
import { EntryScreen, HiddenDots, LinkButton, Note, PrimaryButton, SecondaryButton } from "./EntryScreen";
import { describeHours } from "./hours";
import type { StudioAddress } from "@/features/salon/address";
import type { Segment } from "@/features/salon/schema";
import { firstName } from "@/lib/names";
import {
  CONTACTS_DOTS,
  hiddenDots,
  installHowFor,
  resumeStep,
  nextStep,
  prevStep,
  resolveStep,
  summaryRows,
  type EntryFacts,
  type EntryResults,
  type EntryStep,
  type InstallHow,
  type LockFact,
  type PushFact,
} from "./steps";

const noop = () => () => {};

/** Fato "avisos" deste aparelho, a partir do estado do push e de onde o app está aberto. */
function usePushFact(publicKey: string | null): PushFact {
  const state = usePushState();
  const install = useInstall();
  const native = useSyncExternalStore(noop, nativePushPlatform, () => null);
  if (state === "checking") return "checking";
  if (state === "on" || state === "denied") return state;
  if (state === "unsupported") return install?.platform === "ios" ? "install" : "none";
  return !native && !publicKey ? "none" : "ask";
}

/** O que ensinar na tela final sobre ter o Bubbly na tela do celular (null: nada). */
function useInstallHow(): InstallHow | null {
  const install = useInstall();
  const hasWidget = useWidgetSteps() !== null;
  const ua = useSyncExternalStore(noop, () => navigator.userAgent, () => "");
  return installHowFor({ hasWidget, platform: install?.platform ?? null, ua });
}

/** "iPhone" no iPhone, "celular" no resto: é onde a pessoa liga a permissão depois. */
function usePhoneWord() {
  return useSyncExternalStore(
    noop,
    () => (detectPlatform(navigator.userAgent, navigator.maxTouchPoints) === "ios" ? "iPhone" : "celular"),
    () => "celular",
  );
}

/** Fato "bloqueio" deste aparelho: só pergunta se dá para ligar e nenhuma opção está ligada. */
function useLockFact(): { fact: LockFact; kind: LockStatus["kind"] } {
  const [state, setState] = useState<{ fact: LockFact; kind: LockStatus["kind"] }>({ fact: "checking", kind: "generic" });
  useEffect(() => {
    let alive = true;
    void (async () => {
      const s = await lockPlugin()?.status().catch(() => null);
      if (alive) setState({ fact: s?.available && !s.open && !s.actions ? "ask" : "none", kind: s?.kind ?? "generic" });
    })();
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

type Sub = "main" | "iphone";

export function EntryFlow({
  firstName: initialFirstName,
  person: initialPerson,
  salon: initialSalon,
  address,
  profileComplete,
  onboardingPending,
  initialWeek,
  holidaysOff,
  messages,
  messageAddress,
  whatsappOn,
  googleConnected,
  locationOn,
  publicKey,
  startAt,
  googleFailed,
  iphoneCard,
  isProfessional,
  soloSalon,
  resumeKey = "",
}: {
  firstName: string;
  person: { firstName: string; lastName: string };
  salon: { name: string; businessPhone: string; phoneFromWhatsapp: boolean; segments: Segment[] };
  address: StudioAddress;
  profileComplete: boolean;
  onboardingPending: boolean;
  initialWeek: Day[];
  holidaysOff: boolean | null;
  /** Central de mensagens (já ativas por padrão): a tela Mensagens mostra e deixa editar. */
  messages: MessageSettings;
  /** Endereço do estúdio, para a prévia da mensagem. */
  messageAddress: string;
  /** WhatsApp já conectado (conta antiga): o resumo não fala em "conectar depois". */
  whatsappOn: boolean;
  googleConnected: boolean;
  locationOn: boolean;
  publicKey: string | null;
  /** Depois do Google a página volta direto para a Agenda. */
  startAt: EntryStep;
  googleFailed: boolean;
  /** Passo a passo do Calendário do iPhone (o mesmo cartão de Ajustes › Calendários). */
  iphoneCard: ReactNode;
  /** Profissional de salão com equipe vê o convite para trazer os clientes dela. */
  isProfessional: boolean;
  soloSalon: boolean;
  /** Conta, para guardar neste aparelho onde a pessoa parou. */
  resumeKey?: string;
}) {
  const router = useRouter();
  const phone = usePhoneWord();
  const push = usePushFact(publicKey);
  const lock = useLockFact();
  const [step, setStep] = useState<EntryStep>(startAt);
  const [sub, setSub] = useState<Sub>("main");
  const [week, setWeek] = useState<Day[]>(initialWeek);
  const [locationNow, setLocationNow] = useState(locationOn);
  const [person, setPerson] = useState(initialPerson);
  const [greetName, setGreetName] = useState(initialFirstName);
  const [salonName, setSalonName] = useState(initialSalon.name);
  const [segments, setSegments] = useState<Segment[]>(initialSalon.segments);
  const [results, setResults] = useState<EntryResults>({
    push: "skipped",
    calendar: "skipped",
    location: "skipped",
    lock: "skipped",
  });
  const profileOnly = !continuesToHours(onboardingPending);
  const installHow = useInstallHow();
  const facts: EntryFacts = {
    push,
    googleConnected,
    locationOn: locationNow,
    lock: lock.fact,
    profileComplete,
    installHow,
    isProfessional,
    soloSalon,
  };

  // Só sai da tela `from` se ainda for ela: evita pular duas telas quando o estado do aparelho muda no meio
  const advance = useCallback(
    (from: EntryStep, patch?: Partial<EntryResults>, over?: Partial<EntryFacts>) => {
      if (patch) setResults((r) => ({ ...r, ...patch }));
      setSub("main");
      setStep((s) =>
        s === from
          ? nextStep(from, {
              push,
              googleConnected,
              locationOn: locationNow,
              lock: lock.fact,
              profileComplete,
              installHow,
              isProfessional,
              soloSalon,
              ...over,
            })
          : s,
      );
    },
    [push, googleConnected, locationNow, lock.fact, profileComplete, installHow, isProfessional, soloSalon],
  );

  // Voltar: vai à tela anterior que aparece neste aparelho
  const back = (from: EntryStep) => {
    const p = prevStep(from, facts);
    if (!p) return undefined;
    return () => {
      setSub("main");
      setStep(p);
    };
  };

  // Guarda onde a pessoa está neste aparelho, para continuar dali se fechar no meio
  const stored = `bubbly:entrada:${resumeKey}`;
  const resumed = useRef(false);
  useEffect(() => {
    try {
      if (!resumed.current) {
        resumed.current = true;
        const next = resumeStep(localStorage.getItem(stored), startAt, facts);
        // Depois do efeito: trocar o passo dentro dele redesenharia em cascata
        if (next !== startAt) return queueMicrotask(() => setStep(next));
      }
      if (step === "done") localStorage.removeItem(stored);
      else localStorage.setItem(stored, step);
    } catch {
      // Armazenamento bloqueado: começa do início, como antes
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só muda com o passo
  }, [step]);

  // Voltou do Google já com a agenda aceita (ou o aparelho já tinha tudo): não mostra a tela à toa
  const shown = step === "done" ? step : resolveStep(step, facts);
  // Avisos aparecem só quando o aparelho já respondeu se dá para pedir; "pronto" resolve sozinho
  const waiting = (shown === "push" && push === "checking") || (shown === "lock" && lock.fact === "checking");

  return (
    <HiddenDots.Provider value={hiddenDots(push)}>
      {shown === "you" && (
        <EntryYou
          initial={person}
          profileOnly={profileOnly}
          // Conta antiga só preenche o perfil: não passa pelo mascote, então não há para onde voltar
          onBack={profileOnly ? undefined : back("you")}
          onContinue={(next) => {
            setPerson(next);
            setGreetName(firstName(next.firstName) || greetName);
            advance("you");
          }}
        />
      )}
      {shown === "salon" && (
        <EntrySalon
          person={person}
          initial={{
            name: initialSalon.name,
            businessPhone: initialSalon.businessPhone,
            segments: initialSalon.segments,
          }}
          address={address}
          phoneFromWhatsapp={initialSalon.phoneFromWhatsapp}
          profileOnly={profileOnly}
          onBack={() => setStep("you")}
          onSaved={(name, segs) => {
            setSalonName(name);
            setSegments(segs);
            // Barbearia: o aparelho já lembra (login e ícone com o Topete)
            writeSegCookie(segmentOf(segs));
            setGreetName(firstName(person.firstName) || greetName);
            if (profileOnly) {
              router.replace("/agenda");
              return;
            }
            advance("salon");
            // A prévia das mensagens usa o nome e o endereço que acabaram de ser salvos
            router.refresh();
          }}
        />
      )}
      {shown === "assistant" && <AssistantScreen segments={segments} onBack={back("assistant")} onDone={() => advance("assistant")} />}
      {shown === "contacts" && <ContactsScreen salonName={salonName} onBack={back("contacts")} onDone={() => advance("contacts")} />}
      {shown === "hours" && (
        <EntryHours
          initial={initialWeek}
          holidaysOff={holidaysOff}
          onBack={back("hours")}
          onSaved={(w) => {
            setWeek(w);
            advance("hours");
          }}
        />
      )}
      {shown === "messages" && (
        <MessagesScreen
          settings={messages}
          salonName={salonName}
          address={messageAddress}
          onBack={back("messages")}
          onDone={() => advance("messages")}
        />
      )}
      {shown === "push" && !waiting && <PushScreen push={push} publicKey={publicKey} phone={phone} onBack={back("push")} onDone={advance} />}
      {shown === "calendar" &&
        (sub === "iphone" ? (
          <IphoneScreen
            card={iphoneCard}
            onBack={() => setSub("main")}
            onDone={() => advance("calendar", { calendar: "iphone" })}
          />
        ) : (
          <CalendarScreen
            failed={googleFailed}
            onBack={back("calendar")}
            onIphone={() => setSub("iphone")}
            onSkip={() => advance("calendar", { calendar: "skipped" })}
            onOnlyBubbly={() => advance("calendar", { calendar: "bubbly" })}
          />
        ))}
      {shown === "location" && (
        <LocationScreen
          phone={phone}
          onBack={back("location")}
          onDone={(r) => {
            if (r === "on") setLocationNow(true);
            advance("location", { location: r }, { locationOn: r === "on" });
          }}
        />
      )}
      {shown === "lock" && !waiting && (
        <LockScreen kind={lock.kind} onBack={back("lock")} onDone={(r) => advance("lock", { lock: r })} />
      )}
      {shown === "intro" && <IntroScreen onBack={back("intro")} onDone={() => advance("intro")} />}
      {shown === "install" && installHow && (
        <InstallScreen how={installHow} onBack={back("install")} onDone={() => advance("install")} />
      )}
      {shown === "done" && (
        <DoneScreen
          firstName={greetName}
          salonName={salonName}
          hours={describeHours(week)}
          rows={summaryRows(results, facts)}
          messagesOn={activeSummary(messages).on}
          whatsappOn={whatsappOn}
          onGo={async () => {
            const res = await finishOnboarding().catch(() => null);
            if (!res?.ok) return notify.error(res ? res.code : "NETWORK");
            router.replace("/agenda");
          }}
        />
      )}
    </HiddenDots.Provider>
  );
}

/**
 * Mensagens: já vêm ativas com o texto padrão. Mostra como a cliente recebe e deixa ligar, desligar e editar (mesma
 * Central de Ajustes, sem o resumo e o rodapé). Nada trava: "Continuar" aceita como estão.
 */
function MessagesScreen({
  settings,
  salonName,
  address,
  onBack,
  onDone,
}: {
  settings: MessageSettings;
  salonName: string;
  address: string;
  onBack?: () => void;
  onDone: () => void;
}) {
  // A central começa fechada: ela já abre folhas, então abre na própria tela (não em outra folha)
  const [open, setOpen] = useState(false);
  return (
    <EntryScreen
      step="messages"
      align={open ? "start" : "center"}
      title="Suas mensagens já estão prontas"
      how={
        <p>
          Elas só saem depois que você conectar o WhatsApp, em Ajustes. Você pode mudar o texto ou desligar qualquer uma.
        </p>
      }
      onSkip={onDone}
      onBack={onBack}
      actions={<PrimaryButton onClick={onDone}>Continuar</PrimaryButton>}
    >
      {open ? null : <Mascot size={96} mood="happy" idle />}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="min-h-11 rounded-full px-4 text-sm font-bold text-primary-text"
      >
        {open ? "Esconder mensagens" : "Ver e editar mensagens"}
      </button>
      {open ? (
        <div className="w-full">
          <MessagesCenter compact settings={settings} salonName={salonName} address={address} />
        </div>
      ) : null}
    </EntryScreen>
  );
}

/** Trazer os clientes dela: nada vem marcado, e "Agora não" não trava (fica registrado como recusado). */
function ContactsScreen({ salonName, onBack, onDone }: { salonName: string; onBack?: () => void; onDone: () => void }) {
  const [picking, setPicking] = useState(false);

  function skip() {
    // Sem esperar: falha em registrar a recusa não pode prender a pessoa na entrada
    void declineContacts().catch(() => undefined);
    onDone();
  }

  return (
    <EntryScreen
      step="contacts"
      dots={CONTACTS_DOTS}
      onBack={onBack}
      title="Quer trazer seus clientes?"
      icon={{ name: "users", tint: "orange" }}
      how={<p>Você escolhe quais contatos do seu celular ou do Google entram no {salonName}. Assim fica fácil agendar.</p>}
    >
      <BringClientsCard mode="entry" onPick={() => setPicking(true)} onSkip={skip} />
      <ImportSheet preselect={false} trigger={false} open={picking} onOpenChange={setPicking} onImported={onDone} />
    </EntryScreen>
  );
}

/** Cartões de "O que o Bubbly faz": uma frase e um mini exemplo de cada parte do app. */
const INTRO: { title: string; text: string; icon: IconName; tint: Tint; sample: [string, string, boolean][] }[] = [
  {
    title: "Agenda",
    text: "Marque em 3 toques. O Bubbly avisa, lembra e pede a confirmação do cliente sozinho.",
    icon: "calendar",
    tint: "lavender",
    sample: [
      ["09:00 · Carla · Sobrancelha", "Confirmou", true],
      ["11:00 · Bia · Unhas", "Aguardando", false],
      ["14:00 · Vaga livre", "", false],
    ],
  },
  {
    title: "Clientes",
    text: "Cada cliente com telefone, histórico e o que costuma fazer. Dá para trazer do celular.",
    icon: "users",
    tint: "orange",
    sample: [
      ["Carla Souza", "12 visitas", true],
      ["Bia Lima", "Faz 40 dias", false],
      ["Ana Reis", "Nova", false],
    ],
  },
  {
    title: "Vagas",
    text: "Os horários livres da semana num lugar só, prontos para oferecer a quem quer encaixe.",
    icon: "sparkles",
    tint: "blue",
    sample: [
      ["Hoje · 14:00", "1 h livre", true],
      ["Amanhã · 10:30", "2 h livres", true],
      ["Sex · 16:00", "1 h livre", true],
    ],
  },
  {
    title: "Financeiro",
    text: "Quanto entrou, quanto saiu e o que ainda vai entrar, sem planilha.",
    icon: "wallet",
    tint: "green",
    sample: [
      ["Recebido no mês", "R$ 3.240", true],
      ["Despesas", "R$ 820", false],
      ["A receber", "R$ 610", false],
    ],
  },
];

/** "O que o Bubbly faz": 4 cartões, um por vez, com "Pular apresentação". Onde a atenção está alta. */
function IntroScreen({ onBack, onDone }: { onBack?: () => void; onDone: () => void }) {
  const [at, setAt] = useState(0);
  const card = INTRO[at];
  const last = at === INTRO.length - 1;
  return (
    <EntryScreen
      step="intro"
      title="Tudo o que o Bubbly faz por você"
      onSkip={onDone}
      onBack={onBack}
      skipLabel="Pular apresentação"
      actions={
        <>
          <PrimaryButton onClick={() => (last ? onDone() : setAt(at + 1))}>
            {last ? "Continuar" : "Próximo"}
          </PrimaryButton>
          {at > 0 ? <LinkButton onClick={() => setAt(at - 1)}>Voltar</LinkButton> : null}
        </>
      }
    >
      <section
        aria-label={`${card.title}, ${at + 1} de ${INTRO.length}`}
        aria-live="polite"
        className="glass grid w-full gap-3 rounded-[1.75rem] p-4 text-left"
      >
        <div className="flex items-center gap-3">
          <IconTile name={card.icon} tint={card.tint} size="lg" />
          <h2 className="flex-1 text-lg font-bold">{card.title}</h2>
          <span className="text-xs font-bold tabular-nums text-muted">
            {at + 1} de {INTRO.length}
          </span>
        </div>
        <p className="text-[15px] font-semibold leading-snug text-muted">{card.text}</p>
        <ul aria-label="Exemplo" className="grid gap-1.5">
          {card.sample.map(([label, status, ok]) => (
            <li key={label} className="flex items-center gap-2 rounded-2xl bg-soft px-3 py-2.5 text-sm font-bold">
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {status ? <span className={`text-xs ${ok ? "text-ok" : "text-muted"}`}>{status}</span> : null}
            </li>
          ))}
        </ul>
      </section>
      <div className="flex gap-1.5" aria-hidden="true">
        {INTRO.map((c, i) => (
          <span key={c.title} className={`h-1.5 rounded-full ${i === at ? "w-5 bg-primary" : "w-1.5 bg-line"}`} />
        ))}
      </div>
    </EntryScreen>
  );
}

/**
 * Última tela: só o desenho e a ação. Os três passos moram na folha de instalar (`InstallSheet`, a mesma do login e do
 * header). Dentro do navegador do Instagram/Facebook o app não instala: essa tela segue como estava até a saída do
 * Instagram (PR seguinte), com os passos na tela.
 */
function InstallScreen({ how, onBack, onDone }: { how: InstallHow; onBack?: () => void; onDone: () => void }) {
  const install = useInstall();
  const [copied, setCopied] = useState(false);
  const [sheet, setSheet] = useState(false);
  const inApp = how === "in-app";
  const android = how === "android";
  const appStore = how === "app-store";
  const widget = how === "widget";
  const widgetSteps = useWidgetSteps() ?? [];
  const widgetIcons = ["phone", "plus", "calendar"] as const;
  const steps: [string, IconName][] = widget ? widgetSteps.map((label, i) => [label, widgetIcons[i]!]) : [
    ["Toque nos três pontinhos (⋯) no canto da tela", "external"],
    ["Escolha “Abrir no navegador”", "external"],
    ["Entre de novo e instale pelo navegador", "phone"],
  ];
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
    } catch {
      notify.error("UNKNOWN");
    }
  }
  return (
    <EntryScreen
      step="install"
      title={
        widget
          ? WIDGET_TITLE
          : inApp
          ? "Abra no navegador para instalar"
          : android
            ? "Baixe o Bubbly na Play Store"
            : appStore
              ? "Baixe o Bubbly na App Store"
              : WIDGET_TITLE
      }
      how={
        inApp ? (
          <p>Você abriu por dentro de outro app, e ele não instala. Abra no navegador do celular e siga os passos.</p>
        ) : undefined
      }
      onSkip={onDone}
      onBack={onBack}
      skipLabel="Fazer depois"
      actions={
        widget ? (
          <PrimaryButton onClick={onDone}>Continuar</PrimaryButton>
        ) : inApp ? (
          <>
            <PrimaryButton onClick={() => void copyLink()}>{copied ? "Link copiado" : "Copiar o link do Bubbly"}</PrimaryButton>
            <LinkButton onClick={onDone}>Continuar</LinkButton>
          </>
        ) : android || appStore ? (
          <>
            {appStore ? <AppStoreBadge height={62} className="mx-auto" /> : <PlayBadge width={240} className="mx-auto" />}
            <LinkButton onClick={onDone}>Continuar</LinkButton>
          </>
        ) : (
          <>
            <PrimaryButton onClick={() => setSheet(true)}>Ver como instalar</PrimaryButton>
            <LinkButton onClick={onDone}>Continuar</LinkButton>
          </>
        )
      }
    >
      {inApp || widget ? (
        <ol className="grid w-full gap-2.5">
          {steps.map(([label, icon], i) => (
            <li key={label} className="glass flex items-center gap-3 rounded-[1.5rem] px-4 py-3 text-sm font-bold">
              <span className="grid size-7 place-content-center rounded-full bg-primary text-xs text-on-primary">{i + 1}</span>
              <span className="flex-1">{label}</span>
              <Icon name={icon} size={20} />
            </li>
          ))}
        </ol>
      ) : (
        <>
          <Mascot size={120} mood="happy" idle />
          {android ? <p className="text-center text-sm font-semibold text-muted">{WIDGET_PITCH}</p> : null}
        </>
      )}
      {install ? <InstallSheet install={install} open={sheet} onOpenChange={setSheet} /> : null}
    </EntryScreen>
  );
}

function PushScreen({
  push,
  publicKey,
  phone,
  onBack,
  onDone,
}: {
  push: PushFact;
  publicKey: string | null;
  phone: string;
  onBack?: () => void;
  onDone: (from: EntryStep, patch?: Partial<EntryResults>, over?: Partial<EntryFacts>) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  const denied = push === "denied" || refused;
  const skip = () => onDone("push", { push: denied ? "denied" : "skipped" });

  async function enable() {
    setBusy(true);
    const res = await enablePush(publicKey);
    setBusy(false);
    if (res.ok) return onDone("push", { push: "on" }, {});
    if (res.reason === "denied") return setRefused(true);
    notify.error(res.code, () => void enable());
  }

  return (
    <EntryScreen
      step="push"
      title="Saiba na hora quando o cliente responder"
      how={
        <>
          <p>
            Avisamos quando alguém confirma, pede para remarcar ou marca pelo WhatsApp, e damos bom dia antes do
            primeiro cliente.
          </p>
          <p>Você muda isso quando quiser em Ajustes.</p>
        </>
      }
      onSkip={skip}
      onBack={onBack}
      actions={
        denied ? (
          <>
            <Note tone="wait">
              Avisos desligados. Você ainda vê tudo no sino do app. Para ligar depois: Ajustes do {phone} › Notificações
              › Bubbly
            </Note>
            <PrimaryButton onClick={skip}>Continuar</PrimaryButton>
          </>
        ) : (
          <>
            <PrimaryButton onClick={() => void enable()} busy={busy}>
              <Icon name="bell" size={22} />
              Ativar avisos
            </PrimaryButton>
            <LinkButton onClick={skip}>Agora não</LinkButton>
          </>
        )
      }
    >
      <PushArt muted={denied} />
    </EntryScreen>
  );
}

function CalendarScreen({
  failed,
  onBack,
  onIphone,
  onSkip,
  onOnlyBubbly,
}: {
  failed: boolean;
  onBack?: () => void;
  onIphone: () => void;
  onSkip: () => void;
  onOnlyBubbly: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function connect() {
    setBusy(true);
    // App da loja: liga pelo navegador do sistema (o Google não abre na WebView) e volta para esta etapa
    if (isNativeShell(navigator.userAgent)) {
      const { startNativeGoogleLink } = await import("@/features/native/google-login");
      const opened = await startNativeGoogleLink("/primeiro-acesso?etapa=agenda", () => setBusy(false));
      if (!opened) {
        setBusy(false);
        notify.error("NETWORK", () => void connect());
      }
      return;
    }
    const { error } = await authClient.linkSocial({
      provider: "google",
      callbackURL: "/primeiro-acesso?etapa=agenda",
      errorCallbackURL: "/primeiro-acesso?etapa=agenda&google=erro",
    });
    if (error) {
      setBusy(false);
      notify.error("NETWORK", () => void connect());
    }
    // Sem erro: o navegador segue para o Google e a página volta aqui
  }

  return (
    <EntryScreen
      step="calendar"
      title="Quer juntar com a agenda do celular?"
      how={
        <p>
          É opcional: o Bubbly já tem agenda própria. Juntando, seus horários vão para o Google Agenda e o que já está
          marcado lá fica bloqueado aqui.
        </p>
      }
      onBack={onBack}
      onSkip={onSkip}
      actions={
        failed ? (
          <>
            <Note>
              Google não conectado. Tudo bem: a agenda do Bubbly funciona sozinha, e dá para conectar em Ajustes ›
              Calendários.
            </Note>
            <PrimaryButton onClick={onOnlyBubbly}>Usar só a agenda do Bubbly</PrimaryButton>
            <LinkButton onClick={onIphone}>Uso o Calendário do iPhone</LinkButton>
          </>
        ) : (
          <>
            <PrimaryButton onClick={() => void connect()} busy={busy}>
              <span className="grid size-7 place-content-center rounded-full bg-white">
                <Icon name="google" size={18} />
              </span>
              Conectar Google Agenda
            </PrimaryButton>
            <SecondaryButton onClick={onOnlyBubbly}>Usar só a agenda do Bubbly</SecondaryButton>
            <LinkButton onClick={onIphone}>Uso o Calendário do iPhone</LinkButton>
          </>
        )
      }
    >
      <CalendarArt muted={failed} />
    </EntryScreen>
  );
}

/** Passo a passo do Calendário do iPhone: o mesmo cartão de Ajustes › Calendários, sem sair da entrada. */
function IphoneScreen({ card, onBack, onDone }: { card: ReactNode; onBack: () => void; onDone: () => void }) {
  return (
    <EntryScreen
      step="calendar"
      title="Calendário do iPhone"
      how={
        <p>
          Siga o passo a passo para ver seus agendamentos no app Calendário. Dá para fazer agora ou depois, em Ajustes
          › Calendários.
        </p>
      }
      actions={
        <>
          <PrimaryButton onClick={onDone}>Continuar</PrimaryButton>
          <LinkButton onClick={onBack}>Voltar</LinkButton>
        </>
      }
    >
      <div className="grid w-full gap-3">{card}</div>
    </EntryScreen>
  );
}

function LocationScreen({
  phone,
  onBack,
  onDone,
}: {
  phone: string;
  onBack?: () => void;
  onDone: (r: "on" | "denied" | "skipped") => void;
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  // Permissão já dada: salva a cidade em silêncio e segue, sem mostrar a tela
  const [probing, setProbing] = useState(true);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (await locationGranted()) {
        const res = await enableDeviceLocation();
        if (alive && res.ok) return onDone("on");
      }
      if (alive) setProbing(false);
    })();
    return () => {
      alive = false;
    };
    // onDone muda a cada render do pai; a sondagem roda só ao abrir a tela
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function enable() {
    setBusy(true);
    const res = await enableDeviceLocation();
    setBusy(false);
    if (res.ok) return onDone("on");
    if (res.reason === "denied") return setRefused(true);
    if (res.reason === "unavailable")
      return notify.problem("Não deu para achar a localização", "Tente de novo perto de uma janela.");
    notify.error(res.code, () => void enable());
  }

  if (probing) return null;
  const skip = () => onDone(refused ? "denied" : "skipped");
  return (
    <EntryScreen
      step="location"
      title="Quer ver a previsão do tempo da sua cidade?"
      how={
        <>
          <p>
            Com sua cidade, a Bolha muda de roupa conforme o clima e coloca a previsão nos avisos de folga. Usamos só a
            cidade, não seguimos você.
          </p>
          <p>Você muda isso quando quiser em Ajustes › Notificações.</p>
        </>
      }
      onSkip={skip}
      onBack={onBack}
      actions={
        refused ? (
          <>
            <Note tone="wait">
              Localização desligada. Para ligar depois: Ajustes do {phone} › Privacidade › Serviços de Localização, e
              Ajustes › Notificações no Bubbly.
            </Note>
            <PrimaryButton onClick={skip}>Continuar</PrimaryButton>
          </>
        ) : (
          <>
            <PrimaryButton onClick={() => void enable()} busy={busy}>
              <Icon name="map" size={22} />
              Usar minha localização
            </PrimaryButton>
            <LinkButton onClick={skip}>Agora não</LinkButton>
          </>
        )
      }
    >
      <WeatherArt muted={refused} />
    </EntryScreen>
  );
}

function DoneScreen({
  firstName,
  salonName,
  hours,
  rows,
  messagesOn,
  whatsappOn,
  onGo,
}: {
  firstName: string;
  salonName: string;
  hours: string;
  rows: ReturnType<typeof summaryRows>;
  messagesOn: number;
  whatsappOn: boolean;
  onGo: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  // Marca a entrada como feita ao chegar aqui: sair do app antes de tocar no botão não repete as telas
  useEffect(() => {
    void finishOnboarding().catch(() => undefined);
  }, []);
  const icons = {
    push: ["bell", "orange"],
    calendar: ["calendar", "blue"],
    location: ["map", "teal"],
    lock: ["lock", "lavender"],
  } as const satisfies Record<string, [IconName, Tint]>;
  const salonLabel = salonName.trim() || "Salvo";
  return (
    <EntryScreen
      step="done"
      title={`Tudo pronto, ${firstName}!`}
      actions={
        <PrimaryButton
          busy={busy}
          onClick={async () => {
            setBusy(true);
            await onGo();
            setBusy(false);
          }}
        >
          Começar a usar
        </PrimaryButton>
      }
    >
      <Mascot size={120} mood="happy" idle />
      <ul className="glass grid w-full gap-1 rounded-[1.75rem] p-3">
        <SummaryItem icon="scissors" tint="pink" label="Estabelecimento" status={salonLabel} ok />
        <SummaryItem icon="clock" tint="lavender" label="Horários" status={hours} ok />
        <SummaryItem
          icon="message"
          tint="green"
          label="Mensagens"
          status={messagesOn === 1 ? "1 ativa" : `${messagesOn} ativas`}
          ok={messagesOn > 0}
        />
        {whatsappOn ? null : (
          <SummaryItem
            icon="chat"
            tint="gray"
            label="WhatsApp"
            hint="Conecte quando quiser, em Ajustes"
            status="Depois"
            ok={false}
          />
        )}
        {rows.map((r) => (
          <SummaryItem
            key={r.key}
            icon={icons[r.key][0]}
            tint={icons[r.key][1]}
            label={r.label}
            status={r.status}
            ok={r.ok}
          />
        ))}
      </ul>
      <LaunchNotice className="w-full" />
    </EntryScreen>
  );
}

function SummaryItem({
  icon,
  tint,
  label,
  hint,
  status,
  ok,
}: {
  icon: IconName;
  tint: Tint;
  label: string;
  hint?: string;
  status: string;
  ok: boolean;
}) {
  return (
    <li className="flex items-center gap-3 px-2 py-2 text-sm font-bold">
      <IconTile name={icon} tint={tint} />
      <span className="grid flex-1">
        {label}
        {hint ? <span className="text-xs font-semibold text-muted">{hint}</span> : null}
      </span>
      <span className={`max-w-[55%] text-right text-xs ${ok ? "text-ok" : "text-muted"}`}>{status}</span>
    </li>
  );
}
