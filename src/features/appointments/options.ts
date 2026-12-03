import type { PickerOption } from "@/components/ui/LetterPicker";
import { formatBRL } from "@/lib/dates";
import type { Day } from "@/features/hours/slots";
import { phoneLabel } from "@/lib/phone";
import type { ProfessionalOption } from "@/features/team/agenda-scope";

/** Serviço no seletor, com valor e duração para a folha mostrar o total antes de agendar. */
export type ServiceOption = PickerOption & { priceCents: number; durationMin: number };
/** Cliente no seletor; `noPhone` = sem WhatsApp (não recebe confirmação, lembrete nem Pix). */
export type ClientOption = PickerOption & { noPhone?: boolean };
export type BookingOptions = {
  clients: ClientOption[];
  services: ServiceOption[];
  /** Expediente da semana (só na folha do "Novo"), para avisar horário fora dele. */
  week?: Day[];
  /** Sinal sugerido (% do total) de Ajustes > Pagamentos. */
  depositPct?: number;
  /** Profissionais para escolher no agendar; vazio/ausente = salão de uma só (ou login de profissional). */
  professionals?: ProfessionalOption[];
  /** Profissional já marcada (a do filtro da agenda ou a do login). */
  professionalId?: string;
};

/** Clientes e serviços no formato do seletor da folha "Novo agendamento". */
export function bookingOptions(
  clients: { id: string; name: string; phoneE164: string | null; instagram?: string | null }[],
  services: { id: string; name: string; priceCents: number; durationMin: number }[],
): BookingOptions {
  return {
    clients: clients.map((c) => ({
      id: c.id,
      label: c.name,
      hint: phoneLabel(c.phoneE164) || (c.instagram ? `@${c.instagram} · sem WhatsApp` : "Sem WhatsApp"),
      ...(phoneLabel(c.phoneE164) ? {} : { noPhone: true }),
    })),
    services: services.map((s) => ({
      id: s.id,
      label: s.name,
      hint: formatBRL(s.priceCents),
      priceCents: s.priceCents,
      durationMin: s.durationMin,
    })),
  };
}
