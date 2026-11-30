"use client";

import { messageFor, type ActionResult } from "@/lib/errors";
import { maskPhone } from "@/lib/phone";

export const fieldClass = "min-h-13 w-full rounded-2xl border px-4 text-base font-semibold";

type Err = Extract<ActionResult, { ok: false }> | null;

/** WhatsApp opcional (cliente do Instagram pode não ter): vazio = sem mensagens automáticas. */
export function PhoneField({ phone, setPhone, err }: { phone: string; setPhone: (v: string) => void; err: Err }) {
  return (
    <label className="grid gap-1 text-sm font-bold">
      WhatsApp (opcional)
      <input
        name="phone"
        inputMode="tel"
        autoComplete="off"
        value={phone}
        onChange={(e) => setPhone(maskPhone(e.target.value))}
        placeholder="(11) 98765-4321"
        className={fieldClass}
        aria-invalid={err?.field === "phone"}
        aria-describedby="phone-hint"
      />
      {err?.field === "phone" ? (
        <span role="alert" className="text-xs text-primary-text">
          {err.code === "PHONE_EXISTS" ? messageFor("PHONE_EXISTS") : "Telefone inválido"}
        </span>
      ) : (
        <span id="phone-hint" className="text-xs font-semibold text-muted">
          {phone.trim()
            ? "Ela recebe a confirmação e os lembretes por aqui."
            : "Sem número, ela não recebe confirmação nem lembretes. Dá para pôr depois."}
        </span>
      )}
    </label>
  );
}

/** @ do Instagram, opcional. Aceita "@maria", "maria" ou o link do perfil. */
export function InstagramField({ defaultValue = "", err }: { defaultValue?: string; err: Err }) {
  return (
    <label className="grid gap-1 text-sm font-bold">
      Instagram (opcional)
      <span className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base font-semibold text-muted"
        >
          @
        </span>
        <input
          name="instagram"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          defaultValue={defaultValue}
          // A arroba já está desenhada no campo: tira a que ela digitar ou colar
          onChange={(e) => {
            if (e.target.value.startsWith("@")) e.target.value = e.target.value.replace(/^@+/, "");
          }}
          placeholder="maria.souza"
          className={`${fieldClass} pl-9`}
          aria-invalid={err?.field === "instagram"}
        />
      </span>
      {err?.field === "instagram" ? (
        <span role="alert" className="text-xs text-primary-text">
          Instagram inválido. Use só letras, números, ponto e _.
        </span>
      ) : null}
    </label>
  );
}
