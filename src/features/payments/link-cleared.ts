import { notify } from "@/components/feedback/toast";

/** Remarcar/editar para um dia em que o link do sinal já não sai na véspera: o agendamento foi limpo no servidor. */
export const LINK_CLEARED_TEXT = "O link agendado foi cancelado. Mande pelo cartão quando quiser.";

export const notifyLinkCleared = () => notify.info(LINK_CLEARED_TEXT);
