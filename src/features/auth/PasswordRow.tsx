"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CreatePasswordSheet } from "@/features/google/CreatePasswordSheet";
import { ChangePasswordSheet } from "./ChangePasswordSheet";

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
