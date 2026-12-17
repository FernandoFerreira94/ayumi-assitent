/** Contrato do armazenamento da Bolha. A implementação com Postgres fica em `store.ts`; os testes usam memória. */

export type BolhaContact = {
  phone: string;
  firstSeenAt: Date;
  optedOutAt: Date | null;
  humanUntil: Date | null;
};

export type OutKind = "ai" | "menu" | "fixed" | "video";

export type BolhaStore = {
  /** Grava a mensagem recebida; `inserted: false` se o id já existia (reenvio da Evolution). Cria o contato se for novo. */
  saveIncoming(
    m: { id: string; phone: string; text: string; kind: "text" | "media" },
    now: Date,
  ): Promise<{ inserted: boolean; contact: BolhaContact; isNew: boolean }>;
  saveOutgoing(m: { phone: string; text: string; kind: OutKind }, now: Date): Promise<void>;
  /** Últimas `limit` mensagens do telefone, em ordem cronológica. */
  history(phone: string, limit: number): Promise<{ role: "in" | "out"; text: string }[]>;
  setOptOut(phone: string, at: Date | null): Promise<void>;
  setHumanUntil(phone: string, until: Date | null): Promise<void>;
  /** Respostas com IA no dia (fuso de São Paulo): do telefone, ou de todos com `null`. */
  aiCountToday(phone: string | null, now: Date): Promise<number>;
};

/** Vínculo telefone ↔ conta para o suporte. A implementação com Postgres fica em `link.ts`; os testes usam memória. */
export type BolhaLinks = {
  /** Conta ligada ao telefone, se o vínculo ainda vale e a conta não foi encerrada. */
  find(phone: string, now: Date): Promise<{ tenantId: string; tenantName: string } | null>;
  /** Confere o código de 6 dígitos gerado no app e liga o telefone à conta. */
  redeem(phone: string, code: string, now: Date): Promise<import("./link-rules").LinkRedeem>;
  /** Tira o vínculo; `false` se não havia. */
  unlink(phone: string): Promise<boolean>;
};
