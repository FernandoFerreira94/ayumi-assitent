"use client";

import { useState, useTransition } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { fieldClass, maskBirthday } from "./ContactFields";

type Fail = { message: string; field?: string };

/** Página pública do link: nome já preenchido, dia/mês e Salvar. Depois de salvar, "Pronto!" (e dá para corrigir). */
export function ProfileForm({ token, salon, name, birthday }: { token: string; salon: string; name: string; birthday: string }) {
  const [nameV, setName] = useState(name);
  const [bday, setBday] = useState(birthday);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<Fail | null>(null);
  const [pending, start] = useTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    start(async () => {
      try {
        const res = await fetch(`/api/c/${token}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: nameV, birthday: bday }),
        });
        const j = (await res.json()) as { ok: boolean; message?: string; field?: string };
        if (j.ok) setDone(true);
        else setErr({ message: j.field === "birthday" ? "Data inválida. Use dia e mês, como 05/03." : j.field === "name" ? "Informe seu nome." : (j.message ?? "Algo deu errado. Tente de novo."), field: j.field });
      } catch {
        setErr({ message: "Sem conexão. Verifique a internet e tente de novo." });
      }
    });
  }

  if (done)
    return (
      <section className="glass grid gap-2 rounded-[1.75rem] p-6 text-center" role="status">
        <h1 className="text-2xl font-bold">Pronto!</h1>
        <p className="font-semibold text-muted">Seu cadastro em {salon || "nosso estabelecimento"} está completo. 💜</p>
        <button type="button" className="mt-2 text-sm font-bold text-primary-text underline" onClick={() => setDone(false)}>
          Corrigir
        </button>
      </section>
    );

  return (
    <form onSubmit={save} className="glass grid gap-4 rounded-[1.75rem] p-6" noValidate>
      <header className="grid gap-1">
        <h1 className="text-xl font-bold">Complete seu cadastro</h1>
        <p className="font-semibold text-muted">
          {salon ? `${salon} quer te mandar um mimo no seu aniversário.` : "Queremos te mandar um mimo no seu aniversário."}
        </p>
      </header>
      <label className="grid gap-1 text-sm font-bold">
        Seu nome
        <input name="name" autoComplete="name" value={nameV} onChange={(e) => setName(e.target.value)} className={fieldClass} aria-invalid={err?.field === "name"} />
      </label>
      <label className="grid gap-1 text-sm font-bold">
        Aniversário (dia e mês)
        <input
          name="birthday"
          inputMode="numeric"
          autoComplete="bday"
          value={bday}
          onChange={(e) => setBday(maskBirthday(e.target.value))}
          placeholder="05/03"
          maxLength={5}
          className={fieldClass}
          aria-invalid={err?.field === "birthday"}
        />
        <span className="text-xs font-semibold text-muted">Não precisa do ano.</span>
      </label>
      {err ? (
        <p role="alert" className="text-sm font-bold text-primary-text">
          {err.message}
        </p>
      ) : null}
      <SubmitButton pending={pending} pendingLabel="Salvando…">
        Salvar
      </SubmitButton>
    </form>
  );
}
