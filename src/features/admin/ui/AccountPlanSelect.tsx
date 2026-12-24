"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { setAccountPlanAdminAction } from "../account-plan-actions";
import { planLabel, type UsageRow } from "../usage-rules";

const PLANS: UsageRow["plan"][] = ["individual", "empresa"];

/** Plano da conta na tela Uso: o admin escolhe e confirma em "Aplicar". */
export function AccountPlanSelect({ tenantId, name, plan }: { tenantId: string; name: string; plan: UsageRow["plan"] }) {
  const router = useRouter();
  const [choice, setChoice] = useState(plan);
  const [pending, start] = useTransition();

  function apply() {
    start(async () => {
      const res = await setAccountPlanAdminAction({ tenantId, plan: choice }).catch(() => null);
      if (res?.ok) {
        notify.success("Plano atualizado", `${name}: ${planLabel(choice)}.`);
        router.refresh();
      } else notify.error(res && !res.ok ? res.code : "NETWORK");
    });
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      <select
        aria-label={`Plano de ${name}`}
        value={choice}
        disabled={pending}
        onChange={(e) => setChoice(e.target.value as UsageRow["plan"])}
        className="min-h-11 w-34 rounded-2xl border-[1.5px] border-line bg-surface px-3 text-base font-semibold focus:border-primary"
      >
        {PLANS.map((p) => (
          <option key={p} value={p}>
            {planLabel(p)}
          </option>
        ))}
      </select>
      {choice !== plan ? (
        <button
          type="button"
          onClick={apply}
          disabled={pending}
          className="btn-tint min-h-11 rounded-2xl px-4 font-bold disabled:opacity-60"
        >
          {pending ? "Aplicando…" : "Aplicar"}
        </button>
      ) : null}
    </span>
  );
}
