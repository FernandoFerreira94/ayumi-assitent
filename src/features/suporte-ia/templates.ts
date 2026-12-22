import { PLANS_BOLHA } from "@/features/bolha/knowledge";
import type { TemplateId } from "./types";

export type { TemplateId } from "./types";

/** O modelo preenche os campos; limite curto evita que ele "escreva" o texto por dentro do campo. */
const FIELD_MAX = 60;

const TEMPLATES: Record<TemplateId, string> = {
    saudacao:
        "Oi, {nome}! 😊 Aqui é a Bolha, do suporte da Bubbly. Me conta o que você precisa que eu te ajudo por aqui.",
    fora_do_assunto:
        "Eu só consigo ajudar com a Bubbly, a agenda e a gestão para quem atende com hora marcada. 😊 Quer saber como funciona ou tem alguma dúvida sobre o app?",
    teste_gratis: `Dá pra testar sem cartão! 🎉 Crie sua conta em ${PLANS_BOLHA.signupUrl}, cadastre seus serviços e conecte o WhatsApp do salão. Se travar em algum passo, é só me chamar.`,
    passei_para_equipe:
        "Entendi! Já passei sua conversa para alguém da equipe, que te responde por aqui assim que puder. 💜 Se quiser, pode ir adiantando os detalhes.",
    pedir_email:
        "Para confirmar que é você, me manda o e-mail que você usa na sua conta da Bubbly. Vou te enviar um código por lá. 📧",
    codigo_enviado:
        "Se esse e-mail tiver uma conta, enviei um código de 6 dígitos para ele. Ele vale por 10 minutos. Me manda o código aqui quando chegar. 📩",
    codigo_errado:
        "Esse código não confere. 😕 Confere se digitou os 6 dígitos certinho e me manda de novo. Se preferir, posso pedir um código novo.",
    codigo_bloqueado:
        "Por segurança, bloqueei novas tentativas por enquanto. Vou avisar alguém da equipe para te ajudar a confirmar sua conta. 💜",
    qual_estudio:
        "Encontrei mais de um estúdio ligado a este número: {opcoes}. De qual deles você quer falar? 😊",
    fallback_humano:
        "Tive um probleminha para te responder agora. 😕 Já avisei alguém da equipe, que te chama por aqui em breve.",
    teste_acaba_amanha:
        "Oi, {nome}! Seu teste grátis da Bubbly termina amanhã. 💜 Escolha um plano no app para continuar usando sem perder nada. Qualquer dúvida, é só responder aqui.",
};

export const TEMPLATE_IDS = Object.keys(TEMPLATES) as readonly TemplateId[];

export function isTemplateId(v: unknown): v is TemplateId {
    return typeof v === "string" && Object.hasOwn(TEMPLATES, v);
}

function cleanField(value: string): string {
    return value.replace(/\s+/g, " ").trim().slice(0, FIELD_MAX);
}

/** Troca `{chave}` pelos campos; campo ausente some e o espaço sobrando é limpo. */
export function renderTemplate(id: TemplateId, fields: Record<string, string>): string {
    return TEMPLATES[id]
        .replace(/\{(\w+)\}/g, (_, key: string) => cleanField(fields[key] ?? ""))
        .replace(/ {2,}/g, " ")
        .replace(/ ([,.!?])/g, "$1")
        .trim();
}
