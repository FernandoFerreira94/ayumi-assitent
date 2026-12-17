/** Endereços do OAuth da conta que recebe as assinaturas (mesma base do Better Auth). */
const base = () => (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");

/** Precisa estar cadastrado como URL de redirecionamento na aplicação "Bubbly Assinaturas" do Mercado Pago. */
export const receiverRedirectUri = () => (base() ? `${base()}/api/admin/recebimento/callback` : null);

export const RECEIVER_COOKIE_PATH = "/api/admin/recebimento";

export type ReceiverFlash = "ok" | "erro" | "cancelado" | "travada";
export const isReceiverFlash = (v: unknown): v is ReceiverFlash =>
  v === "ok" || v === "erro" || v === "cancelado" || v === "travada";

/** Volta para a tela, com `Location` relativo (em route handler `request.url` pode ser localhost no Railway). */
export const receiverScreen = (flash: ReceiverFlash) => `/admin/recebimento?mp=${flash}`;
