import { freeSlots, type Busy, type Day } from "@/features/hours/slots";

export type ReservedSlot = { time: string; appointmentId: string };

/**
 * Horários que só não cabem por causa de UMA reserva (sinal pedido e ainda não pago): livres se ela sair,
 * ocupados com tudo. Esbarrar em duas reservas, ou numa reserva e em outro ocupado, não entra: cancelar uma não resolve.
 * `busy` = tudo que ocupa e não é reserva (confirmados, bloqueios).
 */
export function reservedSlots(args: {
  date: string;
  day: Day;
  durationMin: number;
  busy: Busy[];
  reserved: (Busy & { id: string })[];
  stepMin?: number;
  notBefore?: Date;
}): ReservedSlot[] {
  const { reserved, busy, ...rest } = args;
  const free = (blocking: Busy[]) => freeSlots({ ...rest, busy: blocking });
  const withAll = new Set(free([...busy, ...reserved]));
  const found = new Map<string, string>();
  for (const r of reserved) {
    const others = reserved.filter((o) => o !== r);
    for (const time of free([...busy, ...others])) {
      if (!withAll.has(time)) found.set(time, r.id);
    }
  }
  return [...found].map(([time, appointmentId]) => ({ time, appointmentId })).sort((a, b) => a.time.localeCompare(b.time));
}
