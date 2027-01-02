"use client";

import { createAppointment } from "@/features/appointments/actions";
import { createClient } from "@/features/clients/actions";
import { createExpense } from "@/features/finance/actions";
import type { ActionResult } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import type { Cartao } from "./tipos";

export type CartaoQueGrava = Extract<Cartao, { k: "agendar" | "despesa" | "novo_cliente" }>;
const formulario = (campos: Record<string, string | string[] | undefined>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) fd.append(k, x);
  return fd;
};

/** Confirma o cartão pela mesma ação da folha de cada coisa: as regras, os avisos e os erros são os de sempre. */
export async function gravar(c: CartaoQueGrava): Promise<ActionResult<{ id?: string; avisou?: boolean }>> {
  if (c.k === "agendar") {
    const r = await orOffline(
      createAppointment(null, formulario({ clientId: c.clienteId, serviceIds: c.servicos.map((s) => s.id), date: c.dia, time: c.hora, professionalId: c.profissionalId })),
    );
    return r.ok ? { ok: true, data: { id: r.data.id, avisou: "message" in r.data && r.data.message === "sent" } } : r;
  }
  if (c.k === "despesa") {
    const reais = `${Math.floor(c.centavos / 100)},${String(c.centavos % 100).padStart(2, "0")}`;
    const r = await orOffline(createExpense(null, formulario({ spentOn: c.dia, amount: reais, category: c.categoria.id, note: c.descricao.slice(0, 80) })));
    return r.ok ? { ok: true, data: {} } : r;
  }
  const r = await orOffline(createClient(null, formulario({ name: c.nome, phone: c.telefone })));
  return r.ok ? { ok: true, data: { id: r.data.id } } : r;
}
