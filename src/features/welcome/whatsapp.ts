import "server-only";
// Boas-vindas por WhatsApp, enviadas pelo número da Bubbly. Nunca lança nem atrasa o cadastro.
import { adminFromEnv } from "@/features/messaging/evolution-admin";
import { supportMessaging } from "@/features/support/messaging";
import { SUPPORT_INSTANCE } from "@/features/support/wa-instance";
import { errCode, log } from "@/lib/log";
import { claimWelcome, markWelcomeSent } from "./claim";

const APP_URL = "https://app.bubbly.app.br";

export function welcomeText(firstName: string): string {
  const name = firstName.trim();
  const hi = name ? `Oie, ${name}! Aqui é a Bubbly 🫧` : "Oie! Aqui é a Bubbly 🫧";
  return `${hi}\n\nSua conta foi criada com sucesso! ⭐\n\nPara acessar, é só entrar pelo link: ${APP_URL}\n\nA equipe Bubbly fica feliz por ter você com a gente!`;
}

/** Ordem: instância conectada → reserva → envio → marca. Desconectado não reserva, então nada fica na fila. */
export async function sendWelcomeWhatsapp(input: { tenantId: string; phoneE164: string; firstName: string }): Promise<boolean> {
  try {
    const admin = adminFromEnv();
    const port = supportMessaging();
    if (!admin || !port) return false;
    if ((await admin.state(SUPPORT_INSTANCE)) !== "open") return false;
    if (!(await claimWelcome(input.tenantId, "whatsapp"))) return false;
    await port.sendText(input.phoneE164, welcomeText(input.firstName));
    await markWelcomeSent(input.tenantId, "whatsapp");
    return true;
  } catch (e) {
    log("error", "welcome.whatsapp_failed", errCode(e));
    return false;
  }
}
