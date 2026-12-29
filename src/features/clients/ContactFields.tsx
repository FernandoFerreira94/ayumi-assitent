"use client";

import { messageFor, type ActionResult } from "@/lib/errors";
import { maskClientPhone } from "@/lib/phone";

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
        onChange={(e) => setPhone(maskClientPhone(e.target.value))}
        placeholder="(11) 98765-4321"
        // De outro país: começa com + e o código do país
        title="De outro país, comece com + e o código do país"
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
            ? "Ele recebe a confirmação e os lembretes por aqui."
            : "Sem número, ele não recebe confirmação nem lembretes. Dá para pôr depois."}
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

/** "0503" → "05/03": o campo vira dd/mm enquanto digita. */
export const maskBirthday = (v: string): string => {
  const d = v.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};

/**
 * Aniversário dd/mm, opcional. Na edição, apagar o campo tira o aniversário (o formulário sempre envia o campo).
 */
export function BirthdayField({ defaultValue = "", err }: { defaultValue?: string; err: Err }) {
  return (
    <label className="grid gap-1 text-sm font-bold">
      Aniversário (opcional)
      <input
        name="birthday"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={defaultValue}
        onChange={(e) => {
          e.target.value = maskBirthday(e.target.value);
        }}
        placeholder="05/03"
        maxLength={5}
        className={fieldClass}
        aria-invalid={err?.field === "birthday"}
      />
      {err?.field === "birthday" ? (
        <span role="alert" className="text-xs text-primary-text">
          Data inválida. Use dia e mês, como 05/03.
        </span>
      ) : defaultValue ? (
        <span className="text-xs font-semibold text-muted">Apague para tirar o aniversário.</span>
      ) : null}
    </label>
  );
}
