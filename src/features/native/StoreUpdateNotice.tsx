"use client";

import { useTranslations } from "next-intl";

import { useEffect, useRef, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { Drawer } from "@/components/ui/Gaveta";
import { Mascot } from "@/components/brand/Mascot";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { isNativeShell } from "@/features/install/platform";
import { PLAY_STORE_URL } from "@/features/install/store";
import { isBusy } from "@/lib/update-check";
import { MIN_ANDROID_BUILD, isStoreBuildOutdated } from "./store-version";

const DISMISS_KEY = "bubbly:atualizar-loja";

const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());

/** true se a pessoa já disse "Agora não" hoje. Sem armazenamento, também true: não dá para limitar a uma vez por dia. */
function dismissedToday(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === today();
  } catch {
    return true;
  }
}

/**
 * Só no app Android da loja: se a versão instalada está abaixo de MIN_ANDROID_BUILD, convida a atualizar pela Play Store.
 * Não trava o app (a loja libera a versão aos poucos), aparece no máximo uma vez por dia e espera outra folha fechar.
 */
export function StoreUpdateNotice() {
  const t = useTranslations("ui");
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const side = useSheetSide();

  useEffect(() => {
    if (MIN_ANDROID_BUILD <= 0 || !isNativeShell(navigator.userAgent)) return;
    let cancelled = false;

    async function check() {
      if (openRef.current || dismissedToday()) return;
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.getPlatform() !== "android") return;
      const { App } = await import("@capacitor/app");
      const { build } = await App.getInfo();
      if (cancelled || openRef.current || !isStoreBuildOutdated(build, MIN_ANDROID_BUILD)) return;
      // Outra folha aberta ou digitação em andamento: a próxima volta ao app tenta de novo
      if (isBusy()) return;
      openRef.current = true;
      setOpen(true);
    }

    const onVisible = () => {
      if (document.visibilityState !== "hidden") void check().catch(() => {});
    };
    void check().catch(() => {}); // app sem o plugin ou sem resposta: não incomoda
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  function later() {
    try {
      localStorage.setItem(DISMISS_KEY, today());
    } catch {
      // sem armazenamento a folha nem chega a abrir (dismissedToday); aqui só fecha
    }
    openRef.current = false;
    setOpen(false);
  }

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={(o) => (o ? setOpen(true) : later())}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Mascot mood="happy" size={72} className="mx-auto" />
            <Drawer.Title className="pt-2 text-center text-xl font-bold">{t("app.atualizeTitulo")}</Drawer.Title>
            <Drawer.Description className="pb-4 text-center text-sm font-semibold text-muted">
              {t("app.atualizeTexto")}
            </Drawer.Description>
            <div className="grid gap-2">
              <Botao
                data-ajuda="atualizar-loja"
                como="a"
                acao
                href={PLAY_STORE_URL}
                className="flex min-h-12 items-center justify-center rounded-full bg-primary px-5 font-bold text-on-primary"
              >
                {t("app.atualizar")}
              </Botao>
              <button type="button" onClick={later} className="min-h-11 px-4 text-sm font-bold text-muted">
                {t("app.agoraNao")}
              </button>
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
