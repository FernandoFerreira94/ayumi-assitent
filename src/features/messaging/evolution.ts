import { MessagingOfflineError, MessagingRejectedError, MessagingTransientError, type MessagingPort } from "./port";

type Config = { baseUrl: string; apiKey: string; instance: string };

/** Envio que demora mais que isso desiste: o lembrete sai dentro da transação que trava os agendamentos. */
export const SEND_TIMEOUT_MS = 10_000;

/** Evolution API (WhatsApp). `fetch` injetável para teste. */
export function evolutionMessaging(cfg: Config, fetchImpl: typeof fetch = fetch): MessagingPort {
  /** POST num endpoint de envio da Evolution, com os erros traduzidos para a porta. */
  async function send(path: string, toE164: string, payload: Record<string, unknown>): Promise<{ id: string | null }> {
    // Só número E.164 de verdade (cliente anonimizada guarda "anon:<id>", cujos dígitos não são telefone)
    if (!/^\+\d+$/.test(toE164)) throw new MessagingRejectedError("not_e164");
    let res: Response;
    try {
      res = await fetchImpl(`${cfg.baseUrl.replace(/\/$/, "")}/message/${path}/${encodeURIComponent(cfg.instance)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: cfg.apiKey },
        body: JSON.stringify({ number: toE164.replace(/\D/g, ""), ...payload }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
    } catch (e) {
      // Timeout: pode ter saído mesmo assim; volta para a fila como falha temporária (o eco do webhook registra)
      throw new MessagingTransientError((e as Error)?.name === "TimeoutError" ? "timeout" : "network");
    }
    if (res.status === 401 || res.status === 403 || res.status === 404)
      throw new MessagingOfflineError(String(res.status));
    // 400 = a Evolution recusou o pedido (quase sempre número sem WhatsApp): repetir não muda nada
    if (res.status === 400) throw new MessagingRejectedError("400");
    if (!res.ok) throw new MessagingTransientError(String(res.status));
    // Já saiu: se a resposta vier estranha, perde-se só o id (o eco do webhook vira uma linha a mais)
    let body: { key?: { id?: string } } | null = null;
    try {
      body = await res.json();
    } catch {}
    return { id: body?.key?.id ?? null };
  }
  return {
    sendText: (toE164, text) => send("sendText", toE164, { text }),
    // Sem modelo na Evolution: o aviso sai como o texto de sempre
    sendNotice: (toE164, notice) => send("sendText", toE164, { text: notice.text }),
    sendVideo: (toE164, url, caption) => send("sendMedia", toE164, { mediatype: "video", media: url, caption }),
    sendImage: (toE164, base64, caption) =>
      send("sendMedia", toE164, { mediatype: "image", mimetype: "image/jpeg", fileName: "foto.jpg", media: base64, caption }),
  };
}

/** Porta de uma instância específica (a do estúdio); null se a Evolution não estiver configurada. */
export function messagingForInstance(instance: string, env = process.env): MessagingPort | null {
  const { EVOLUTION_URL, EVOLUTION_API_KEY } = env;
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) return null;
  return evolutionMessaging({ baseUrl: EVOLUTION_URL, apiKey: EVOLUTION_API_KEY, instance });
}
