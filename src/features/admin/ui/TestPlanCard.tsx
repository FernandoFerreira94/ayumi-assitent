"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { setTestPlanAdminAction } from "../test-plan-actions";
import { TEST_PLAN_LABEL, TEST_PLAN_STATES, type TestPlanAccount, type TestPlanState } from "../test-plan-rules";
import { AdminBlock, AdminBlockBody, adminRow, adminRows } from "./AdminBlock";
import { adminInput } from "./styles";

const SHOWN = 6;
const BLOCKING: Partial<Record<TestPlanState, string>> = {
  read_only: "A conta não consegue criar nem mudar nada, e os lembretes de WhatsApp e o link de agendamento param.",
  closed: "A conta só vê a tela Conta encerrada, e os lembretes de WhatsApp e o link de agendamento param. Nada é apagado.",
};

function Row({ account }: { account: TestPlanAccount }) {
  const router = useRouter();
  const [choice, setChoice] = useState<TestPlanState>(account.state);
  const [pending, start] = useTransition();
  const changed = choice !== account.state;
  const warning = changed ? BLOCKING[choice] : undefined;
  const id = `teste-${account.tenantId}`;

  function apply(state: TestPlanState) {
    start(async () => {
      const res = await setTestPlanAdminAction({ tenantId: account.tenantId, state }).catch(() => null);
      if (res?.ok) {
        notify.success("Plano de teste atualizado", `${account.name}: ${TEST_PLAN_LABEL[state]}.`);
        router.refresh();
      } else notify.error(res && !res.ok ? res.code : "NETWORK");
    });
  }

  return (
    <li className={`grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] sm:items-center ${adminRow}`}>
      <label htmlFor={account.locked ? undefined : id} className="grid min-w-0">
        <span className="truncate font-bold">{account.name}</span>
        <span className="truncate text-sm font-semibold text-muted">{account.ownerEmail || "sem e-mail"}</span>
      </label>
      {account.locked ? (
        <div className="grid justify-items-start gap-2">
          <p className="text-sm font-semibold text-muted">Tem cobrança de verdade: não dá para testar nela.</p>
          {account.test ? (
            <button type="button" onClick={() => apply("off")} disabled={pending} className="btn-glass min-h-11 rounded-2xl px-4 font-bold">
              Voltar ao normal
            </button>
          ) : null}
        </div>
      ) : (
        <select
          id={id}
          value={choice}
          disabled={pending}
          onChange={(e) => setChoice(e.target.value as TestPlanState)}
          className={`${adminInput} min-h-11`}
        >
          {TEST_PLAN_STATES.map((s) => (
            <option key={s} value={s}>
              {TEST_PLAN_LABEL[s]}
            </option>
          ))}
        </select>
      )}
      {changed ? (
        <div className="grid gap-2 sm:col-span-2" aria-live="polite">
          {warning ? <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-bold">{warning}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => apply(choice)} disabled={pending} className="btn-tint min-h-11 rounded-2xl px-4 font-bold disabled:opacity-60">
              {pending ? "Aplicando…" : warning ? "Sim, bloquear a conta" : "Aplicar"}
            </button>
            <button type="button" onClick={() => setChoice(account.state)} disabled={pending} className="btn-glass min-h-11 rounded-2xl px-4 font-bold">
              Cancelar
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Admin escolhe o plano de uma conta para ver as telas de cobrança nela, sem cobrar nada e sem mexer nas outras. */
export function TestPlanCard({ accounts }: { accounts: TestPlanAccount[] }) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const found = term ? accounts.filter((a) => `${a.name} ${a.ownerEmail}`.toLowerCase().includes(term)) : accounts;
  const list = found.slice(0, SHOWN);

  return (
    <AdminBlock id="plano-teste" title="Plano de teste" icon="sparkles" tint="blue">
      <AdminBlockBody>
        <p className="text-sm font-semibold text-muted">
          Escolha uma conta para ver as telas de plano nela. Nada é cobrado e as outras contas não mudam. Depois, abra o app
          com essa conta em Ajustes &gt; Plano.
        </p>
        <label className="relative">
          <span className="sr-only">Buscar conta por nome ou e-mail</span>
          <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nome ou e-mail"
            className={`${adminInput} min-h-11 pl-11`}
          />
        </label>
      </AdminBlockBody>
      <ul className={`border-t border-line ${adminRows}`}>
        {list.map((a) => (
          // A chave inclui o estado: depois de aplicar, o campo volta a refletir o que está salvo
          <Row key={`${a.tenantId}:${a.state}`} account={a} />
        ))}
      </ul>
      <p className={!found.length || found.length > list.length ? "border-t border-line px-4 py-3 text-sm font-semibold text-muted" : "sr-only"} aria-live="polite">
        {!found.length
          ? "Nenhuma conta com esse nome ou e-mail."
          : found.length > list.length
            ? `Mostrando ${list.length} de ${found.length}. Busque para achar as outras.`
            : null}
      </p>
    </AdminBlock>
  );
}
