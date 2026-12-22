/** Textos prontos que o agente de suporte pode escolher (nunca texto livre do modelo para estes casos). */
export type TemplateId =
    | "saudacao"
    | "fora_do_assunto"
    | "teste_gratis"
    | "passei_para_equipe"
    | "pedir_email"
    | "codigo_enviado"
    | "codigo_errado"
    | "codigo_bloqueado"
    | "qual_estudio"
    | "fallback_humano"
    | "teste_acaba_amanha";
