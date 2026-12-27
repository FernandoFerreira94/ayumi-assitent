"use client";

import { useEffect, useRef, useState } from "react";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Drawer } from "@/components/ui/Gaveta";
import { Switch } from "@/components/ui/Switch";
import { RowContent } from "@/features/settings/SettingsList";
import { emitLockChanged, LOCK_CHANGED, lockPlugin, notifyConfirmFailed, type LockStatus } from "./lock";

const KIND_NAME: Record<LockStatus["kind"], string> = {
  face: "Face ID",
  touch: "Touch ID",
  generic: "Digital, rosto ou senha do celular",
};

const OPTIONS = [
  { key: "open", title: "Ao abrir o app", hint: "Pede de novo depois de 5 minutos fora" },
  { key: "actions", title: "Ao cancelar e excluir", hint: "Horários, clientes, serviços e outros" },
] as const;

type Option = (typeof OPTIONS)[number]["key"];

const ROW = "glass flex min-h-16 w-full items-center gap-3 rounded-[1.4rem] px-4 py-3 text-left";

/** Ajustes > Este aparelho: bloqueio pela confirmação do celular. Só existe no app da loja que traz o plugin. */
export function LockCard() {
  const side = useSheetSide();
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
        <Drawer.Trigger className={`${ROW} active:bg-soft`}>
          <RowContent
            icon="lock"
            tint="lavender"
            title="Bloqueio do app"
            status={status.open || status.actions ? "Ligado" : "Desligado"}
            todo={status.open || status.actions ? undefined : "Ativar"}
          />
        </Drawer.Trigger>
      ) : (
        <div className={ROW}>
          <RowContent
            icon="lock"
            tint="gray"
            title="Bloqueio do app"
            status="Crie uma senha no celular para usar"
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
            <Drawer.Title className="pt-2 text-center text-xl font-bold">Bloqueio do app</Drawer.Title>
            <Drawer.Description className="pb-4 text-center text-sm font-semibold text-muted">
              {KIND_NAME[status.kind]}
            </Drawer.Description>
            <ul className="glass divide-y divide-line rounded-[1.4rem]">
              {OPTIONS.map(({ key, title, hint }) => (
                <li key={key} className="flex min-h-16 items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block font-bold leading-tight">{title}</span>
                    <span className="block text-pretty text-sm font-semibold text-muted">{hint}</span>
                  </span>
                  <Switch
                    checked={status[key]}
                    onChange={(value) => void change(key, value)}
                    label={title}
                    busy={pending === key}
                    disabled={pending !== null}
                  />
                </li>
              ))}
            </ul>
            <p className="text-balance px-3 pt-3 text-center text-xs font-semibold text-muted">
              A Bubbly não recebe seu rosto nem sua digital. Quem confirma é o celular.
            </p>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
