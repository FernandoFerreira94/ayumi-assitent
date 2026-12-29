"use client";

import { useActionState, useState } from "react";
import { useSalvo } from "@/components/feedback/useSalvo";
import { SaveButton } from "@/components/feedback/SaveButton";
import { notify } from "@/components/feedback/toast";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { TileTitle } from "@/components/ui/Icon";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { keepTyped } from "@/lib/keep-typed";
import { orOffline } from "@/lib/or-offline";
import { maskPhone } from "@/lib/phone";
import type { ActionResult } from "@/lib/errors";
import { saveEstablishment } from "./actions";
import { SEGMENTS, type Segment } from "./schema";

const input = "min-h-13 w-full min-w-0 rounded-full border px-5 text-base font-semibold";

/** Ajustes > Estabelecimento: nome, telefone comercial e segmentos em que atua. */
export function EstablishmentForm({
  initial,
}: {
  initial: {
    name: string;
    /** Já mascarado; vazio = sem telefone */
    businessPhone: string;
    /** O telefone veio do WhatsApp conectado (ainda não salvo) */
    phoneFromWhatsapp: boolean;
    segments: Segment[];
    /** Sem a arroba; vazio = sem Instagram */
    instagram: string;
  };
}) {
  const [phone, setPhone] = useState(initial.businessPhone);
  const [picked, setPicked] = useState<Set<Segment>>(new Set(initial.segments));
  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await orOffline(saveEstablishment(prev, fd));
    if (res.ok) await salvo("Estabelecimento atualizado");
    else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const field = state && !state.ok ? state.field : undefined;

  return (
    <form action={action} onReset={keepTyped} className="grid gap-6">
      <section aria-label="Seu estabelecimento" className="glass grid gap-3 rounded-[1.75rem] p-5">
        <TileTitle as="h2" icon="home" tint="orange">
          Seu estabelecimento
        </TileTitle>
        <label className="grid gap-1 text-sm font-bold">
          Nome do estabelecimento
          <CampoVidro>
            <input
              name="name"
              required
              defaultValue={initial.name}
              placeholder="Ex.: Studio Yumi"
              className={input}
              aria-invalid={field === "name"}
            />
          </CampoVidro>
          {field === "name" ? (
            <span role="alert" className="text-xs text-primary-text">
              Dê um nome ao estabelecimento
            </span>
          ) : null}
        </label>
        <label className="grid gap-1 text-sm font-bold">
          Telefone comercial
          <CampoVidro>
            <input
              name="businessPhone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(maskPhone(e.target.value))}
              placeholder="(11) 98765-4321"
              className={input}
              aria-invalid={field === "businessPhone"}
              aria-describedby="phone-hint"
            />
          </CampoVidro>
          {field === "businessPhone" ? (
            <span role="alert" className="text-xs font-semibold text-primary-text">
              Confira o telefone com DDD
            </span>
          ) : (
            <span id="phone-hint" className="text-xs font-semibold text-muted">
              {initial.phoneFromWhatsapp && phone === initial.businessPhone
                ? "Puxamos do seu WhatsApp conectado. Pode trocar se o comercial for outro."
                : "O número que seus clientes usam para falar com o estabelecimento."}
            </span>
          )}
        </label>
        <label className="grid gap-1 text-sm font-bold">
          Instagram
          <CampoVidro>
            <input
              name="instagram"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              defaultValue={initial.instagram ? `@${initial.instagram}` : ""}
              placeholder="@seuestabelecimento"
              className={input}
              aria-invalid={field === "instagram"}
              aria-describedby="instagram-hint"
            />
          </CampoVidro>
          {field === "instagram" ? (
            <span role="alert" className="text-xs font-semibold text-primary-text">
              Confira o Instagram, sem espaços
            </span>
          ) : (
            <span id="instagram-hint" className="text-xs font-semibold text-muted">
              Aparece para o cliente na página de agendamento.
            </span>
          )}
        </label>
        <div className="grid gap-1 text-sm font-bold">
          <span id="seg-label">Segmentos (marque quantos fizerem sentido)</span>
          <MultiSelect
            name="segments"
            label="Segmentos"
            options={SEGMENTS}
            value={picked}
            onChange={setPicked}
            placeholder="Escolha seus segmentos"
            invalid={field === "segments"}
          />
          {field === "segments" ? (
            <span role="alert" className="text-xs font-semibold text-primary-text">
              Marque pelo menos um segmento
            </span>
          ) : null}
        </div>
      </section>
      <SaveButton pendingLabel="Salvando…" savedLabel="Estabelecimento atualizado" salvar={salvar}>
        Salvar
      </SaveButton>
    </form>
  );
}
