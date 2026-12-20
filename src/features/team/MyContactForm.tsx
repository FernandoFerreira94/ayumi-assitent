"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import { TileTitle } from "@/components/ui/Icon";
import { messageFor, type ActionResult } from "@/lib/errors";
import { maskPhone, phoneLabel } from "@/lib/phone";
import { saveMyContact } from "./setup-actions";

const input = "min-h-13 w-full min-w-0 rounded-full border px-5 text-base font-semibold";

/** Meu perfil da profissional: nome completo e telefone (WhatsApp), que a dona vê na Equipe. */
export function MyContactForm({ fullName, phone }: { fullName: string | null; phone: string | null }) {
  const [phoneValue, setPhoneValue] = useState(phoneLabel(phone));
  const [state, action, pending] = useActionState(async (_prev: ActionResult | null, fd: FormData) => {
    const res = await saveMyContact({ fullName: String(fd.get("fullName") ?? ""), phone: String(fd.get("phone") ?? "") });
    if (res.ok) notify.success("Dados atualizados");
    else if (!res.field) notify.error(res.code);
    return res;
  }, null);
  const field = state && !state.ok ? state.field : undefined;
  const code = state && !state.ok ? state.code : undefined;

  return (
    <form action={action} className="glass grid gap-3 rounded-[1.75rem] p-5">
      <TileTitle as="h2" icon="user" tint="lavender">
        Seus dados
      </TileTitle>
      <label className="grid gap-1 text-sm font-bold">
        Nome completo
        <input
          name="fullName"
          defaultValue={fullName ?? ""}
          autoComplete="name"
          placeholder="Ex.: Beatriz dos Santos"
          className={input}
          aria-invalid={field === "fullName"}
        />
        {field === "fullName" ? (
          <span role="alert" className="text-xs font-semibold text-primary-text">
            Escreva nome e sobrenome
          </span>
        ) : null}
      </label>
      <label className="grid gap-1 text-sm font-bold">
        Telefone (WhatsApp)
        <input
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phoneValue}
          onChange={(e) => setPhoneValue(maskPhone(e.target.value))}
          placeholder="(11) 98765-4321"
          className={input}
          aria-invalid={field === "phone"}
        />
        {field === "phone" ? (
          <span role="alert" className="text-xs font-semibold text-primary-text">
            {code === "VALIDATION" ? "Confira o celular com DDD" : messageFor(code)}
          </span>
        ) : null}
      </label>
      <SubmitButton pending={pending} pendingLabel="Salvando…">
        Salvar
      </SubmitButton>
    </form>
  );
}
