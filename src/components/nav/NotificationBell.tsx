import { Suspense } from "react";
import { SinoDaPagina } from "@/features/duet/DaPagina";
import { duetEnabled } from "@/features/duet/flag";
import { loadAvisos } from "@/features/notifications/load";
import { NotificationsSheet } from "@/features/notifications/NotificationsSheet";
import { requireTenant } from "@/lib/tenant";

async function BellWithAvisos() {
  const me = await requireTenant();
  const now = new Date();
  const avisos = await loadAvisos(me, now);
  return duetEnabled(me.userId) ? <SinoDaPagina avisos={avisos} em={now.getTime()} /> : <NotificationsSheet avisos={avisos} />;
}

export function NotificationBell() {
  return (
    <Suspense fallback={<NotificationsSheet avisos={[]} />}>
      <BellWithAvisos />
    </Suspense>
  );
}
