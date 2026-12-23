import { formatDatePref, type DatePref } from "@/features/messaging/date-pref";

const firstName = (name: string) => name.trim().split(/\s+/)[0];

/** Título do alerta: "Bia quer remarcar" / "Bia quer cancelar". */
export const looseRequestTitle = (name: string, intent: "cancel" | "reschedule") =>
  `${firstName(name)} ${intent === "cancel" ? "quer cancelar" : "quer remarcar"}`;

/** Pedido do link pode chegar depois do lembrete (`reminded`): aí o aviso não está mais por sair. */
export const looseNote = (reminded: boolean) =>
  reminded
    ? "O aviso de confirmação deste horário já foi enviado."
    : "O aviso de confirmação não sai enquanto você não resolver.";

export const keptMessage = (reminded: boolean) =>
  reminded ? "O horário volta a aguardar confirmação." : "O aviso de confirmação sai normalmente.";

/** Quem pede pelo link não escreve mensagem: o texto do alerta é montado com o que ela escolheu. */
export const linkRequestBody = (intent: "cancel" | "reschedule", pref: DatePref) =>
  `Pedido pelo link: ${intent === "cancel" ? "cancelar o horário" : formatDatePref(pref)}`;
