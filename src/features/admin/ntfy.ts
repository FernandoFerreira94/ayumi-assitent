// Aviso do dono também pelo ntfy (mesmo tópico dos alertas do Sentry e dos deploys do Railway): chega no
// celular mesmo sem o push do app ligado. NTFY_TOPIC_URL = https://ntfy.sh/<tópico>; ausente = não manda.
// O texto é o mesmo do push (sem nome de salão ou pessoa: o tópico do ntfy.sh é público para quem souber o nome).
import type { PushPayload } from "@/features/push/port";

const APP_URL = "https://app.bubbly.app.br";

/** Manda o aviso para o tópico do ntfy. Devolve false quando não há tópico ou o envio falha; nunca lança. */
export async function sendNtfy(
  payload: PushPayload,
  topicUrl = process.env.NTFY_TOPIC_URL,
  fetchFn: typeof fetch = fetch,
  { tags = "tada", priority }: { tags?: string; priority?: "high" } = {},
): Promise<boolean> {
  if (!topicUrl) return false;
  try {
    const res = await fetchFn(topicUrl, {
      method: "POST",
      body: payload.body,
      headers: {
        Title: payload.title,
        Tags: tags,
        ...(priority ? { Priority: priority } : {}),
        ...(payload.url ? { Click: new URL(payload.url, APP_URL).toString() } : {}),
      },
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
