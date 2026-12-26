"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { CreatePasswordSheet } from "@/features/google/CreatePasswordSheet";
import { ChangePasswordSheet } from "./ChangePasswordSheet";

/** Meu perfil: linha "Senha" do cartão Você. Separada da folha para poder ficar dentro de um `<form>`. */
export function PasswordRow({ hasPassword, onOpen }: { hasPassword: boolean; onOpen: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-bold">Senha</span>
      <Botao
        type="button"
        onClick={onOpen}
        aria-label={hasPassword ? "Trocar senha" : "Criar senha"}
        className="min-h-11 rounded-full bg-soft px-5 text-sm font-bold text-primary-text"
      >
        {hasPassword ? "Trocar" : "Criar"}
      </Botao>
    </div>
  );
}

/** A folha certa para a conta: trocar (tem senha) ou criar (só Google ou Apple). Renderizar fora de `<form>`. */
export function PasswordSheet({
  email,
  hasPassword,
  open,
  onOpenChange,
}: {
  email: string;
  hasPassword: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  return hasPassword ? (
    <ChangePasswordSheet open={open} onOpenChange={onOpenChange} email={email} />
  ) : (
    <CreatePasswordSheet open={open} onOpenChange={onOpenChange} email={email} onCreated={() => router.refresh()} />
  );
}

/** Linha e folha juntas, para cartões que não são um formulário. */
export function PasswordSettings({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PasswordRow hasPassword={hasPassword} onOpen={() => setOpen(true)} />
      <PasswordSheet email={email} hasPassword={hasPassword} open={open} onOpenChange={setOpen} />
    </>
  );
}
