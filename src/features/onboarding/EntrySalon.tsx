"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { notify } from "@/components/feedback/toast";
import { Icon, IconTile } from "@/components/ui/Icon";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { AddressFields } from "@/features/salon/AddressFields";
import { saveOnboardingSalon } from "@/features/salon/actions";
import { parseOptionalAddress, type StudioAddress } from "@/features/salon/address";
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

/** Entrada › Seu estabelecimento: mesmos campos do SalonForm + endereço aberto na tela (opcional, mas inteiro ou nada). */
export function EntrySalon({
  person,
  initial,
  address: initialAddress,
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
  const [address, setAddress] = useState(initialAddress);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const segRef = useRef<HTMLDivElement>(null);
  const addressRef = useRef<HTMLDivElement>(null);
  const dots = profileOnly ? PROFILE_DOTS : DOT_STEPS;

  function focusField(key: string) {
    const inAddress = key in address;
    const el = inAddress
      ? addressRef.current?.querySelector<HTMLElement>(`[name="${key}"]`)
      : key === "businessPhone"
        ? phoneRef.current
        : key === "segments"
          ? segRef.current
          : nameRef.current;
    requestAnimationFrame(() => {
      el?.scrollIntoView?.({ block: "center" });
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.focus();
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
    // Endereço: inteiro ou nada. Pela metade, o erro aparece no campo e nada é enviado
    const addr = parseOptionalAddress(address);
    if (!addr.ok) {
      setField(addr.field);
      focusField(addr.field);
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
    for (const [k, v] of Object.entries(address)) fd.set(k, v);
    const res = await saveOnboardingSalon(fd).catch(() => null);
    // Na hora: com o <fieldset> ainda desligado, o foco no campo com erro não pegaria
    flushSync(() => setBusy(false));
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
            <span className="flex items-center gap-2.5">
              <IconTile name="home" tint="lavender" />
              Nome do estabelecimento
            </span>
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
            <span className="flex items-center gap-2.5">
              <IconTile name="phone" tint="green" />
              <span>
                Telefone do estabelecimento <span className="font-semibold text-muted">(opcional)</span>
              </span>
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
          <span className="text-xs font-semibold text-muted">
            Ao informar o número, você aceita receber uma mensagem de boas-vindas da Bubbly no WhatsApp.
          </span>
        </div>
        <div ref={segRef} className="grid gap-1 text-sm font-bold">
          <span id="entry-seg-label" className="flex items-center gap-2.5">
            <IconTile name="sparkles" tint="orange" />
            Segmentos (marque quantos fizerem sentido)
          </span>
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
        <div ref={addressRef} className="grid gap-3">
          <p className="flex items-center gap-2.5 text-sm font-bold">
            <IconTile name="map" tint="pink" />
            <span>
              Endereço do estabelecimento <span className="font-semibold text-muted">(opcional)</span>
            </span>
          </p>
          <AddressFields
            value={address}
            onChange={(next) => {
              setAddress(next);
              if (field && field in next) setField(null);
            }}
            error={field && field in address ? field : undefined}
          />
        </div>
      </fieldset>
    </EntryScreen>
  );
}
