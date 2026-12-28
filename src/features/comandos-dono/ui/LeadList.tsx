"use client";

import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { AdminBlock, adminRow, adminRows } from "@/features/admin/ui/AdminBlock";
import { confirmIdentity } from "@/features/native/lock";
import { phoneLabel } from "@/lib/phone";
import { deleteLead } from "../admin-actions";
import type { LeadRow } from "../leads";

const situation = (l: LeadRow) =>
  [
    l.phone ? phoneLabel(l.phone) : l.email,
    l.tenantId ? "Conta criada" : l.grantDays ? `${l.grantDays} dias reservados` : null,
    l.welcomedAt ? "Boas-vindas enviadas" : null,
  ]
    .filter(Boolean)
    .join(" · ");

const BUTTON = "min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-60";

/** Contatos que o dono salvou pelo WhatsApp. Dado pessoal: aparece só no /admin. */
export function LeadList({ leads }: { leads: LeadRow[] }) {
  const [removed, setRemoved] = useState<string[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const visible = leads.filter((l) => !removed.includes(l.id));

  async function remove(id: string) {
    if (!(await confirmIdentity("Excluir o contato"))) return;
    start(async () => {
      const res = await deleteLead(id).catch(() => null);
      if (!res || !res.ok) {
        notify.error(res ? res.code : "NETWORK", () => void remove(id));
        return;
      }
      setRemoved((r) => [...r, id]);
      notify.success("Contato excluído");
    });
  }

  return (
    <AdminBlock id="contatos" title="Contatos salvos" icon="user" tint="lavender">
      {visible.length === 0 ? (
        <p className="p-4 text-sm font-semibold text-muted">Nenhum contato salvo ainda.</p>
      ) : (
        <ul className={adminRows}>
          {visible.map((l) => (
            <li key={l.id} className={`grid gap-2 ${adminRow}`}>
              <p className="font-bold">{l.name}</p>
              <p className="text-sm font-semibold text-muted">{situation(l)}</p>
              {l.note ? <p className="text-sm text-muted">{l.note}</p> : null}
              <div className="flex flex-wrap gap-2">
                {asking === l.id ? (
                  <>
                    <button type="button" className={`${BUTTON} bg-fail text-white`} disabled={pending} onClick={() => void remove(l.id)}>
                      Excluir contato
                    </button>
                    <button type="button" className={`${BUTTON} btn-glass`} disabled={pending} onClick={() => setAsking(null)}>
                      Voltar
                    </button>
                  </>
                ) : (
                  <button type="button" className={`${BUTTON} text-fail`} onClick={() => setAsking(l.id)}>
                    Excluir
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </AdminBlock>
  );
}
