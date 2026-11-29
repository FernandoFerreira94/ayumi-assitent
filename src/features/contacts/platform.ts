import { detectPlatform, isNativeShell } from "@/features/install/platform";

/**
 * Qual ajuda mostrar na folha Importar clientes:
 * - "ios-web": iPhone/iPad no Safari ou no PWA. Sem acesso à agenda, então ensina a exportar o .vcf.
 * - "ios-native": app da loja no iPhone. A agenda vem direto; se a permissão for negada, ensina a liberar.
 * - "none": Android, desktop ou app da loja no Android.
 * Recebe os dados do navegador/Capacitor em vez de ler, para dar para testar.
 */
export type ContactsHelp = "ios-web" | "ios-native" | "none";

export function contactsHelpFor(env: {
  userAgent: string;
  maxTouchPoints: number;
  /** Capacitor.isNativePlatform() */
  native: boolean;
  /** Capacitor.getPlatform(): "ios" | "android" | "web" */
  nativePlatform: string;
}): ContactsHelp {
  if (env.native) return env.nativePlatform === "ios" ? "ios-native" : "none";
  // Casca da loja sem a ponte nativa (versão antiga): não é o Safari, o passo a passo do .vcf não serve.
  if (isNativeShell(env.userAgent)) return "none";
  return detectPlatform(env.userAgent, env.maxTouchPoints) === "ios" ? "ios-web" : "none";
}
