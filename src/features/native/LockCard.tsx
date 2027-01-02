"use client";

import { useEffect, useRef, useState } from "react";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Drawer } from "@/components/ui/Gaveta";
import { Switch } from "@/components/ui/Switch";
import { RowContent } from "@/features/settings/SettingsList";
import { emitLockChanged, LOCK_CHANGED, lockPlugin, notifyConfirmFailed, type LockStatus } from "./lock";
import { useTranslations } from "next-intl";

/** Nomes da Apple não mudam com o idioma. */
const KIND_NAME = { face: "Face ID", touch: "Touch ID" };

const OPTIONS = [
  { key: "open", title: "bloqueio.abrir", hint: "bloqueio.abrirDica" },
  { key: "actions", title: "bloqueio.acoes", hint: "bloqueio.acoesDica" },
] as const;

type Option = (typeof OPTIONS)[number]["key"];

const ROW = "linha-solta";

/** Ajustes > Este aparelho: bloqueio pela confirmação do celular. Só existe no app da loja que traz o plugin. */
export function LockCard() {
  const side = useSheetSide();
  const t = useTranslations("ajustes");
  const [status, setStatus] = useState<LockStatus | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pending, setPending] = useState<Option | null>(null);
  // O próprio pedido do sistema dispara visibilitychange: leitura que cruza com uma troca é descartada.
  const writing = useRef(false);
  const writes = useRef(0);

  useEffect(() => {
    const plugin = lockPlugin();
    if (!plugin) return;
    let alive = true;
    const read = async () => {
      if (document.visibilityState !== "visible" || writing.current) return;
      const at = writes.current;
      const next = await plugin.status().catch(() => null);
      if (!alive || !next || at !== writes.current) return;
      setStatus(next);
      if (!next.available) setSheetOpen(false);
    };
    void read();
    document.addEventListener("visibilitychange", read);
    // O convite (LockInvite) pode ligar com esta tela aberta
    window.addEventListener(LOCK_CHANGED, read);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener(LOCK_CHANGED, read);
    };
  }, []);

  if (!status) return null;

  async function change(key: Option, value: boolean) {
    const plugin = lockPlugin();
    if (!plugin || !status || writing.current) return;
    const wanted = { open: status.open, actions: status.actions, [key]: value };
    writing.current = true;
    writes.current += 1;
    setPending(key);
    try {
      const { ok } = await plugin.setOptions(wanted);
      if (ok) {
        setStatus((s) => s && { ...s, ...wanted });
        // Ainda em `writing`: o próprio cartão ignora o aviso; o menu relê
        emitLockChanged();
      }
    } catch {
      notifyConfirmFailed();
    } finally {
      writing.current = false;
      setPending(null);
    }
  }

  return (
    <Drawer.Root direction={side} open={sheetOpen} onOpenChange={setSheetOpen}>
      {status.available ? (
        <Drawer.Trigger className={ROW}>
          <RowContent
            grande
            icon="lock"
            tint="lavender"
            title={t("bloqueio.titulo")}
            status={t(status.open || status.actions ? "bloqueio.ligado" : "bloqueio.desligado")}
            todo={status.open || status.actions ? undefined : t("bloqueio.ativar")}
          />
        </Drawer.Trigger>
      ) : (
        <div className={ROW}>
          <RowContent
            grande
            icon="lock"
            tint="gray"
            title={t("bloqueio.titulo")}
            status={t("bloqueio.semSenha")}
            chevron={false}
            wrapStatus
          />
        </div>
      )}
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
            <Drawer.Title className="pt-2 text-center text-xl font-bold">{t("bloqueio.titulo")}</Drawer.Title>
            <Drawer.Description className="pb-4 text-center text-sm font-semibold text-muted">
              {status.kind === "generic" ? t("bloqueio.generico") : KIND_NAME[status.kind]}
            </Drawer.Description>
            <ul className="glass divide-y divide-line rounded-[1.4rem]">
              {OPTIONS.map(({ key, title, hint }) => (
                <li key={key} className="flex min-h-16 items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block font-bold leading-tight">{t(title)}</span>
                    <span className="block text-pretty text-sm font-semibold text-muted">{t(hint)}</span>
                  </span>
                  <Switch
                    checked={status[key]}
                    onChange={(value) => void change(key, value)}
                    label={t(title)}
                    busy={pending === key}
                    disabled={pending !== null}
                  />
                </li>
              ))}
            </ul>
            <p className="text-balance px-3 pt-3 text-center text-xs font-semibold text-muted">
              {t("bloqueio.privacidade")}
            </p>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
