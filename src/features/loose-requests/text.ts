const firstName = (name: string) => name.trim().split(/\s+/)[0];

/** Título do alerta: "Bia quer remarcar" / "Bia quer cancelar". */
export const looseRequestTitle = (name: string, intent: "cancel" | "reschedule") =>
  `${firstName(name)} ${intent === "cancel" ? "quer cancelar" : "quer remarcar"}`;

export const LOOSE_NOTE = "O aviso de confirmação não sai enquanto você não resolver.";
