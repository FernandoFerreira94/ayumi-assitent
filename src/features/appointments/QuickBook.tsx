"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { isDateStr, todayStr } from "@/lib/dates";
import { loadBookingOptions } from "./actions";
import { NewAppointmentSheet } from "./NewAppointmentSheet";
import type { BookingOptions } from "./options";
import { orOffline } from "@/lib/or-offline";

/** Evento que o "Novo" do nav dispara: abre a folha por cima da tela atual, sem navegar. */
export const OPEN_NEW_APPOINTMENT = "ayumi:novo-agendamento";

/** O que já vem escolhido ao abrir: cliente (em Clientes), dia, horário e serviço (em Vagas) ou quem atende (em Equipe). */
export type BookingPreset = {
  clientId?: string;
  date?: string;
  time?: string;
  serviceIds?: string[];
  /** Quem atende, já marcada (horário tocado em Vagas). */
  professionalId?: string;
  /** Vem do aviso da lista de espera. Segue até a action de criar, que tira a entrada da fila na mesma transação. */
  waitlistEntryId?: string;
};

export function openNewAppointment(preset: BookingPreset = {}) {
  window.dispatchEvent(new CustomEvent<BookingPreset>(OPEN_NEW_APPOINTMENT, { detail: preset }));
}

/** Folha "Novo agendamento" de qualquer tela. Busca clientes e serviços a cada abertura para vir quem acabou de entrar. */
export function QuickBook() {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const d = params.get("d");
  const [openKey, setOpenKey] = useState(0);
  const [preset, setPreset] = useState<BookingPreset>({});
  const [options, setOptions] = useState<BookingOptions | null>(null);

  useEffect(() => {
    async function onOpen(e?: Event) {
      setPreset((e as CustomEvent<BookingPreset | undefined> | undefined)?.detail ?? {});
      setOpenKey((k) => k + 1);
      const res = await orOffline(loadBookingOptions());
      if (res.ok) setOptions(res.data);
      else notify.error(res.code, () => void onOpen(e));
    }
    window.addEventListener(OPEN_NEW_APPOINTMENT, onOpen);
    return () => window.removeEventListener(OPEN_NEW_APPOINTMENT, onOpen);
  }, []);

  // ?novo=1 no Painel (link da Siri; em /servicos o mesmo parâmetro é do novo serviço): abre e sai do endereço, senão recarregar ou voltar reabriria a folha.
  // Fica depois do efeito que escuta o evento, para ele já estar ouvindo.
  useEffect(() => {
    if (pathname !== "/agenda" || params.get("novo") !== "1") return;
    openNewAppointment();
    const rest = new URLSearchParams(params);
    rest.delete("novo");
    router.replace(rest.size ? `${pathname}?${rest}` : pathname);
  }, [params, pathname, router]);

  // Na Agenda, agenda no dia que está na tela; em Vagas, no dia do horário tocado
  const shown = (pathname === "/calendario" || pathname === "/agenda") && d && isDateStr(d) ? d : todayStr();
  const date = preset.date && isDateStr(preset.date) ? preset.date : shown;
  return (
    <NewAppointmentSheet
      date={date}
      keepDay={!!preset.date || pathname === "/calendario"}
      openKey={openKey}
      clientId={preset.clientId}
      time={preset.time}
      serviceIds={preset.serviceIds}
      waitlistEntryId={preset.waitlistEntryId}
      clients={options?.clients ?? null}
      services={options?.services ?? null}
      servicesByPro={options?.servicesByPro}
      week={options?.week ?? null}
      depositPct={options?.depositPct}
      professionals={options?.professionals}
      professionalId={preset.professionalId ?? options?.professionalId}
    />
  );
}
