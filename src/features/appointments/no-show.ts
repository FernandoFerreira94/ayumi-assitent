/**
 * Regra da falta: só dá para marcar "Faltou" depois que o horário de início do atendimento passou.
 * Puro (sem banco) para a tela e o servidor usarem a mesma conta.
 */
export const canMarkNoShow = (startsAt: Date, now: Date = new Date()) => startsAt.getTime() <= now.getTime();

/** Concluir só vale a partir do horário de início (mesma regra da falta): não se conclui o que não aconteceu. */
export const canConclude = (startsAt: Date, now: Date = new Date()) => startsAt.getTime() <= now.getTime();

/** Dica do botão desligado: "Disponível a partir das 21:00". */
export const noShowHint = (startHHMM: string) => `Disponível a partir das ${startHHMM}`;
