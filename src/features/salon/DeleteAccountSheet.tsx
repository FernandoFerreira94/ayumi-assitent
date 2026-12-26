"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { IconTile } from "@/components/ui/Icon";
import { TypeToConfirmSheet } from "@/components/ui/TypeToConfirmSheet";
import { unlinkDeviceOnSignOut } from "@/features/native/device-link";
import { setLeaving } from "@/features/native/widget-core";
import { authClient } from "@/lib/auth-client";
import { deleteAccount } from "./actions";

const CONFIRM = "EXCLUIR";

/** Excluir minha conta (LGPD): folha por cima de Meu perfil, só libera depois de digitar EXCLUIR. */
export function DeleteAccountSheet({ variant = "link" }: { variant?: "link" | "row" } = {}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  async function confirm(text: string): Promise<boolean> {
    const res = await deleteAccount(text).catch(() => null);
    if (!res?.ok) {
      notify.error(res && !res.ok ? res.code : "NETWORK", () => void confirm(text));
      return false;
    }
    await unlinkDeviceOnSignOut();
    await authClient.signOut().catch(() => undefined);
    // Segue sem recarregar: o próximo login precisa poder ligar o aparelho
    setLeaving(false);
    notify.success("Conta excluída", "Seus dados foram apagados.");
    router.replace("/login");
    router.refresh();
    return true;
  }

  const sheet = (
      <TypeToConfirmSheet
        open={open}
        onOpenChange={setOpen}
        title="Excluir sua conta?"
        description="Apagamos o estabelecimento, os clientes, a agenda, as conversas e o financeiro. O WhatsApp e o Google são desconectados e quem é da equipe perde o acesso. Não dá para desfazer."
        word={CONFIRM}
        confirmLabel="Excluir minha conta"
        onConfirm={confirm}
      />
  );

  // Na tela "só consulta": o mesmo apagar, sem esperar os 90 dias
  if (variant === "row")
    return (
      <>
        <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 w-full items-center gap-3 text-left">
          <IconTile name="trash" tint="red" />
          <span className="grid">
            <span className="font-bold text-fail">Apagar meus dados agora</span>
            <span className="text-sm font-semibold text-muted">Sem esperar os 90 dias. Não dá para desfazer</span>
          </span>
        </button>
        {sheet}
      </>
    );

  return (
    <section aria-label="Excluir conta" className="grid justify-items-center pb-2">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 rounded-full px-4 text-sm font-bold text-fail"
      >
        Excluir minha conta
      </button>
      {sheet}
    </section>
  );
}
