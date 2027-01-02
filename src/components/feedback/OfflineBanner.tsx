"use client";

import { useSyncExternalStore } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { FEEDBACK_MOOD } from "@/components/brand/moods";
import { FaixaVidro } from "@/components/ui/FaixaVidro";
import { useGlass } from "@/features/glass/useGlass";
import { useTranslations } from "next-intl";

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

export function OfflineBanner() {
  const t = useTranslations("ui");
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  const glass = useGlass();
  if (online) return null;
  if (glass) {
    return (
      <FaixaVidro
        vaga="net"
        icon={
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-wait-bg">
            <Mascot mood={FEEDBACK_MOOD.warning} size={30} />
          </span>
        }
      >
        <span className="block">{t("semInternet")}</span>
        <span className="block font-semibold">{t("mostrandoSalvo")}</span>
      </FaixaVidro>
    );
  }
  return (
    <div
      role="status"
      className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-wait-bg px-4 py-2 text-sm font-bold text-wait"
    >
      <Mascot mood={FEEDBACK_MOOD.warning} size={26} />
      {t("semInternetSalvo")}
    </div>
  );
}
