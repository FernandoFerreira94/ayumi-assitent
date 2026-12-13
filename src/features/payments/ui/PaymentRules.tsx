"use client";

import Link from "next/link";
import { useState } from "react";
import { Drawer } from "vaul";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon, IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import type { WalletSettings } from "@/features/wallet/core";
import { cardFeePctText } from "@/features/wallet/rules";
import { WalletSettingsForm, type WalletPart } from "@/features/wallet/WalletSettingsForm";

type Row = { id: WalletPart; title: string; value: string; icon: IconName; tint: Tint; parts: WalletPart[] };

/**
 * Regras do dinheiro do cliente na página Pagamentos, no jeito dos Ajustes do iPhone: uma linha por assunto
 * com o valor atual; tocar abre uma folha com os campos de sempre (mesmo formulário e mesmo salvar).
 */
export function PaymentRules({ settings }: { settings: WalletSettings }) {
  const [open, setOpen] = useState<Row | null>(null);
  const side = useSheetSide();
  const rows: Row[] = [
    {
      id: "deposit",
      title: "Sinal sugerido",
      value: settings.depositPct === 100 ? "Valor todo" : `${settings.depositPct}%`,
      icon: "coins",
      tint: "green",
      parts: ["deposit"],
    },
    {
      id: "pix",
      title: "Chave Pix",
      value: settings.pixKey ? "Cadastrada" : "Sem chave",
      icon: "pix",
      tint: "teal",
      parts: ["pix"],
    },
    {
      id: "fee",
      title: "Taxa do cartão",
      value: settings.cardFeeBps > 0 ? `${cardFeePctText(settings.cardFeeBps)}%` : "Sem taxa",
      icon: "card",
      tint: "blue",
      parts: ["fee"],
    },
    {
      id: "cancel",
      title: "Cancelamento e falta",
      value: settings.cancelNoticeHours === 0 ? "Sempre crédito" : `${settings.cancelNoticeHours} h`,
      icon: "reschedule",
      tint: "orange",
      parts: ["cancel"],
    },
    {
      id: "package",
      title: "Validade dos pacotes",
      value: `${settings.packageValidDays} dias`,
      icon: "ticket",
      tint: "lavender",
      parts: ["package"],
    },
  ];

  return (
    <>
      <ul className="glass divide-y divide-line rounded-[1.75rem] px-4" aria-label="Regras de pagamento">
        {rows.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => setOpen(r)}
              className="flex min-h-15 w-full items-center gap-3 py-3 text-left"
            >
              <IconTile name={r.icon} tint={r.tint} />
              <span className="min-w-0 flex-1 text-[17px] font-bold">{r.title}</span>
              <span className="shrink-0 text-base font-semibold text-muted">{r.value}</span>
              <Icon name="arrowRight" size={16} className="text-muted/60" />
            </button>
          </li>
        ))}
        <li>
          <Link href="/planos" className="flex min-h-15 w-full items-center gap-3 py-3">
            <IconTile name="percent" tint="pink" />
            <span className="min-w-0 flex-1 text-[17px] font-bold">Pacotes e promoções</span>
            <span className="shrink-0 text-base font-semibold text-muted">Planos</span>
            <Icon name="arrowRight" size={16} className="text-muted/60" />
          </Link>
        </li>
      </ul>

      <Drawer.Root open={!!open} onOpenChange={(o) => !o && setOpen(null)} direction={side} repositionInputs={false}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-h-[min(90dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
              "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            {open ? (
              <div className={SHEET_SCROLL}>
                <Drawer.Title className="sr-only">{open.title}</Drawer.Title>
                <Drawer.Description className="sr-only">
                  Vale para os próximos agendamentos.
                </Drawer.Description>
                <WalletSettingsForm settings={settings} only={open.parts} onSaved={() => setOpen(null)} />
              </div>
            ) : null}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}
