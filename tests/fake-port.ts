import { assertNoticeVars, type Notice } from "@/features/messaging/notice";
import type { MessagingPort } from "@/features/messaging/port";

/**
 * Porta falsa dos testes: `sendNotice` cai no `sendText` com o texto pronto, como a Evolution, e guarda o aviso em
 * `notices` (com as variáveis conferidas contra TEMPLATE_VARS). Mantém o tipo do que se passou (inclusive `vi.fn`).
 */
export function fakePort<T extends Pick<MessagingPort, "sendText">>(
  port: T,
): T & Pick<MessagingPort, "sendNotice"> & { notices: Notice[] } {
  const notices: Notice[] = [];
  return {
    ...port,
    notices,
    sendNotice: (to, notice) => {
      assertNoticeVars(notice);
      notices.push(notice);
      return port.sendText(to, notice.text);
    },
  };
}
