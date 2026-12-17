"use client";

import { useRef, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { AddressCard } from "@/features/salon/AddressCard";
import { saveOnboardingSalon } from "@/features/salon/actions";
import type { StudioAddress } from "@/features/salon/address";
import { onboardingSalonInput, SEGMENTS, type Segment } from "@/features/salon/schema";
import { joinOwnerName } from "@/features/salon/owner-name";
import { maskPhone } from "@/lib/phone";
import { EntryScreen, LinkButton, PrimaryButton } from "./EntryScreen";
import { DOT_STEPS, PROFILE_DOTS } from "./steps";

const input = "min-h-13 w-full min-w-0 rounded-full border px-5 text-base font-semibold";

const FIELD_MSG: Record<string, string> = {
  name: "Dê um nome ao estabelecimento",
  businessPhone: "Confira o telefone com DDD",
  segments: "Marque pelo menos um segmento",
};

type SalonDraft = {
  name: string;
  businessPhone: string;
  segments: Segment[];
};

/** Entrada › Seu estabelecimento: mesmos campos do SalonForm + endereço no sheet do AddressCard (opcional). */
export function EntrySalon({
  person,
  initial,
  address,
  phoneFromWhatsapp,
  profileOnly,
  onBack,
  onSaved,
}: {
  person: { firstName: string; lastName: string };
  initial: SalonDraft;
  address: StudioAddress;
  phoneFromWhatsapp: boolean;
  profileOnly: boolean;
  onBack: () => void;
  onSaved: (salonName: string, segments: Segment[]) => void;
}) {
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.businessPhone);
  const [picked, setPicked] = useState<Set<Segment>>(new Set(initial.segments));
  const [field, setField] = useState<string | null>(null);
  // "Você trabalha só ou com equipe?": opcional; sem resposta, nada muda
  const [team, setTeam] = useState<"solo" | "team" | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const segRef = useRef<HTMLDivElement>(null);
  const dots = profileOnly ? PROFILE_DOTS : DOT_STEPS;

  function focusField(key: string) {
    const el = key === "businessPhone" ? phoneRef.current : key === "segments" ? segRef.current : nameRef.current;
    requestAnimationFrame(() => {
      el?.scrollIntoView?.({ block: "center" });
      if (el instanceof HTMLInputElement) el.focus();
      else el?.querySelector("button")?.focus();
    });
  }

  async function submit() {
    const ownerName = joinOwnerName(person.firstName, person.lastName);
    const parsed = onboardingSalonInput.safeParse({
      name,
      ownerName,
      businessPhone: phone,
      segments: [...picked],
    });
    if (!parsed.success) {
      const key = String(parsed.error.issues[0]?.path[0] ?? "name");
      setField(key);
      focusField(key);
      return;
    }
    setField(null);
    setBusy(true);
    const fd = new FormData();
    fd.set("firstName", person.firstName);
    fd.set("lastName", person.lastName);
    fd.set("name", parsed.data.name);
    fd.set("businessPhone", phone);
    for (const s of parsed.data.segments) fd.append("segments", s);
    if (team) fd.set("team", team);
    const res = await saveOnboardingSalon(fd).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      if (res && res.code === "VALIDATION") {
        const key = res.field ?? "name";
        setField(key);
        focusField(key);
        return;
      }
      return notify.error(res ? res.code : "NETWORK", () => void submit());
    }
    notify.success("Dados do estabelecimento salvos");
    onSaved(parsed.data.name, parsed.data.segments);
  }

  return (
    <EntryScreen
      step="salon"
      dots={dots}
      align="start"
      title="Agora, o seu estabelecimento"
      icon={{ name: "scissors", tint: "pink" }}
      how={<p>O nome e o endereço vão nas mensagens do WhatsApp e no convite que o cliente salva na agenda.</p>}
      actions={
        <>
          <PrimaryButton onClick={() => void submit()} busy={busy}>
            {busy ? null : <Icon name="check" size={22} />}
            {busy ? "Salvando…" : "Salvar e continuar"}
          </PrimaryButton>
          <LinkButton onClick={onBack}>Voltar</LinkButton>
        </>
      }
    >
      <fieldset disabled={busy} className="glass grid w-full min-w-0 gap-3 rounded-[1.75rem] p-5 disabled:opacity-70">
        <legend className="sr-only">Seu estabelecimento</legend>
        <div className="grid gap-1">
          <label htmlFor="entry-salon-name" className="grid gap-1 text-sm font-bold">
            Nome do estabelecimento
            <input
              ref={nameRef}
              id="entry-salon-name"
              name="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (field === "name") setField(null);
              }}
              placeholder="Ex.: Studio Carla"
              className={input}
              aria-invalid={field === "name"}
              aria-describedby={field === "name" ? "entry-salon-name-err" : undefined}
            />
          </label>
          {field === "name" ? (
            <span id="entry-salon-name-err" role="alert" className="text-xs font-semibold text-primary-text">
              {FIELD_MSG.name}
            </span>
          ) : null}
        </div>
        <div className="grid gap-1">
          <label htmlFor="entry-salon-phone" className="grid gap-1 text-sm font-bold">
            <span>
              Telefone do estabelecimento <span className="font-semibold text-muted">(opcional)</span>
            </span>
            <input
              ref={phoneRef}
              id="entry-salon-phone"
              name="businessPhone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => {
                setPhone(maskPhone(e.target.value));
                if (field === "businessPhone") setField(null);
              }}
              placeholder="(11) 98765-4321"
              className={input}
              aria-invalid={field === "businessPhone"}
              aria-describedby={field === "businessPhone" ? "entry-salon-phone-err" : "entry-phone-hint"}
            />
          </label>
          {field === "businessPhone" ? (
            <span id="entry-salon-phone-err" role="alert" className="text-xs font-semibold text-primary-text">
              {FIELD_MSG.businessPhone}
            </span>
          ) : (
            <span id="entry-phone-hint" className="text-xs font-semibold text-muted">
              {phoneFromWhatsapp && phone === initial.businessPhone
                ? "Puxamos do seu WhatsApp conectado. Pode trocar se o comercial for outro."
                : "O número que seus clientes usam para falar com o estabelecimento."}
            </span>
          )}
        </div>
        <div ref={segRef} className="grid gap-1 text-sm font-bold">
          <span id="entry-seg-label">Segmentos (marque quantos fizerem sentido)</span>
          <MultiSelect
            name="segments"
            label="Segmentos"
            options={SEGMENTS}
            value={picked}
            onChange={(next) => {
              setPicked(next);
              if (field === "segments") setField(null);
            }}
            placeholder="Escolha seus segmentos"
            invalid={field === "segments"}
          />
          {field === "segments" ? (
            <span role="alert" className="text-xs font-semibold text-primary-text">
              {FIELD_MSG.segments}
            </span>
          ) : null}
        </div>
        <AddressCard initial={address} compact />
        <TeamQuestion value={team} onChange={setTeam} />
      </fieldset>
    </EntryScreen>
  );
}

/** Pergunta do passo Salão: "com equipe" liga o passo a passo da equipe no Painel. */
function TeamQuestion({ value, onChange }: { value: "solo" | "team" | null; onChange: (v: "solo" | "team") => void }) {
  const opt = (v: "solo" | "team", label: string) => (
    <label
      className={`relative flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-full border-[1.5px] px-4 text-base font-bold ${
        value === v ? "border-primary bg-soft text-primary-text" : "border-line"
      }`}
    >
      <input
        type="radio"
        name="team"
        value={v}
        checked={value === v}
        onChange={() => onChange(v)}
        className="sr-only"
      />
      {label}
    </label>
  );
  return (
    <div role="radiogroup" aria-labelledby="entry-team-label" className="grid gap-1.5 text-sm font-bold">
      <span id="entry-team-label">Você trabalha só ou com equipe?</span>
      <div className="flex gap-2">
        {opt("solo", "Sozinha")}
        {opt("team", "Com equipe")}
      </div>
      {value === "team" ? (
        <span className="text-xs font-semibold text-muted">
          No Painel aparece o passo a passo para montar a equipe: profissionais, acesso, horários e vínculo.
        </span>
      ) : null}
    </div>
  );
}
