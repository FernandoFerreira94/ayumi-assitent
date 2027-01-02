"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { segmentOf, writeSegCookie } from "@/lib/segment-device";
import { notify } from "@/components/feedback/toast";
import { LaunchNotice } from "@/features/launch/LaunchNotice";
import { Icon, IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { activeSummary, isOn, MESSAGE_GROUPS, MESSAGE_NAME } from "@/features/reminders/center";
import type { MessageSettings } from "@/features/reminders/core";
import { MessagesCenter } from "@/features/reminders/MessagesCenter";
import { authClient } from "@/lib/auth-client";
import { BringClientsCard } from "@/features/contacts/BringClientsCard";
import { ImportSheet } from "@/features/contacts/ImportSheet";
import { declineContacts } from "@/features/contacts/share-actions";
import { LanguageScreen } from "./LanguageScreen";
import type { Locale } from "@/i18n/locales";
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
import { useHasWidget } from "@/features/native/use-has-widget";
import { LockScreen } from "./LockScreen";
import { locationGranted } from "@/features/owner-notices/device-location";
import { enableDeviceLocation } from "@/features/owner-notices/enable-location";
import { enablePush } from "@/features/push/enable";
import { usePushState } from "@/features/push/use-push-state";
import { finishOnboarding } from "./actions";
import { EntryHours } from "./EntryHours";
import { EntrySalon } from "./EntrySalon";
import { EntryYou } from "./EntryYou";
import { continuesToHours } from "./profile";
import { EntryScreen, EntryStage, HiddenDots, LinkButton, Note, PrimaryButton, SecondaryButton } from "./EntryScreen";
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
  const hasWidget = useHasWidget();
  const ua = useSyncExternalStore(noop, () => navigator.userAgent, () => "");
  return installHowFor({ hasWidget, platform: install?.platform ?? null, ua });
}

/** "iPhone" no iPhone, "celular" no resto: é onde a pessoa liga a permissão depois. */
function usePhoneWord() {
  return useSyncExternalStore(
    noop,
    () => (detectPlatform(navigator.userAgent, navigator.maxTouchPoints) === "ios" ? "iPhone" : ""),
    () => "",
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

/** Localização: com a permissão já dada, salva a cidade em silêncio e segue. Verdadeiro quando a tela pode aparecer. */
function useLocationProbe(active: boolean, onGranted: () => void): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void (async () => {
      if (await locationGranted()) {
        const res = await enableDeviceLocation();
        if (alive && res.ok) return onGranted();
      }
      if (alive) setDone(true);
    })();
    return () => {
      alive = false;
      setDone(false);
    };
    // onGranted muda a cada render; a sondagem roda só ao chegar ao passo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  return done;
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
  canPickLanguage = false,
  savedLocale = null,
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
  /** Conta nova com a chave dos idiomas: a entrada começa pela escolha. */
  canPickLanguage?: boolean;
  savedLocale?: Locale | null;
}) {
  const router = useRouter();
  const t = useTranslations("entrada");
  const phone = usePhoneWord() || t("celular");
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
    canPickLanguage,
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
              canPickLanguage,
              ...over,
            })
          : s,
      );
    },
    [push, googleConnected, locationNow, lock.fact, profileComplete, installHow, isProfessional, soloSalon, canPickLanguage],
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
  const located = useLocationProbe(shown === "location", () => {
    setLocationNow(true);
    advance("location", { location: "on" }, { locationOn: true });
  });
  const waiting =
    (shown === "push" && push === "checking") ||
    (shown === "lock" && lock.fact === "checking") ||
    (shown === "location" && !located);
  // Enquanto o aparelho não responde, a tela anterior continua no palco: nada pisca
  const [seen, setSeen] = useState<EntryStep | null>(waiting ? null : shown);
  if (!waiting && seen !== shown) setSeen(shown);
  const tela = waiting ? seen : shown;

  return (
    <HiddenDots.Provider value={hiddenDots(push)}>
      <EntryStage>
        {tela === "you" && (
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
        {tela === "salon" && (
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
        {tela === "language" && <LanguageScreen saved={savedLocale} onDone={() => advance("language")} />}
        {tela === "assistant" && (
          <AssistantScreen
            firstName={greetName}
            segments={segments}
            onBack={back("assistant")}
            onDone={() => advance("assistant")}
          />
        )}
        {tela === "contacts" && <ContactsScreen salonName={salonName} onBack={back("contacts")} onDone={() => advance("contacts")} />}
        {tela === "hours" && (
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
        {tela === "messages" && (
          <MessagesScreen
            settings={messages}
            salonName={salonName}
            address={messageAddress}
            onBack={back("messages")}
            onDone={() => advance("messages")}
          />
        )}
        {tela === "push" && <PushScreen push={push} publicKey={publicKey} phone={phone} onBack={back("push")} onDone={advance} />}
        {tela === "calendar" &&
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
        {tela === "location" && (
          <LocationScreen
            phone={phone}
            onBack={back("location")}
            onDone={(r) => {
              if (r === "on") setLocationNow(true);
              advance("location", { location: r }, { locationOn: r === "on" });
            }}
          />
        )}
        {tela === "lock" && (
          <LockScreen kind={lock.kind} onBack={back("lock")} onDone={(r) => advance("lock", { lock: r })} />
        )}
        {tela === "intro" && <IntroScreen onBack={back("intro")} onDone={() => advance("intro")} />}
        {tela === "install" && installHow && (
          <InstallScreen how={installHow} onBack={back("install")} onDone={() => advance("install")} />
        )}
        {tela === "done" && (
          <DoneScreen
            firstName={greetName}
            salonName={salonName}
            hours={describeHours(week, t)}
            rows={summaryRows(results, facts, t)}
            messagesOn={activeSummary(messages).on}
            whatsappOn={whatsappOn}
            onGo={async () => {
              const res = await finishOnboarding().catch(() => null);
              if (!res?.ok) return notify.error(res ? res.code : "NETWORK");
              router.replace("/agenda");
            }}
          />
        )}
      </EntryStage>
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
  const t = useTranslations("entrada");
  // A central começa fechada: ela já abre folhas, então abre na própria tela (não em outra folha)
  const [open, setOpen] = useState(false);
  return (
    <EntryScreen
      step="messages"
      humor="happy"
      title={t("mensagens.titulo")}
      how={
        <p>{t("mensagens.como")}</p>
      }
      onSkip={onDone}
      onBack={onBack}
      actions={<PrimaryButton onClick={onDone}>{t("continuar")}</PrimaryButton>}
    >
      {open ? (
        <MessagesCenter compact settings={settings} salonName={salonName} address={address} />
      ) : (
        <ul aria-label={t("mensagens.lista")} className="grid gap-1">
          {MESSAGE_GROUPS.flatMap((g) =>
            g.keys.map((key) => (
              <SummaryItem
                key={key}
                icon={g.icon}
                tint={g.tint}
                label={MESSAGE_NAME[key]}
                status={t(isOn(key, settings) ? "mensagens.ativa" : "mensagens.desligada")}
                ok={isOn(key, settings)}
              />
            )),
          )}
        </ul>
      )}
      <LinkButton aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {t(open ? "mensagens.esconder" : "mensagens.ver")}
      </LinkButton>
    </EntryScreen>
  );
}

/** Trazer os clientes dela: nada vem marcado, e "Agora não" não trava (fica registrado como recusado). */
function ContactsScreen({ salonName, onBack, onDone }: { salonName: string; onBack?: () => void; onDone: () => void }) {
  const t = useTranslations("entrada");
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
      humor="curioso"
      title={t("contatos.titulo")}
      how={<p>{t("contatos.como", { salao: salonName })}</p>}
    >
      <BringClientsCard mode="entry" onPick={() => setPicking(true)} onSkip={skip} />
      <ImportSheet preselect={false} trigger={false} open={picking} onOpenChange={setPicking} onImported={onDone} />
    </EntryScreen>
  );
}

/** O que o Bubbly faz: uma frase para cada parte do app. */
const INTRO = [
  { key: "agenda", icon: "calendar", tint: "lavender" },
  { key: "clientes", icon: "users", tint: "orange" },
  { key: "vagas", icon: "sparkles", tint: "blue" },
  { key: "financeiro", icon: "wallet", tint: "green" },
] as const;

/** "O que eu faço por você": as quatro partes do app numa lista só. */
function IntroScreen({ onBack, onDone }: { onBack?: () => void; onDone: () => void }) {
  const t = useTranslations("entrada");
  return (
    <EntryScreen
      step="intro"
      humor="orgulho"
      title={t("intro.titulo")}
      onSkip={onDone}
      onBack={onBack}
      actions={<PrimaryButton onClick={onDone}>{t("continuar")}</PrimaryButton>}
    >
      <ul className="grid gap-4">
        {INTRO.map((p) => (
          <li key={p.key} className="flex items-center gap-3">
            <IconTile name={p.icon} tint={p.tint} size="lg" />
            <span className="grid gap-0.5">
              <b className="text-base">{t(`intro.${p.key}`)}</b>
              <span className="text-sm font-semibold leading-snug text-muted">{t(`intro.${p.key}Texto`)}</span>
            </span>
          </li>
        ))}
      </ul>
    </EntryScreen>
  );
}

/**
 * Última tela: só o desenho e a ação. Os três passos moram na folha de instalar (`InstallSheet`, a mesma do login e do
 * header). Dentro do navegador do Instagram/Facebook o app não instala: essa tela segue como estava até a saída do
 * Instagram (PR seguinte), com os passos na tela.
 */
function InstallScreen({ how, onBack, onDone }: { how: InstallHow; onBack?: () => void; onDone: () => void }) {
  const t = useTranslations("entrada");
  const install = useInstall();
  const [copied, setCopied] = useState(false);
  const [sheet, setSheet] = useState(false);
  const inApp = how === "in-app";
  const android = how === "android";
  const appStore = how === "app-store";
  const widget = how === "widget";
  const widgetIcons = ["phone", "plus", "calendar"] as const;
  const steps: [string, IconName][] = widget
    ? widgetIcons.map((icon, i) => [t(`widget.passo${i + 1}`), icon])
    : [
        [t("instalar.menu"), "external"],
        [t("instalar.abrirNavegador"), "external"],
        [t("instalar.entreDeNovo"), "phone"],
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
      pose={inApp || widget ? "senta" : "cena"}
      humor="happy"
      texto={android ? t("widget.chamada") : undefined}
      title={t(
        widget
          ? "widget.titulo"
          : inApp
            ? "instalar.abraTitulo"
            : android
              ? "instalar.play"
              : appStore
                ? "instalar.appStore"
                : "widget.titulo",
      )}
      how={
        inApp ? (
          <p>{t("instalar.como")}</p>
        ) : undefined
      }
      onSkip={onDone}
      onBack={onBack}
      skipLabel={t("instalar.depois")}
      actions={
        widget ? (
          <PrimaryButton onClick={onDone}>{t("continuar")}</PrimaryButton>
        ) : inApp ? (
          <>
            <PrimaryButton onClick={() => void copyLink()}>{t(copied ? "instalar.copiado" : "instalar.copiar")}</PrimaryButton>
            <LinkButton onClick={onDone}>{t("continuar")}</LinkButton>
          </>
        ) : android || appStore ? (
          <>
            {appStore ? <AppStoreBadge height={62} className="mx-auto" /> : <PlayBadge width={240} className="mx-auto" />}
            <LinkButton onClick={onDone}>{t("continuar")}</LinkButton>
          </>
        ) : (
          <>
            <PrimaryButton onClick={() => setSheet(true)}>{t("instalar.ver")}</PrimaryButton>
            <LinkButton onClick={onDone}>{t("continuar")}</LinkButton>
          </>
        )
      }
    >
      {inApp || widget ? (
        <ol className="grid w-full gap-2.5">
          {steps.map(([label, icon], i) => (
            <li key={label} className="flex min-h-12 items-center gap-3 text-sm font-bold">
              <span className="grid size-7 place-content-center rounded-full bg-primary text-xs text-on-primary">{i + 1}</span>
              <span className="flex-1">{label}</span>
              <Icon name={icon} size={20} />
            </li>
          ))}
        </ol>
      ) : null}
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
  const t = useTranslations("entrada");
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
      pose="cena"
      humor={denied ? "worried" : "alert"}
      title={t("avisos.titulo")}
      texto={t("avisos.texto")}
      how={
        <>
          <p>{t("avisos.como1")}</p>
          <p>{t("avisos.como2")}</p>
        </>
      }
      onSkip={skip}
      onBack={onBack}
      actions={
        denied ? (
          <>
            <Note tone="wait">
              {t("avisos.desligados", { aparelho: phone })}
            </Note>
            <PrimaryButton onClick={skip}>{t("continuar")}</PrimaryButton>
          </>
        ) : (
          <>
            <PrimaryButton onClick={() => void enable()} busy={busy}>
              <Icon name="bell" size={22} />
              {t("avisos.ativar")}
            </PrimaryButton>
            <LinkButton onClick={skip}>{t("agoraNao")}</LinkButton>
          </>
        )
      }
    />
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
  const t = useTranslations("entrada");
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
      pose="cena"
      humor="curioso"
      title={t("agendaCel.titulo")}
      texto={t("agendaCel.texto")}
      how={
        <p>{t("agendaCel.como")}</p>
      }
      onBack={onBack}
      onSkip={onSkip}
      actions={
        failed ? (
          <>
            <Note>
              {t("agendaCel.falhou")}
            </Note>
            <PrimaryButton onClick={onOnlyBubbly}>{t("agendaCel.soBubbly")}</PrimaryButton>
            <LinkButton onClick={onIphone}>{t("agendaCel.iphone")}</LinkButton>
          </>
        ) : (
          <>
            <PrimaryButton onClick={() => void connect()} busy={busy}>
              <Icon name="google" size={20} />
              {t("agendaCel.google")}
            </PrimaryButton>
            <SecondaryButton onClick={onOnlyBubbly}>{t("agendaCel.soBubbly")}</SecondaryButton>
            <LinkButton onClick={onIphone}>{t("agendaCel.iphone")}</LinkButton>
          </>
        )
      }
    />
  );
}

/** Passo a passo do Calendário do iPhone: o mesmo cartão de Ajustes › Calendários, sem sair da entrada. */
function IphoneScreen({ card, onBack, onDone }: { card: ReactNode; onBack: () => void; onDone: () => void }) {
  const t = useTranslations("entrada");
  return (
    <EntryScreen
      step="calendar"
      humor="curioso"
      title={t("iphone.titulo")}
      onBack={onBack}
      how={
        <p>{t("iphone.como")}</p>
      }
      actions={
        <PrimaryButton onClick={onDone}>{t("continuar")}</PrimaryButton>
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
  const t = useTranslations("entrada");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);

  async function enable() {
    setBusy(true);
    const res = await enableDeviceLocation();
    setBusy(false);
    if (res.ok) return onDone("on");
    if (res.reason === "denied") return setRefused(true);
    if (res.reason === "unavailable")
      return notify.problem(t("local.falhou"), t("local.falhouTexto"));
    notify.error(res.code, () => void enable());
  }

  const skip = () => onDone(refused ? "denied" : "skipped");
  return (
    <EntryScreen
      step="location"
      pose="cena"
      humor={refused ? "worried" : "neutral"}
      clima="rain"
      title={t("local.titulo")}
      texto={t("local.texto")}
      how={
        <>
          <p>{t("local.como1")}</p>
          <p>{t("local.como2")}</p>
        </>
      }
      onSkip={skip}
      onBack={onBack}
      actions={
        refused ? (
          <>
            <Note tone="wait">
              {t("local.desligada", { aparelho: phone })}
            </Note>
            <PrimaryButton onClick={skip}>{t("continuar")}</PrimaryButton>
          </>
        ) : (
          <>
            <PrimaryButton onClick={() => void enable()} busy={busy}>
              <Icon name="map" size={22} />
              {t("local.usar")}
            </PrimaryButton>
            <LinkButton onClick={skip}>{t("agoraNao")}</LinkButton>
          </>
        )
      }
    />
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
  const t = useTranslations("entrada");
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
  const salonLabel = salonName.trim() || t("pronto.salvo");
  return (
    <EntryScreen
      step="done"
      humor="estrela"
      title={firstName ? t("pronto.titulo", { nome: firstName }) : t("pronto.tituloSem")}
      actions={
        <PrimaryButton
          busy={busy}
          onClick={async () => {
            setBusy(true);
            await onGo();
            setBusy(false);
          }}
        >
          {t("pronto.comecar")}
        </PrimaryButton>
      }
    >
      <ul className="grid w-full gap-1">
        <SummaryItem icon="scissors" tint="pink" label={t("pronto.estabelecimento")} status={salonLabel} ok />
        <SummaryItem icon="clock" tint="lavender" label={t("pronto.horarios")} status={hours} ok />
        <SummaryItem
          icon="message"
          tint="green"
          label={t("pronto.mensagens")}
          status={t("pronto.ativas", { n: messagesOn })}
          ok={messagesOn > 0}
        />
        {whatsappOn ? null : (
          <SummaryItem
            icon="chat"
            tint="gray"
            label="WhatsApp" // i18n-ok: marca
            hint={t("pronto.whatsappDica")}
            status={t("pronto.depois")}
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
