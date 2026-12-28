"use client";

import { useActionState, useState } from "react";
import { useSalvo } from "@/components/feedback/useSalvo";
import { SaveButton } from "@/components/feedback/SaveButton";
import { notify } from "@/components/feedback/toast";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { TileTitle } from "@/components/ui/Icon";
import { PasswordRow, PasswordSheet } from "@/features/auth/PasswordRow";
import { keepTyped } from "@/lib/keep-typed";
import { orOffline } from "@/lib/or-offline";
import type { ActionResult } from "@/lib/errors";
import { AccountEmail } from "./AccountEmail";
import { savePerson } from "./actions";

const input = "min-h-13 w-full min-w-0 rounded-full border px-5 text-base font-semibold";

/** Meu perfil: quem é a pessoa (nome, e-mail e senha). Os dados do estabelecimento ficam em Ajustes. */
export function PersonForm({ email, hasPassword, ownerName }: { email: string; hasPassword: boolean; ownerName: string }) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await orOffline(savePerson(prev, fd));
    if (res.ok) await salvo("Perfil atualizado");
    else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const field = state && !state.ok ? state.field : undefined;

  return (
    <>
      <form action={action} onReset={keepTyped} className="grid gap-6">
        <section aria-label="Você" className="glass grid gap-3 rounded-[1.75rem] p-5">
          <TileTitle as="h2" icon="user" tint="lavender">
            Você
          </TileTitle>
          <label className="grid gap-1 text-sm font-bold">
            Seu nome
            <CampoVidro>
              <input
                name="ownerName"
                defaultValue={ownerName}
                autoComplete="name"
                placeholder="Ex.: Yumi Tanaka"
                className={input}
                aria-invalid={field === "ownerName"}
              />
            </CampoVidro>
          </label>
          <AccountEmail email={email} />
          <PasswordRow hasPassword={hasPassword} onOpen={() => setPasswordOpen(true)} />
        </section>
        <SaveButton pendingLabel="Salvando…" savedLabel="Perfil atualizado" salvar={salvar}>
          Salvar
        </SaveButton>
      </form>
      <PasswordSheet email={email} hasPassword={hasPassword} open={passwordOpen} onOpenChange={setPasswordOpen} />
    </>
  );
}
