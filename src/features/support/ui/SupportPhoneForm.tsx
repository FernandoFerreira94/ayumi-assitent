"use client";

import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { AdminBlock } from "@/features/admin/ui/AdminBlock";
import { maskPhone, phoneLabel } from "@/lib/phone";
import { saveSupportPhone } from "../admin-actions";
import { parseSupportPhone } from "../contact-rules";

const FIELD = "min-h-12 w-full min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2.5 text-base font-semibold";

/** O `maskPhone` corta em 11 dígitos: número colado com +55 é reconhecido antes de mascarar. */
function typed(value: string): string {
  const e164 = parseSupportPhone(value);
  return e164 ? phoneLabel(e164) : maskPhone(value);
}

/** WhatsApp do suporte que os estabelecimentos veem. `current` em E.164. */
export function SupportPhoneForm({ current }: { current: string }) {
  const [phone, setPhone] = useState(() => phoneLabel(current));
  const [invalid, setInvalid] = useState(false);
  const [pending, start] = useTransition();

  function save() {
    start(async () => {
      const res = await saveSupportPhone({ phone }).catch(() => null);
      setInvalid(!!res && !res.ok && res.field === "phone");
      if (res?.ok) notify.success("Número salvo", "Já vale para todos os estabelecimentos.");
      else if (!res) notify.error("NETWORK", save);
      else if (res.field !== "phone") notify.error(res.code);
    });
  }

  return (
    <AdminBlock id="numero-suporte" title="Número mostrado no app" icon="eye" tint="blue">
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="grid gap-2 p-4"
    >
      <label htmlFor="support-phone" className="text-sm font-bold">
        Número do suporte
      </label>
      <div className="flex gap-2">
        <input
          id="support-phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={phone}
          onChange={(e) => {
            setPhone(typed(e.target.value));
            setInvalid(false);
          }}
          aria-invalid={invalid}
          aria-describedby="support-phone-help"
          className={FIELD}
        />
        <Botao
          type="submit"
          disabled={pending || phone === phoneLabel(current)}
          className="btn-tint min-h-12 rounded-2xl px-4 font-bold disabled:opacity-60"
        >
          {pending ? "Salvando…" : "Salvar"}
        </Botao>
      </div>
      {invalid ? (
        <p role="alert" className="text-sm font-bold text-fail">
          Confira o número com DDD.
        </p>
      ) : null}
      <p id="support-phone-help" className="text-sm font-semibold text-muted">
        É o número que os estabelecimentos veem em Ajuda e suporte. No site, a troca é feita à parte.
      </p>
    </form>
    </AdminBlock>
  );
}
