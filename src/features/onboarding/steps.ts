/**
 * Entrada de primeiro acesso: Seu assistente (o mascote, sempre primeiro) → Você → Seu salão → Trazer clientes (só profissional de equipe) → Horários → Mensagens → Avisos → Agenda → Localização →
 * Bloqueio do app (só no app da loja) → O que o Bubbly faz → Tudo pronto. O WhatsApp não é conectado aqui (a pessoa conhece o produto antes; fica em
 * Ajustes). Só funções puras (ordem, pulo de tela, progresso): a tela e as permissões ficam em EntryFlow.
 */
import { isInAppBrowser, type InstallPlatform } from "@/features/install/platform";
import { ptEntrada, type Traduz } from "@/i18n/entrada-pt";
import { storeFor } from "@/features/install/store";

export type EntryStep =
  "language" | "assistant" | "you" | "salon" | "contacts" | "hours" | "messages" | "push" | "calendar" | "location" | "lock" | "intro" | "install" | "done";

export const ENTRY_ORDER: readonly EntryStep[] = [
  "language",
  "assistant",
  "you",
  "salon",
  "contacts",
  "hours",
  "messages",
  "push",
  "calendar",
  "location",
  "lock",
  "intro",
  "install",
  "done",
];

/** Telas que entram na barra de progresso (o resumo final não). Conta nova: 9. Só o perfil (conta antiga): 2. */
export const DOT_STEPS = [
  "assistant",
  "you",
  "salon",
  "hours",
  "messages",
  "push",
  "calendar",
  "location",
  "intro",
] as const;
/** A barra de quem também vê "Trazer clientes" (os outros não ganham um trecho que nunca aparece). */
export const CONTACTS_DOTS: readonly DotStep[] = [
  ...DOT_STEPS.slice(0, 3),
  "contacts",
  ...DOT_STEPS.slice(3),
];
export const PROFILE_DOTS = ["you", "salon"] as const;
export type DotStep = (typeof DOT_STEPS)[number] | "contacts";

/**
 * Avisos neste aparelho: `on` já ligado · `ask` dá para pedir · `denied` bloqueado antes ·
 * `install` iPhone no Safari, onde o aviso só chega com o app instalado · `none` aparelho sem aviso.
 */
/**
 * Como este aparelho instala o app (só quando ainda não está instalado): `safari-ios` Compartilhar › Tela de Início,
 * `in-app` navegador interno do Instagram/Facebook/TikTok etc. (precisa abrir no navegador externo antes),
 * `android` Play Store, `app-store` App Store (quando o app do iPhone está na loja), `widget` app Android com o widget
 * "Próximo horário" (o iPhone não tem widget). Sem valor: já instalado, app sem widget ou computador.
 */
export type InstallHow = "safari-ios" | "in-app" | "android" | "app-store" | "widget";

/** `platform` null: já instalado (ícone ou app da loja). */
export function installHowFor(d: { hasWidget: boolean; platform: InstallPlatform | null; ua: string }): InstallHow | null {
  if (d.hasWidget) return "widget";
  if (!d.platform) return null;
  // Com loja baixa por ela, também no navegador do Instagram (o selo abre a loja)
  const store = storeFor(d.platform);
  if (store) return store === "google" ? "android" : "app-store";
  if (isInAppBrowser(d.ua)) return "in-app";
  return d.platform === "ios" ? "safari-ios" : null;
}

export type PushFact = "checking" | "on" | "ask" | "denied" | "install" | "none";

/** Bloqueio neste aparelho: `ask` dá para ligar · `none` navegador, sem plugin, sem senha ou já ligado. */
export type LockFact = "checking" | "ask" | "none";

export type EntryFacts = {
  push: PushFact;
  /** Google ligado com a permissão da agenda aceita. */
  googleConnected: boolean;
  /** Localização do celular já ligada para o estúdio. */
  locationOn: boolean;
  /** Vazio = `none`. */
  lock?: LockFact;
  /** Como instalar neste aparelho; vazio = nada a ensinar (a tela de instalar é pulada). */
  installHow?: InstallHow | null;
  /** Conta nova com a chave dos idiomas: escolhe antes do mascote. */
  canPickLanguage?: boolean;
  /** Nome, salão, telefone e segmento já preenchidos (endereço não conta). */
  profileComplete: boolean;
  /** Login de profissional (não a dona nem a gerente). */
  isProfessional: boolean;
  /** Salão com uma profissional só: não há equipe para quem trazer clientes. */
  soloSalon: boolean;
};

/** Tela que não precisa aparecer porque o que ela pede já está resolvido (ou não existe neste aparelho). */
export function isSkipped(step: EntryStep, facts: EntryFacts): boolean {
  switch (step) {
    case "language":
      return !facts.canPickLanguage;
    case "contacts":
      return !facts.isProfessional || facts.soloSalon;
    case "push":
      // iPhone sem app instalado: o aviso é ensinado na tela final de instalar, não no meio da entrada
      return facts.push === "on" || facts.push === "none" || facts.push === "install";
    case "install":
      return !facts.installHow;
    case "calendar":
      return facts.googleConnected;
    case "location":
      return facts.locationOn;
    case "lock":
      // `checking` não se pula: senão quem anda rápido nunca veria a tela
      return (facts.lock ?? "none") === "none";
    case "you":
    case "salon":
      return facts.profileComplete;
    default:
      return false;
  }
}

/** Primeira tela, a partir de `from` (inclusive), que ainda precisa aparecer. O resumo final nunca é pulado. */
export function resolveStep(from: EntryStep, facts: EntryFacts): EntryStep {
  for (const step of ENTRY_ORDER.slice(ENTRY_ORDER.indexOf(from))) if (!isSkipped(step, facts)) return step;
  return "done";
}

/** Tela seguinte a `step`, já descontando as que se pulam. */
export function nextStep(step: EntryStep, facts: EntryFacts): EntryStep {
  const next = ENTRY_ORDER[ENTRY_ORDER.indexOf(step) + 1];
  return next ? resolveStep(next, facts) : "done";
}

/** Tela anterior a `step` que aparece neste aparelho; null se não há (primeira tela). */
export function prevStep(step: EntryStep, facts: EntryFacts): EntryStep | null {
  for (let i = ENTRY_ORDER.indexOf(step) - 1; i >= 0; i--) {
    if (!isSkipped(ENTRY_ORDER[i], facts)) return ENTRY_ORDER[i];
  }
  return null;
}

/** Você, Seu salão, Horários e o resumo não têm "Pular" (são o obrigatório). */
export function canSkip(step: EntryStep): boolean {
  return (
    step === "assistant" ||
    step === "contacts" ||
    step === "messages" ||
    step === "push" ||
    step === "calendar" ||
    step === "location" ||
    step === "lock" ||
    step === "intro" ||
    step === "install"
  );
}

/** Obrigatório (Você, Seu salão, Horários) x opcional: a barra pinta diferente e diz "Opcional" na tela. */
export function isOptional(step: EntryStep): boolean {
  return canSkip(step);
}

export type DotState = "now" | "done" | "next";

/** Estado de cada trecho da barra para a tela atual (telas puladas contam como feitas). */
export function dotStates(step: EntryStep, dots: readonly DotStep[] = DOT_STEPS): DotState[] {
  // O bloqueio divide o trecho da localização e o idioma o do assistente: a barra continua "N de 9"
  const slot = step === "lock" ? "location" : step === "language" ? "assistant" : step;
  const at = dots.indexOf(slot as DotStep);
  return dots.map((_, i) => (at < 0 || i < at ? "done" : i === at ? "now" : "next"));
}

/** Resultado de cada tela, para o resumo final. */
export type EntryResults = {
  push: "on" | "denied" | "skipped";
  /** `bubbly`: escolheu usar só a agenda do Bubbly, sem ligar a do celular (escolha válida, não pendência). */
  calendar: "google" | "iphone" | "bubbly" | "skipped";
  location: "on" | "denied" | "skipped";
  lock: "on" | "skipped";
};

export type SummaryRow = { key: "push" | "calendar" | "location" | "lock"; label: string; status: string; ok: boolean };

export function summaryRows(results: EntryResults, facts: EntryFacts, t: Traduz = ptEntrada): SummaryRow[] {
  const pushOn = facts.push === "on" || results.push === "on";
  const push = t(pushOn ? "resumo.ligados" : results.push === "denied" ? "resumo.bloqueados" : "resumo.pulados");
  const googleOn = facts.googleConnected || results.calendar === "google";
  const calendar = t(
    googleOn
      ? "resumo.conectado"
      : results.calendar === "iphone"
        ? "resumo.calendarioIphone"
        : results.calendar === "bubbly"
          ? "resumo.soBubbly"
          : "resumo.pulada",
  );
  const locationOn = facts.locationOn || results.location === "on";
  // A linha do bloqueio só para quem viu a opção
  const lock: SummaryRow[] =
    results.lock === "on" || facts.lock === "ask"
      ? [{ key: "lock", label: t("resumo.bloqueio"), status: t(results.lock === "on" ? "resumo.ligado" : "resumo.pulado"), ok: results.lock === "on" }]
      : [];
  return [
    { key: "push", label: t("resumo.avisos"), status: push, ok: pushOn },
    {
      key: "calendar",
      label: t(googleOn ? "resumo.google" : "resumo.agenda"),
      status: calendar,
      ok: googleOn || results.calendar === "iphone" || results.calendar === "bubbly",
    },
    {
      key: "location",
      label: t("resumo.localizacao"),
      status: t(locationOn ? "resumo.ligada" : results.location === "denied" ? "resumo.bloqueada" : "resumo.pulada"),
      ok: locationOn,
    },
    ...lock,
  ];
}

/** Avisos que este aparelho não tem como mostrar não entram na conta (o contador não pula de 5 para 7). */
export function hiddenDots(push: PushFact): readonly DotStep[] {
  return push === "none" || push === "install" ? ["push"] : [];
}

/**
 * Onde continuar quando a pessoa fechou o app no meio: o passo salvo neste aparelho, se for adiante do começo. Passado
 * "Seu estabelecimento" só vale com o perfil gravado; a volta do Google (`startAt` = agenda) manda.
 */
export function resumeStep(saved: string | null, startAt: EntryStep, facts: EntryFacts): EntryStep {
  const at = ENTRY_ORDER.indexOf(saved as EntryStep);
  if (startAt === "calendar" || at <= ENTRY_ORDER.indexOf(startAt)) return startAt;
  if (at > ENTRY_ORDER.indexOf("salon") && !facts.profileComplete) return startAt;
  return resolveStep(saved as EntryStep, facts);
}
