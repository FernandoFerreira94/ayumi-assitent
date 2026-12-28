"use client";

// O + da barra em Liquid Glass (prancha 7, Liquid Fab). Só a conta com a chave baixa este arquivo (React.lazy na TabBar).
import { useState } from "react";
// Primeiro: desliga a fusão entre vidros vizinhos antes de o kit desenhar
import "@/components/ui/vidro-motor";
import { notify } from "@/components/feedback/toast";
import { GlassFab } from "@/components/liquid-glass/glass-fab";
import { Icon } from "@/components/ui/Icon";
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

/** Abre o que mais se faz, de qualquer tela: vender ou cobrar, agendamento, cliente e bloqueio. */
export default function MaisAcoes() {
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
  return (
    <>
      <GlassFab
        label="Criar"
        className="fab-barra"
        buttonClassName="tab-act"
        tint={0.9}
        actions={[
          { label: "Vender ou cobrar", icon: <Icon name="coins" size={20} />, onSelect: () => openSell({ pickNow: true }) },
          { label: "Novo agendamento", icon: <Icon name="calendar" size={20} />, onSelect: () => openNewAppointment() },
          { label: "Novo cliente", icon: <Icon name="userPlus" size={20} />, onSelect: () => setCliente(true) },
          { label: "Bloquear horário", icon: <Icon name="lock" size={20} />, onSelect: () => void bloquear() },
        ]}
      />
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
  );
}
