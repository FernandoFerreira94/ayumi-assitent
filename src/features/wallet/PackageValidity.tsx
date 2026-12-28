"use client";

import { useState } from "react";
import { Icon, IconTile } from "@/components/ui/Icon";
import { WalletSheet } from "@/features/payments/ui/WalletSheet";
import type { WalletSettings } from "./core";

/** Validade padrão dos pacotes: regra de pacote, por isso mora em Pacotes. Mesmo formulário de Pagamentos. */
export function PackageValidity({ settings }: { settings: WalletSettings }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button data-ajuda="validade-pacotes" type="button" onClick={() => setOpen(true)} className="glass flex min-h-15 w-full items-center gap-3 rounded-[1.75rem] px-4 py-3 text-left">
        <IconTile name="ticket" tint="lavender" />
        <span className="min-w-0 flex-1 text-[17px] font-bold">Validade dos pacotes</span>
        <span className="shrink-0 text-base font-semibold text-muted">{settings.packageValidDays} dias</span>
        <Icon name="arrowRight" size={16} className="text-muted/60" />
      </button>
      <WalletSheet settings={settings} open={open ? { title: "Validade dos pacotes", parts: ["package"] } : null} onClose={() => setOpen(false)} />
    </>
  );
}
