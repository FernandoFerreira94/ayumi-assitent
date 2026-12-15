import { messagingForInstance } from "@/features/messaging/evolution";
import { errCode, log } from "@/lib/log";

const APP_URL = "https://app.bubbly.app.br";

/** Texto curto, sem dado do salão: convida a instalar o app para usar o sistema com mais proveito. */
export function appLinkText(firstName: string): string {
  const hi = firstName.trim() ? `Oi, ${firstName.trim()}!` : "Oi!";
  return `${hi} Aqui é a Bolha, do Bubbly 💜\nPara usar o sistema com mais facilidade, instale o app no seu celular: ${APP_URL}\nÉ só abrir o link e tocar em instalar. Qualquer dúvida, é só responder aqui.`;
}

/**
 * Manda pelo WhatsApp da própria Bubbly (BOLHA_INSTANCE) o link do app, quando a pessoa informa o telefone pela
 * primeira vez no primeiro acesso. Fica desligado até existir o número de suporte: precisa de
 * BOLHA_APP_LINK_ENABLED=true e BOLHA_INSTANCE. Nunca lança nem atrasa o cadastro.
 */
export async function sendAppLink(phoneE164: string, firstName: string, env = process.env): Promise<boolean> {
  if (env.BOLHA_APP_LINK_ENABLED !== "true" || !env.BOLHA_INSTANCE) return false;
  try {
    const port = messagingForInstance(env.BOLHA_INSTANCE, env);
    if (!port) return false;
    await port.sendText(phoneE164, appLinkText(firstName));
    return true;
  } catch (e) {
    log("error", "bolha.app_link_failed", errCode(e));
    return false;
  }
}
