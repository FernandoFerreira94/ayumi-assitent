"use client";

import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod } from "./payment";

/** Peças de tela que o agendar (passos) e a folha de pagamento do pacote usam em comum. */

export const chip =
  "escolha inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-bold transition-colors aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary disabled:opacity-50";

export function OptionSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  const side = useSheetSide();
  return (
    <Drawer.NestedRoot direction={side} open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[86dvh] max-w-[520px] rounded-t-3xl outline-none",
            "sheet z-60 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 md:px-0">
            <Drawer.Title className="text-xl font-bold">{title}</Drawer.Title>
            <Drawer.Description className="pb-3 text-sm font-semibold text-muted">{description}</Drawer.Description>
            {children}
          </div>
          <div className="px-5 pt-3 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0 md:pb-0">{footer}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.NestedRoot>
  );
}

export function MethodChips({
  value,
  onChange,
}: {
  value: PaymentMethod | null;
  onChange: (m: PaymentMethod | null) => void;
}) {
  return (
    <div className="grid gap-1">
      <p className="text-xs font-bold text-muted">Forma (opcional)</p>
      <div className="flex gap-2" role="group" aria-label="Forma de pagamento">
        {PAYMENT_METHODS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={value === m}
            onClick={() => onChange(value === m ? null : m)}
            className={`${chip} flex-1`}
          >
            {METHOD_LABEL[m]}
          </button>
        ))}
      </div>
    </div>
  );
}
