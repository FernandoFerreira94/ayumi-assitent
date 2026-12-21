"use client";

import { useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { HoursForm } from "@/features/hours/HoursForm";
import type { Day } from "@/features/hours/slots";
import { ERROR_MESSAGES, type ErrorCode } from "@/lib/errors";
import { maskPhone } from "@/lib/phone";
import { addProfessionalFull, type InviteSendResult } from "./actions";
import { announceInvite, InviteResult } from "./InviteResult";
import { PhotoPicker } from "./PhotoPicker";
import { SeatUpgradeSheet } from "./SeatUpgradeSheet";
import type { InviteChannel } from "./invite";
import { isoDate, maskDate, PROFESSIONS, setupModeOf } from "./profile";
import { field, primary } from "./styles";
import type { Bond } from "./terms";

const OTHER = "+ Outra";
const BOND_CARDS: { id: Bond; title: string; hint: string }[] = [
  { id: "employee", title: "CLT", hint: "funcionário" },
  { id: "partner", title: "Parceria", hint: "salão-parceiro" },
  { id: "rent", title: "Aluguel", hint: "de espaço" },
];
const FIELD_ERROR: Record<string, string> = {
  name: "Informe como aparece na agenda.",
  fullName: "Informe o nome completo.",
  birthDate: "Confira a data de nascimento.",
  phone: "Confira o WhatsApp (com DDD).",
  email: "Confira o e-mail.",
  profession: "Escolha a profissão.",
  photo: "Essa foto não serve. Escolha outra.",
};
const label = "grid content-start gap-1.5 text-xs font-bold uppercase tracking-wide text-muted";
const input = `${field} normal-case tracking-normal`;

const DAY = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
function weekSummary(week: Day[]): string {
  const open = week.flatMap((d, i) => (d ? [i] : []));
  if (!open.length) return "Sem dias abertos";
  const first = week[open[0]!]!;
  const days = open.length > 1 ? `${DAY[open[0]!]} a ${DAY[open.at(-1)!]}` : DAY[open[0]!];
  return `${days}, ${first.opens} às ${first.closes}`;
}

function Card({ icon, title, children }: { icon: "check" | "clock" | "plus"; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-2xl bg-soft p-3">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary text-white">
        <Icon name={icon} size={16} />
      </span>
      <div className="min-w-0 text-sm">
        <b className="block">{title}</b>
        <div className="font-semibold text-muted">{children}</div>
      </div>
    </div>
  );
}

function Choice({
  on,
  onPick,
  children,
  className,
}: {
  on: boolean;
  onPick: () => void;
  children: ReactNode;
  className: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={`min-h-11 border-[1.5px] font-bold ${on ? "border-primary bg-soft text-primary-text" : "border-line bg-surface"} ${className}`}
    >
      {children}
    </button>
  );
}

const CHANNELS: { id: InviteChannel; title: string }[] = [
  { id: "whatsapp", title: "WhatsApp" },
  { id: "email", title: "E-mail" },
  { id: "both", title: "Os dois" },
];

const EMPTY = { name: "", fullName: "", birthDate: "", instagram: "", phone: "", email: "" };

/** Profissional em "Adicionar pessoa": cadastro completo e convite enviado em um toque. */
export function NewProfessionalForm({
  salonWeek,
  seats,
  onDone,
  onChanged,
  rolePicker,
}: {
  salonWeek: Day[];
  /** Plano sem vaga: abre a troca para o Empresa e, trocado, o cadastro se repete com os mesmos dados */
  seats?: { billingOn: boolean; canManage: boolean };
  onDone: () => void;
  onChanged?: () => void;
  /** Escolha do papel em "Adicionar pessoa": some no ajuste de horário e depois de salvar */
  rolePicker?: ReactNode;
}) {
  const [v, setV] = useState(EMPTY);
  const [profession, setProfession] = useState("");
  const [other, setOther] = useState("");
  const [bond, setBond] = useState<Bond>("employee");
  const [channel, setChannel] = useState<InviteChannel>("whatsapp");
  const [photo, setPhoto] = useState<string | null>(null);
  const [hours, setHours] = useState<Day[] | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [error, setError] = useState<{ field: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ id: string; invite: InviteSendResult } | null>(null);
  const [seatLimit, setSeatLimit] = useState<number | null>(null);

  if (sent)
    return (
      <InviteResult
        professionalId={sent.id}
        name={v.name.trim()}
        phone={v.phone}
        result={sent.invite}
        onDone={onDone}
      />
    );

  if (adjusting)
    return (
      <HoursForm
        week={hours ?? salonWeek}
        onWeek={(week) => {
          setHours(week);
          setAdjusting(false);
        }}
      />
    );

  const errorAt = (name: string) =>
    error?.field === name ? (
      <p role="alert" className="text-sm font-semibold normal-case tracking-normal text-fail">
        {error.text}
      </p>
    ) : null;

  const text = (
    key: keyof typeof EMPTY,
    title: string,
    props: InputHTMLAttributes<HTMLInputElement> = {},
    mask: (s: string) => string = (s) => s,
  ) => (
    <div className="grid content-start gap-1.5">
      <label className={label}>
        {title}
        <input
          {...props}
          value={v[key]}
          onChange={(e) => setV((old) => ({ ...old, [key]: mask(e.target.value) }))}
          aria-invalid={error?.field === key ? true : undefined}
          className={input}
        />
      </label>
      {errorAt(key)}
    </div>
  );

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    const res = await addProfessionalFull({
      ...v,
      birthDate: isoDate(v.birthDate),
      instagram: v.instagram || null,
      profession: profession === OTHER ? other : profession,
      bond,
      channel,
      photo: photo ?? undefined,
      hours: setupModeOf(bond) === "salon" ? (hours ?? undefined) : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      if (res.code === "BILLING_SEATS_FULL" && seats) return setSeatLimit(Number(res.field) || 1);
      const at = res.field ?? "";
      const own = res.code === "VALIDATION" ? FIELD_ERROR[at] : null;
      return setError({ field: at, text: own ?? ERROR_MESSAGES[res.code as ErrorCode] });
    }
    setSent(res.data);
    announceInvite(v.name.trim(), res.data.invite);
  }

  return (
    <form noValidate onSubmit={submit} className="grid gap-4 pb-2 md:grid-cols-2 md:items-start">
      {seats ? (
        <SeatUpgradeSheet
          open={seatLimit !== null}
          onOpenChange={(o) => !o && setSeatLimit(null)}
          limit={seatLimit ?? 1}
          billingOn={seats.billingOn}
          canManage={seats.canManage}
          onUpgraded={() => {
            onChanged?.();
            void submit();
          }}
        />
      ) : null}
      {rolePicker ? <div className="md:col-span-2">{rolePicker}</div> : null}
      <div className="grid gap-3">
        <div className="flex items-center gap-3">
          <PhotoPicker value={photo} onPick={setPhoto} />
          <p className="text-sm font-semibold text-muted">
            <b className="block text-fg">Foto</b>
            Opcional. Sem foto, ficam as iniciais na cor dele.
          </p>
        </div>
        {errorAt("photo")}
        {text("name", "Como aparece na agenda", { maxLength: 60, autoComplete: "off" })}
        {text("fullName", "Nome completo", { maxLength: 120, autoComplete: "off" })}
        <div className="grid grid-cols-2 gap-3">
          {text("birthDate", "Nascimento", { inputMode: "numeric", placeholder: "dd/mm/aaaa" }, maskDate)}
          {text("instagram", "Instagram (opcional)", { placeholder: "@", autoCapitalize: "none" })}
        </div>
        {text("phone", "WhatsApp", { inputMode: "tel" }, maskPhone)}
        {text("email", "E-mail de acesso", { type: "email", inputMode: "email", autoCapitalize: "none" })}
      </div>

      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <span className={label}>Profissão</span>
          <div role="radiogroup" aria-label="Profissão" className="flex flex-wrap gap-2">
            {[...PROFESSIONS, OTHER].map((p) => (
              <Choice
                key={p}
                on={profession === p}
                onPick={() => setProfession(p)}
                className="rounded-full px-4 text-sm"
              >
                {p}
              </Choice>
            ))}
          </div>
          {profession === OTHER ? (
            <input
              aria-label="Qual profissão?"
              value={other}
              maxLength={40}
              onChange={(e) => setOther(e.target.value)}
              className={input}
            />
          ) : null}
          {errorAt("profession")}
        </div>

        <div className="grid gap-1.5">
          <span className={label}>Vínculo</span>
          <div role="radiogroup" aria-label="Vínculo" className="grid grid-cols-3 gap-2">
            {BOND_CARDS.map((b) => (
              <Choice
                key={b.id}
                on={bond === b.id}
                onPick={() => setBond(b.id)}
                className="rounded-2xl px-1 py-2 text-sm"
              >
                <span className="block">{b.title}</span>
                <span className="block text-xs font-semibold text-muted">{b.hint}</span>
              </Choice>
            ))}
          </div>
        </div>

        {setupModeOf(bond) === "salon" ? (
          <>
            <Card icon="check" title="Serviços: tabela do salão">
              Ele atende os serviços e preços do salão.
            </Card>
            <Card icon="clock" title="Horários: expediente do salão">
              {weekSummary(hours ?? salonWeek)} ·{" "}
              <button
                type="button"
                onClick={() => setAdjusting(true)}
                className="min-h-11 font-bold text-primary-text underline"
              >
                Ajustar
              </button>
            </Card>
          </>
        ) : (
          <Card icon="plus" title="Horários e serviços: ele monta">
            No primeiro acesso ele cadastra os próprios. Você acompanha na Equipe.
          </Card>
        )}

        <div className="grid gap-1.5">
          <span className={label}>Enviar convite por</span>
          <div role="radiogroup" aria-label="Enviar convite por" className="grid grid-cols-3 gap-2">
            {CHANNELS.map((c) => (
              <Choice key={c.id} on={channel === c.id} onPick={() => setChannel(c.id)} className="rounded-2xl px-1 py-2 text-sm">
                {c.title}
              </Choice>
            ))}
          </div>
          <p className="text-sm font-semibold text-muted">
            {profession && profession !== OTHER ? `Convite para entrar como ${profession}. ` : "Convite para entrar na equipe. "}
            O link vale uma vez e por 48 horas.
          </p>
        </div>

        {error && !(error.field in FIELD_ERROR) ? (
          <p role="alert" className="text-sm font-semibold text-fail">
            {error.text}
          </p>
        ) : null}
        <button type="submit" disabled={busy} className={primary}>
          {busy ? "Enviando…" : "Salvar e enviar convite"}
        </button>
      </div>
    </form>
  );
}
