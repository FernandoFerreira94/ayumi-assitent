"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Drawer } from "@/components/ui/Gaveta";
import { Icon, IconTile } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { markTeamRulesSeen, saveFeatures } from "@/features/salon/actions";
import type { Features } from "@/features/salon/features";
import { PayrollPeriodRow } from "@/features/salon/PayrollPeriodRow";
import { orOffline } from "@/lib/or-offline";
import { teamRulesSummary } from "./team-rules";

type FlagKey = "commissionEnabled" | "professionalSeesAllClients";

const TOGGLES: { key: FlagKey; title: string; sub: string; on: string; off: string }[] = [
  {
    key: "commissionEnabled",
    title: "Comissão automática",
    sub: "Calcula o que pagar ou receber de cada profissional",
    on: "Comissão automática ligada",
    off: "Comissão automática desligada",
  },
  {
    key: "professionalSeesAllClients",
    title: "Profissional vê todos os clientes",
    sub: "Desligado: cada um vê só os que atendeu ou cadastrou",
    on: "Cada profissional vê todos os clientes",
    off: "Cada profissional vê só os próprios clientes",
  },
];

/** Equipe > "Regras da equipe": o que vale para todos. `initialOpen` vem de `?regras=1` (links antigos de Recursos). */
export function TeamRules({ features, initialOpen }: { features: Features; initialOpen: boolean }) {
  const router = useRouter();
  const side = useSheetSide();
  const [open, setOpen] = useState(initialOpen);
  const [flags, setFlags] = useState(features);
  const [busy, setBusy] = useState<FlagKey | null>(null);
  const seen = useRef(false);

  useEffect(() => {
    if (!open || seen.current) return;
    seen.current = true;
    void markTeamRulesSeen().catch(() => null);
  }, [open]);

  function change(next: boolean) {
    setOpen(next);
    // Recarregar depois de fechar não pode reabrir a folha
    if (!next && initialOpen) router.replace("/equipe", { scroll: false });
  }

  async function flip(t: (typeof TOGGLES)[number], next: boolean) {
    setFlags((s) => ({ ...s, [t.key]: next }));
    setBusy(t.key);
    const res = await orOffline(saveFeatures({ [t.key]: next }));
    setBusy(null);
    if (!res.ok) {
      setFlags((s) => ({ ...s, [t.key]: !next }));
      return notify.error(res.code);
    }
    notify.success(next ? t.on : t.off);
  }

  return (
    <>
      <button
        data-ajuda="regras-equipe"
        type="button"
        onClick={() => change(true)}
        className="glass mt-4 flex min-h-16 w-full items-center gap-3 rounded-[1.75rem] px-4 py-3 text-left"
      >
        <IconTile name="users" tint="lavender" />
        <span className="min-w-0 flex-1">
          <b className="block">Regras da equipe</b>
          <span className="block text-sm font-semibold text-muted">
            {teamRulesSummary({ ...features, commissionEnabled: flags.commissionEnabled })}
          </span>
        </span>
        <Icon name="arrowRight" size={18} className="text-muted" />
      </button>
      <Drawer.Root direction={side} open={open} repositionInputs={false} onOpenChange={change}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-w-[520px] rounded-t-3xl pt-4 outline-none",
              "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            <div className="px-5 md:px-0">
              <Drawer.Title className="pr-12 text-xl font-bold">Regras da equipe</Drawer.Title>
              <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
                Vale para todos os profissionais. Cada mudança é salva na hora.
              </Drawer.Description>
            </div>
            <div className={SHEET_SCROLL}>
              <ul className="mb-4 overflow-hidden rounded-2xl border-[1.5px] border-line bg-surface">
                {TOGGLES.map((t) => (
                  <li key={t.key} className="flex min-h-16 items-center gap-3 border-t border-line px-4 py-3 first:border-t-0">
                    <span className="min-w-0 flex-1">
                      <b className="block">{t.title}</b>
                      <span className="block text-sm font-semibold text-muted">{t.sub}</span>
                    </span>
                    <Switch checked={flags[t.key]} label={t.title} busy={busy === t.key} onChange={(v) => flip(t, v)} />
                  </li>
                ))}
                {flags.commissionEnabled ? <PayrollPeriodRow kind={features.payrollPeriod} /> : null}
              </ul>
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}
