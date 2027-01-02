"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Dica } from "@/components/ui/Dica";
import { Botao } from "@/components/ui/Botao";
import { BotaoTopo } from "@/components/ui/GrupoTopo";
import { notify } from "@/components/feedback/toast";
import { Mascot } from "@/components/brand/Mascot";
import { Icon } from "@/components/ui/Icon";
import { AppStoreBadge } from "./AppStoreBadge";
import { PlayBadge } from "./PlayBadge";
import { storeFor } from "./store";
import { useInstall, type InstallState } from "./useInstall";

const NUDGE_KEY = "mimo:install-nudge";

function ShareIcon({ label }: { label: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="inline size-[18px] align-[-3px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label={label}
      role="img"
    >
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M7 11H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1" />
    </svg>
  );
}

/** Passo a passo em sheet; no Android com instalador nativo disponível, oferece "Instalar agora". */
export function InstallSheet({
  install,
  open,
  onOpenChange,
  children,
}: {
  install: InstallState;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: React.ReactNode;
}) {
  const t = useTranslations("login.instalar");
  const tLoja = useTranslations("login.loja");
  const side = useSheetSide();
  const bold = (texto: React.ReactNode) => <b>{texto}</b>;
  const ios = {
    title: t("iosTitulo"),
    steps: [
      t.rich("compartilhar", { icone: () => <ShareIcon label={t("iconeCompartilhar")} /> }),
      t.rich("adicionarTela", { b: bold }),
      t.rich("adicionar", { b: bold }),
    ],
  };
  const { platform, canPrompt, prompt } = install;
  // Celular com loja baixa por ela (só o selo). Computador: não dá para saber qual celular ela usa, então
  // mostra o do iPhone (passos, ou o selo quando o app está na loja) e o selo para Android.
  const store = storeFor(platform);
  const iphoneStore = storeFor("ios") !== null;
  const showSteps = !store && !iphoneStore;
  const guides = showSteps ? [ios] : [];

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={onOpenChange}>
      {children}
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none", "sheet z-50 flex flex-col")}>
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Mascot mood="happy" size={72} className="mx-auto" />
            <Drawer.Title className="pt-2 text-center text-xl font-bold">
              {showSteps ? t("tituloPassos") : tLoja("titulo")}
            </Drawer.Title>
            <Drawer.Description className="pb-4 text-center text-sm font-semibold text-muted">
              {store
                ? t("abreDireto")
                : platform !== "other"
                  ? t("ficaApp")
                  : showSteps
                    ? t("abraNoCelular")
                    : t("baixeLoja")}
            </Drawer.Description>
            <div className="grid gap-4">
              {store === "google" ? <PlayBadge width={240} className="mx-auto" /> : null}
              {store === "apple" ? <AppStoreBadge height={62} className="mx-auto" /> : null}
              {canPrompt && !store ? (
                <Botao
                  acao
                  type="button"
                  onClick={() => {
                    void prompt();
                    onOpenChange?.(false);
                  }}
                  className="flex min-h-12 bg-primary text-on-primary items-center justify-center gap-2 rounded-full px-5 font-bold"
                >
                  <Icon name="download" size={20} />
                  {t("agora")}
                </Botao>
              ) : null}
              {guides.map((g) => (
                <section key={g.title} aria-label={g.title} className="grid gap-2">
                  {platform === "other" ? (
                    <h3 className="px-1 text-sm font-bold uppercase tracking-wide text-muted">{g.title}</h3>
                  ) : null}
                  <ol className="grid gap-2">
                    {g.steps.map((step, i) => (
                      <li
                        key={i}
                        className="glass grid grid-cols-[28px_1fr] items-start gap-3 rounded-2xl px-4 py-3 text-sm font-semibold"
                      >
                        <span
                          className="grid size-7 place-content-center rounded-full bg-soft font-bold text-primary-text"
                          aria-hidden="true"
                        >
                          {i + 1}
                        </span>
                        <span className="pt-1">{step}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
              {platform === "other" && iphoneStore ? (
                <section aria-label={t("noIphone")} className="grid gap-2">
                  <h3 className="px-1 text-sm font-bold uppercase tracking-wide text-muted">{t("noIphone")}</h3>
                  <AppStoreBadge height={59} className="mx-auto" />
                </section>
              ) : null}
              {platform === "other" ? (
                <section aria-label={t("noAndroid")} className="grid gap-2">
                  <h3 className="px-1 text-sm font-bold uppercase tracking-wide text-muted">{t("noAndroid")}</h3>
                  <PlayBadge width={200} className="mx-auto" />
                </section>
              ) : null}
              {showSteps ? (
                <p className="px-1 text-xs font-semibold text-muted">
                  {t("instagram")}
                </p>
              ) : null}
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** Botão que abre o passo a passo para pôr o app na tela de início; some quando o app já está instalado. */
export function InstallGuide({ compact = false }: { compact?: boolean }) {
  const t = useTranslations("login.instalar");
  const install = useInstall();
  if (!install) return null;
  // Com loja não há o que ensinar: é só baixar. Na login (compact) o selo mora no fim da página.
  const store = storeFor(install.platform);
  if (store) {
    if (compact) return null;
    return store === "apple" ? (
      <AppStoreBadge height={62} className="mx-auto block w-fit" />
    ) : (
      <PlayBadge width={240} className="mx-auto block w-fit" />
    );
  }
  const trigger = (
    <InstallSheet install={install}>
      {compact ? (
        <Drawer.Trigger className="mx-auto min-h-11 px-3 text-sm font-bold text-primary-text">
          {t("como")}
        </Drawer.Trigger>
      ) : (
        <Botao como={Drawer.Trigger} className="btn-glass min-h-12 w-full rounded-full px-5 text-sm font-bold">
          {t("como")}
        </Botao>
      )}
    </InstallSheet>
  );
  // Computador nos ajustes: os selos já à vista, acima do botão
  if (compact || install.platform !== "other") return trigger;
  return (
    <div className="grid justify-items-center gap-1">
      <div className="flex flex-wrap items-center justify-center gap-3">
        {storeFor("ios") ? <AppStoreBadge height={45} /> : null}
        <PlayBadge width={150} />
      </div>
      {trigger}
    </div>
  );
}

/**
 * Ícone de download no header (ao lado do sino) enquanto o app não está instalado, e um aviso no topo
 * uma vez por dia convidando a instalar. Tocar em qualquer um abre o passo a passo.
 */
export function InstallHeaderButton() {
  const t = useTranslations("login.instalar");
  const install = useInstall();
  const [open, setOpen] = useState(false);
  const show = install !== null;

  useEffect(() => {
    if (!show) return;
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
    try {
      if (localStorage.getItem(NUDGE_KEY) === today) return;
      localStorage.setItem(NUDGE_KEY, today);
    } catch {
      return; // sem armazenamento não dá para limitar a uma vez por dia: melhor não insistir
    }
    // Espera a tela assentar antes de falar com ela; com a abertura do app no ar, espera ela terminar
    const timer = setTimeout(
      () =>
        notify.invite(t("convite"), t("conviteTexto"), () => setOpen(true)),
      "abertura" in document.documentElement.dataset ? 4200 : 1200,
    );
    return () => clearTimeout(timer);
  }, [show, t]);

  if (!install) return null;
  return (
    <InstallSheet install={install} open={open} onOpenChange={setOpen}>
      <Dica text={t("app")}>
      <BotaoTopo como={Drawer.Trigger}
        aria-label={t("app")}
        data-tour="install"
      >
        <Icon name="download" size={24} />
      </BotaoTopo>
      </Dica>
    </InstallSheet>
  );
}
