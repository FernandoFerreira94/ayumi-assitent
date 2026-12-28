/** Quem está fazendo a mudança: o `withTenant` entrega à trigger do histórico (0162). */
export type ChangeAuthor =
  | { kind: "staff"; userId: string; name: string | null }
  | { kind: "client_link" | "client_whatsapp" | "ai" | "system" };

export const CLIENT_LINK: ChangeAuthor = { kind: "client_link" };
export const CLIENT_WHATSAPP: ChangeAuthor = { kind: "client_whatsapp" };
export const SYSTEM: ChangeAuthor = { kind: "system" };
export const AI: ChangeAuthor = { kind: "ai" };

export const staffAuthor = (me: { userId: string; userName: string | null }): ChangeAuthor => ({
  kind: "staff",
  userId: me.userId,
  name: me.userName,
});
