"use client";

import { useRouter } from "next/navigation";
import { lazy, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { IconTile } from "@/components/ui/Icon";
import { Reserva } from "@/components/ui/Reserva";
import { TypeToConfirmSheet } from "@/components/ui/TypeToConfirmSheet";
import { useGlass } from "@/features/glass/useGlass";
import { unlinkDeviceOnSignOut } from "@/features/native/device-link";
import { confirmIdentity, resetLock } from "@/features/native/lock";
import { setLeaving } from "@/features/native/widget-core";
import { authClient } from "@/lib/auth-client";
import type { ExitPlan } from "@/features/billing/exit-rules";
import { deleteAccount, loadDeletionPlan } from "./actions";
import { DeletionPlanNotice } from "./DeletionPlanNotice";

const SegurarVidro = lazy(() => import("@/components/ui/SegurarVidro"));

const CONFIRM = "EXCLUIR";

const DELETED_TEXT = {
  none: "Seus dados foram apagados.",
  done: "Seus dados foram apagados e a cobrança do plano foi cancelada.",
  pending: "Seus dados foram apagados. O cancelamento do plano termina sozinho, sem você fazer nada.",
} as const;

/** Excluir minha conta (LGPD): folha por cima de Meu perfil, só libera depois de digitar EXCLUIR. No vidro, segurar abre a folha. */
export function DeleteAccountSheet({ variant = "link" }: { variant?: "link" | "row" } = {}) {
  const router = useRouter();
  const glass = useGlass();
  const [open, setOpen] = useState(false);
  // undefined = ainda não sabemos; o servidor recusa se houver plano sem o aviso na tela
  const [plan, setPlan] = useState<ExitPlan | null | undefined>(undefined);

  async function loadPlan() {
    const res = await loadDeletionPlan().catch(() => null);
    if (res?.ok) setPlan(res.data);
  }

  function show(next: boolean) {
    setOpen(next);
    if (next) void loadPlan();
  }

  async function confirm(text: string): Promise<boolean> {
    if (!(await confirmIdentity("Excluir a conta"))) return false;
    const res = await deleteAccount(text, !!plan).catch(() => null);
    if (res && !res.ok && res.code === "DELETE_PLAN_ACTIVE") {
      // Sem "tentar de novo": antes a pessoa precisa ler o aviso
      await loadPlan();
      notify.error(res.code);
      return false;
    }
    if (!res?.ok) {
      notify.error(res && !res.ok ? res.code : "NETWORK", () => void confirm(text));
      return false;
    }
    await resetLock();
    await unlinkDeviceOnSignOut();
    await authClient.signOut().catch(() => undefined);
    // Segue sem recarregar: o próximo login precisa poder ligar o aparelho
    setLeaving(false);
    notify.success("Conta excluída", DELETED_TEXT[res.data?.billing ?? "none"]);
    router.replace("/login");
    router.refresh();
    return true;
  }

  const sheet = (
    <TypeToConfirmSheet
      open={open}
      onOpenChange={show}
      title="Excluir sua conta?"
      description="Apagamos o estabelecimento, os clientes, a agenda, as conversas e o financeiro. O WhatsApp e o Google são desconectados e quem é da equipe perde o acesso. Não dá para desfazer."
      word={CONFIRM}
      semVolta
      confirmLabel="Excluir minha conta"
      onConfirm={confirm}
    >
      {plan ? <DeletionPlanNotice plan={plan} canCancelOnly={variant === "link"} /> : null}
    </TypeToConfirmSheet>
  );

  // Na tela "só consulta": o mesmo apagar, sem esperar os 90 dias
  if (variant === "row")
    return (
      <>
        <button
          type="button"
          onClick={() => show(true)}
          className="flex min-h-14 w-full items-center gap-3 text-left"
        >
          <IconTile name="trash" tint="red" />
          <span className="grid">
            <span className="font-bold text-fail">Apagar meus dados agora</span>
            <span className="text-sm font-semibold text-muted">Sem esperar os 90 dias. Não dá para desfazer</span>
          </span>
        </button>
        {sheet}
      </>
    );

  const plain = (
    <button
      type="button"
      onClick={() => show(true)}
      className="min-h-11 rounded-full px-4 text-sm font-bold text-fail"
    >
      Excluir minha conta
    </button>
  );
  return (
    <section aria-label="Excluir conta" className={glass ? "pb-2" : "grid justify-items-center pb-2"}>
      {glass ? (
        <Reserva fallback={<div className="skel h-13 rounded-2xl" />} failed={plain}>
          <SegurarVidro againLabel="Toque de novo para continuar" onConfirm={() => show(true)}>
            Segure para excluir minha conta
          </SegurarVidro>
        </Reserva>
      ) : (
        plain
      )}
      {sheet}
    </section>
  );
}
