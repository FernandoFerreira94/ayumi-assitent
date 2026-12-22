/** Contrato do armazenamento da Bolha. A implementação com Postgres fica em `store.ts`; os testes usam memória. */

export type BolhaContact = {
  phone: string;
  firstSeenAt: Date;
  optedOutAt: Date | null;
  humanUntil: Date | null;
};

/** `notice` = aviso ativo enviado pela Bubbly (não conta no limite de IA). */
export type OutKind = "ai" | "menu" | "fixed" | "video" | "notice";

/** `person` = o dono escreveu pelo celular (só chega pelo webhook, nunca é enviado pelo sistema). */
export type HistoryRow = { role: "in" | "out"; text: string; kind: string };

export type BolhaStore = {
  /** Grava a mensagem recebida; `inserted: false` se o id já existia (reenvio da Evolution). Cria o contato se for novo. */
  saveIncoming(
    m: { id: string; phone: string; text: string; kind: "text" | "media" },
    now: Date,
  ): Promise<{ inserted: boolean; contact: BolhaContact; isNew: boolean }>;
  saveOutgoing(m: { phone: string; text: string; kind: OutKind }, now: Date): Promise<void>;
  /** Últimas `limit` mensagens do telefone, em ordem cronológica. */
  history(phone: string, limit: number): Promise<HistoryRow[]>;
  /**
   * Mensagem que o dono escreveu pelo celular: cria o contato se preciso, cala a IA até `until` (sem mexer em PARAR)
   * e grava no histórico; o mesmo id gravado duas vezes vale uma.
   */
  saveOwnerMessage(m: { id: string; phone: string; text: string }, until: Date, now: Date): Promise<void>;
  setOptOut(phone: string, at: Date | null): Promise<void>;
  setHumanUntil(phone: string, until: Date | null): Promise<void>;
  /** Respostas com IA no dia (fuso de São Paulo): do telefone, ou de todos com `null`. */
  aiCountToday(phone: string | null, now: Date): Promise<number>;
};
