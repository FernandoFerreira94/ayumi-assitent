import { notify } from "@/components/feedback/toast";
import { rescheduleNoticeToast, type RescheduleNoticeResult } from "@/features/messaging/reschedule-result";

/** Mostra à dona se o aviso de remarcação saiu ou por que não saiu (nada quando não há o que dizer). */
export function showRescheduleNotice(result: RescheduleNoticeResult | null | undefined, clientName: string) {
  const t = rescheduleNoticeToast(result, clientName);
  if (t) notify[t.kind](t.title, t.description);
}
