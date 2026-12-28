/** Abre a folha "Vender ou cobrar" (ou o QR de uma venda) por cima da tela atual, como o "Novo agendamento". */
export const OPEN_SELL = "bubbly:vender";

export type SellPreset = {
  productId?: string;
  appointmentId?: string;
  /** Venda já criada: vai direto ao QR */
  saleId?: string;
  /** Aberta pelo + ou pelo menu: se houver um só atendimento agora, ele vem escolhido */
  pickNow?: boolean;
};

export function openSell(preset: SellPreset = {}) {
  window.dispatchEvent(new CustomEvent<SellPreset>(OPEN_SELL, { detail: preset }));
}
