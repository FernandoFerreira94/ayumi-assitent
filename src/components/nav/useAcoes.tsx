"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import type { IconName } from "@/components/ui/Icon";
import { loadBookingOptions } from "@/features/appointments/actions";
import type { BookingOptions } from "@/features/appointments/options";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { NewBlockSheet } from "@/features/blocks/NewBlockSheet";
import { NewClientSheet } from "@/features/clients/NewClientSheet";
import { openSell } from "@/features/sales/ui/open";
import { todayStr } from "@/lib/dates";
import { orOffline } from "@/lib/or-offline";

/** Depois disto sem resposta, um aviso diz que está abrindo. */
const DEMORA_MS = 500;

export type Acao = { id: string; rotulo: string; icone: IconName; fazer: () => void };

/** O que mais se faz, de qualquer tela: vender ou cobrar, agendamento, cliente e bloqueio. `folhas` precisa estar na tela. */
export function useAcoes(): { acoes: Acao[]; folhas: React.ReactNode } {
  const [cliente, setCliente] = useState(false);
  const [bloqueio, setBloqueio] = useState<BookingOptions | null>(null);
  const [aberto, setAberto] = useState(false);
  const [vez, setVez] = useState(0);

  // A folha só abre com a equipe carregada: sem a escolha de quem, o bloqueio valeria para o estabelecimento todo
  async function bloquear() {
    let aviso: string | number | undefined;
    const id = setTimeout(() => (aviso = notify.loading("Abrindo o bloqueio…")), DEMORA_MS);
    const res = await orOffline(loadBookingOptions());
    clearTimeout(id);
    if (aviso !== undefined) notify.dismiss(aviso);
    if (!res.ok) return notify.error(res.code, () => void bloquear());
    setBloqueio(res.data);
    setVez((n) => n + 1);
    setAberto(true);
  }

  const today = todayStr();
  return {
    acoes: [
      { id: "vender", rotulo: "Vender ou cobrar", icone: "coins", fazer: () => openSell({ pickNow: true }) },
      { id: "agendar", rotulo: "Novo agendamento", icone: "calendar", fazer: () => openNewAppointment() },
      { id: "cliente", rotulo: "Novo cliente", icone: "userPlus", fazer: () => setCliente(true) },
      { id: "bloquear", rotulo: "Bloquear horário", icone: "lock", fazer: () => void bloquear() },
    ],
    folhas: (
      <>
        <NewClientSheet trigger={false} open={cliente} onOpenChange={setCliente} />
        {bloqueio ? (
          <NewBlockSheet
            key={vez}
            trigger={false}
            open={aberto}
            onOpenChange={setAberto}
            date={today}
            today={today}
            choices={bloqueio.professionals}
            week={bloqueio.week}
          />
        ) : null}
      </>
    ),
  };
}
