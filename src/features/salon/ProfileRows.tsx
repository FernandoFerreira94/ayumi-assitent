"use client";

import { useActionState, useRef, useState } from "react";
import { SaveButton } from "@/components/feedback/SaveButton";
import { useSalvo } from "@/components/feedback/useSalvo";
import { notify } from "@/components/feedback/toast";
import { SignOutDialog } from "@/components/nav/SignOutDialog";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { Drawer } from "@/components/ui/Gaveta";
import { Icon } from "@/components/ui/Icon";
import { PasswordSheet } from "@/features/auth/PasswordRow";
import { RowContent } from "@/features/settings/SettingsList";
import type { ActionResult } from "@/lib/errors";
import { keepTyped } from "@/lib/keep-typed";
import { orOffline } from "@/lib/or-offline";
import { savePerson } from "./actions";
import { ExportDataButton } from "./ExportDataButton";

/** Meu perfil: nome, e-mail e senha, baixar os dados e sair. Só o responsável muda o nome e baixa os dados. */
export function ProfileRows({
  email,
  hasPassword,
  ownerName,
  owner,
}: {
  email: string;
  hasPassword: boolean;
  ownerName: string;
  owner: boolean;
}) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const signOut = useRef<HTMLDialogElement>(null);

  return (
    <div className="grid gap-4">
      <ul aria-label="Você" className="linhas-soltas [overflow-wrap:anywhere]">
        {owner ? (
          <li>
            <button type="button" className="linha-solta" onClick={() => setNameOpen(true)}>
              <RowContent grande icon="user" tint="lavender" title="Seu nome" status={ownerName || "Adicionar"} />
            </button>
          </li>
        ) : null}
        <li>
          <button
            type="button"
            className="linha-solta"
            aria-label={hasPassword ? "Trocar senha" : "Criar senha"}
            onClick={() => setPasswordOpen(true)}
          >
            <RowContent grande icon="lock" tint="blue" title="E-mail e senha" status={email} />
          </button>
        </li>
        {owner ? (
          <li>
            <ExportDataButton variant="solta" />
          </li>
        ) : null}
      </ul>
      <button
        type="button"
        onClick={() => signOut.current?.showModal()}
        className="flex min-h-12 items-center justify-center gap-2 font-bold"
      >
        <Icon name="logout" size={18} />
        Sair da conta
      </button>
      <SignOutDialog dialogRef={signOut} />
      <PasswordSheet email={email} hasPassword={hasPassword} open={passwordOpen} onOpenChange={setPasswordOpen} />
      {owner ? <NameSheet name={ownerName} open={nameOpen} onOpenChange={setNameOpen} /> : null}
    </div>
  );
}

function NameSheet({ name, open, onOpenChange }: { name: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const side = useSheetSide();
  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await orOffline(savePerson(prev, fd));
    if (res.ok) {
      await salvo("Nome salvo");
      onOpenChange(false);
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);

  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          aria-describedby={undefined}
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] max-w-[520px] flex-col rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="px-5 md:px-0">
            <Drawer.Title className="pb-4 text-xl font-bold">Seu nome</Drawer.Title>
          </div>
          <form action={action} onReset={keepTyped} className={SHEET_SCROLL}>
            <div className="grid gap-3">
              <CampoVidro>
                <input
                  name="ownerName"
                  aria-label="Seu nome"
                  defaultValue={name}
                  autoComplete="name"
                  placeholder="Ex.: Yumi Tanaka"
                  className="min-h-13 w-full min-w-0 rounded-full border px-5 text-base font-semibold"
                  aria-invalid={state && !state.ok && state.field === "ownerName" ? true : undefined}
                />
              </CampoVidro>
              <SaveButton pendingLabel="Salvando…" savedLabel="Nome salvo" salvar={salvar}>
                Salvar nome
              </SaveButton>
            </div>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
