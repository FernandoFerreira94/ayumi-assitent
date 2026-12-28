"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Botao } from "@/components/ui/Botao";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { sheetClass, SHEET_SCROLL, SidePanelClose, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { HoursForm } from "@/features/hours/HoursForm";
import type { Day } from "@/features/hours/slots";
import { AppStoreBadge } from "@/features/install/AppStoreBadge";
import { PlayBadge } from "@/features/install/PlayBadge";
import { storeFor } from "@/features/install/store";
import { useInstall } from "@/features/install/useInstall";
import { useHasWidget } from "@/features/native/use-has-widget";
import { WIDGET_PITCH, WIDGET_STEPS, WIDGET_TITLE } from "@/features/native/widget-hint";
import { LeaveEntry } from "@/features/onboarding/EntryScreen";
import { describeHours } from "@/features/onboarding/hours";
import { ERROR_MESSAGES, type ActionResult } from "@/lib/errors";
import { maskPhone } from "@/lib/phone";
import { firstName } from "@/lib/names";
import { setProfessionalPhoto } from "../actions";
import { PhotoPicker } from "../PhotoPicker";
import { isoDate, maskDate, type PixKeyType } from "../profile";
import { finishSetup, saveMyPix, saveMyProfile } from "../setup-actions";
import { field, primary, quiet } from "../styles";

export type SetupMe = {
  id: string;
  name: string;
  fullName: string;
  /** YYYY-MM-DD ou "" */
  birthDate: string;
  instagram: string | null;
  phone: string;
  email: string;
  profession: string | null;
  hasPhoto: boolean;
};

const TITLES = ["Confira seus dados", "Onde você recebe", "Seu horário e serviços"] as const;
const PIX_LABEL: Record<PixKeyType, string> = { phone: "Celular", cpf: "CPF", email: "E-mail", random: "Aleatória" };
const FIELD_ERROR: Record<string, string> = {
  fullName: "Informe o nome completo.",
  birthDate: "Confira a data de nascimento.",
  key: "Confira a chave Pix.",
  holder: "Informe o nome do titular.",
};
const label = "grid content-start gap-1.5 text-xs font-bold uppercase tracking-wide text-muted";
const input = `${field} normal-case tracking-normal`;

const maskKey: Record<PixKeyType, (s: string) => string> = {
  phone: maskPhone,
  cpf: (s) =>
    s
      .replace(/\D/g, "")
      .slice(0, 11)
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2"),
  email: (s) => s,
  random: (s) => s,
};

/** Primeiro acesso do profissional: Dados → Pix → Horário e serviços → Pronto. */
export function ProfessionalSetupFlow({
  salonName,
  mode,
  me,
  pix,
  week,
  services,
}: {
  salonName: string;
  /** CLT segue o salão (só leitura); parceria e aluguel montam o próprio horário. */
  mode: "salon" | "own";
  me: SetupMe;
  pix: { type: PixKeyType; key: string; holder: string };
  week: Day[];
  services: { id: string; name: string; durationMin: number }[];
}) {
  const router = useRouter();
  const install = useInstall();
  const hasWidget = useHasWidget();
  const store = install ? storeFor(install.platform) : null;
  const side = useSheetSide();
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [fullName, setFullName] = useState(me.fullName);
  const [birth, setBirth] = useState(me.birthDate.split("-").reverse().join("/"));
  const [instagram, setInstagram] = useState(me.instagram ?? "");
  const [photo, setPhoto] = useState(me.hasPhoto ? `/api/equipe/foto/${me.id}` : null);
  const [type, setType] = useState(pix.type);
  const [key, setKey] = useState(maskKey[pix.type](pix.key.replace(/^\+55/, "")));
  const [holder, setHolder] = useState(pix.holder);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: string; text: string } | null>(null);

  const title = TITLES[step] ?? `Tudo pronto, ${firstName(me.name)}!`;
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const go = (to: number) => {
    setError(null);
    setStep(to);
  };

  async function run(action: () => Promise<ActionResult>, then: () => void) {
    setBusy(true);
    setError(null);
    const res = await action().catch(() => null);
    setBusy(false);
    if (res?.ok) return then();
    if (!res) return notify.error("NETWORK");
    const at = res.field ?? "";
    setError({ field: at, text: (res.code === "VALIDATION" && FIELD_ERROR[at]) || ERROR_MESSAGES[res.code] });
  }

  async function pickPhoto(dataUrl: string) {
    const before = photo;
    setPhoto(dataUrl);
    const res = await setProfessionalPhoto(me.id, dataUrl).catch(() => null);
    if (res?.ok) return;
    setPhoto(before);
    notify.error(res?.code ?? "NETWORK");
  }

  const errorAt = (name: string) =>
    error?.field === name ? (
      <p role="alert" className="text-sm font-semibold normal-case tracking-normal text-fail">
        {error.text}
      </p>
    ) : null;

  const text = (
    name: string,
    title: string,
    value: string,
    onChange: (v: string) => void,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <div className="grid content-start gap-1.5">
      <label className={label}>
        {title}
        <input
          {...props}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error?.field === name ? true : undefined}
          className={input}
        />
      </label>
      {errorAt(name)}
    </div>
  );

  const button = (label: string, onClick: () => void) => (
    <Botao acao type="button" onClick={onClick} disabled={busy} aria-busy={busy} className={primary}>
      {busy ? "Salvando…" : label}
    </Botao>
  );

  const fixed: [string, string | null][] = [
    ["Na agenda", me.name],
    ["WhatsApp", me.phone],
    ["E-mail", me.email],
    ["Profissão", me.profession],
  ];

  const screens: { body: ReactNode; action: ReactNode }[] = [
    {
      body: (
        <>
          <div className="justify-self-center">
            <PhotoPicker value={photo} onPick={pickPhoto} label="Sua foto" />
          </div>
          {text("fullName", "Nome completo", fullName, setFullName, { maxLength: 120, autoComplete: "name" })}
          <div className="grid grid-cols-2 gap-3">
            {text("birthDate", "Nascimento (opcional)", birth, (v) => setBirth(maskDate(v)), {
              inputMode: "numeric",
              placeholder: "dd/mm/aaaa",
            })}
            {text("instagram", "Instagram (opcional)", instagram, setInstagram, {
              placeholder: "@",
              autoCapitalize: "none",
            })}
          </div>
          <dl className="glass grid gap-2 rounded-2xl p-4 text-sm">
            {fixed.map(([term, value]) =>
              value ? (
                <div key={term} className="flex justify-between gap-3">
                  <dt className="font-semibold text-muted">{term}</dt>
                  <dd className="min-w-0 break-words text-right font-bold">{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
          <p className="text-xs font-semibold text-muted">Se algo acima estiver errado, peça para o salão ajustar.</p>
        </>
      ),
      action: button("Continuar", () =>
        run(
          () => saveMyProfile({ fullName, birthDate: isoDate(birth), instagram }),
          () => go(1),
        ),
      ),
    },
    {
      body: (
        <>
          <div role="radiogroup" aria-label="Tipo de chave" className="grid grid-cols-4 gap-2">
            {(Object.keys(PIX_LABEL) as PixKeyType[]).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={type === t}
                onClick={() => {
                  setType(t);
                  setKey("");
                }}
                className={`escolha min-h-11 rounded-full border-[1.5px] px-1 text-sm font-bold ${type === t ? "border-primary bg-soft text-primary-text" : "border-line bg-surface"}`}
              >
                {PIX_LABEL[t]}
              </button>
            ))}
          </div>
          {text("key", "Chave", key, (v) => setKey(maskKey[type](v)), {
            inputMode: type === "phone" ? "tel" : type === "cpf" ? "numeric" : type === "email" ? "email" : "text",
            autoCapitalize: "none",
          })}
          {text("holder", "Nome do titular", holder, setHolder, { maxLength: 120 })}
        </>
      ),
      action: button("Salvar e continuar", () =>
        run(
          () => saveMyPix({ type, key, holder }),
          () => go(2),
        ),
      ),
    },
    {
      body: (
        <>
          <section className="glass grid gap-2 rounded-2xl p-4">
            <h2 className="text-sm font-bold">Horário</h2>
            <p className="text-sm font-semibold text-muted">{describeHours(week)}</p>
            {mode === "own" ? (
              <button type="button" onClick={() => setEditing(true)} className={quiet}>
                Editar
              </button>
            ) : null}
          </section>
          <section className="glass grid gap-2 rounded-2xl p-4">
            <h2 className="text-sm font-bold">Serviços</h2>
            {services.length ? (
              <ul className="grid gap-1 text-sm">
                {services.map((s) => (
                  <li key={s.id} className="flex justify-between gap-3">
                    <span className="font-semibold">{s.name}</span>
                    <span className="shrink-0 text-muted">{s.durationMin} min</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm font-semibold text-muted">Nenhum serviço cadastrado ainda.</p>
            )}
            <p className="text-xs font-semibold text-muted">
              {mode === "salon"
                ? "Você atende os serviços e horários do salão."
                : "Por enquanto, os serviços são os do salão."}
            </p>
          </section>
        </>
      ),
      action: button("Continuar", () => go(3)),
    },
    {
      body: (
        <>
          <p className="text-center text-[15px] font-semibold text-muted">
            Sua agenda no {salonName} já está esperando.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(finishSetup, () => router.push("/ajustes/calendarios"))}
            className={quiet}
          >
            Ligar o Google Agenda
          </button>
          {hasWidget ? (
            <section className="glass grid gap-2 rounded-2xl p-4 text-sm">
              <h2 className="font-bold">{WIDGET_TITLE}</h2>
              <ol className="grid list-decimal gap-1 pl-5 font-semibold text-muted">
                {WIDGET_STEPS.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </section>
          ) : store === "google" ? (
            <>
              <PlayBadge width={200} className="mx-auto" />
              <p className="text-center text-sm font-semibold text-muted">{WIDGET_PITCH}</p>
            </>
          ) : store === "apple" ? (
            <AppStoreBadge height={59} className="mx-auto" />
          ) : install?.canPrompt ? (
            <button type="button" onClick={() => install.prompt()} className={quiet}>
              Instalar o app
            </button>
          ) : install?.platform === "ios" ? (
            <p className="text-center text-sm font-semibold text-muted">
              Para instalar no iPhone: toque em Compartilhar e depois em Adicionar à Tela de Início.
            </p>
          ) : null}
        </>
      ),
      action: button("Abrir minha agenda", () => run(finishSetup, () => router.push("/agenda"))),
    },
  ];
  const screen = screens[step]!;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-[calc(env(safe-area-inset-top)+16px)]">
      <div className="flex h-11 items-center gap-3">
        {step > 0 ? (
          <button type="button" onClick={() => go(step - 1)} className="min-h-11 pr-2 text-sm font-bold text-primary-text">
            Voltar
          </button>
        ) : null}
        <ol aria-label={`Passo ${step + 1} de ${screens.length}`} className="flex flex-1 gap-1">
          {screens.map((_, i) => (
            <li key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-line"}`} />
          ))}
        </ol>
      </div>
      <h1 ref={heading} tabIndex={-1} className="pt-4 text-center text-2xl font-bold leading-tight outline-none">
        {title}
      </h1>
      <div className="grid flex-1 content-start gap-4 py-5">{screen.body}</div>
      <div className="grid gap-2">
        {error && !(error.field in FIELD_ERROR) ? (
          <p role="alert" className="text-center text-sm font-semibold text-fail">
            {error.text}
          </p>
        ) : null}
        {screen.action}
        <LeaveEntry />
      </div>

      <Drawer.Root open={editing} onOpenChange={setEditing} direction={side}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
          <Drawer.Content
            aria-describedby={undefined}
            className={sheetClass(side, "fixed inset-x-0 bottom-0 max-h-[92dvh] rounded-t-3xl pt-5", "z-50 flex flex-col bg-bg outline-none")}
          >
            <Drawer.Title className="sr-only">Seu expediente</Drawer.Title>
            <SidePanelClose />
            <div className={SHEET_SCROLL}>
              <HoursForm
                week={week}
                onSaved={() => {
                  setEditing(false);
                  router.refresh();
                }}
              />
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </main>
  );
}
