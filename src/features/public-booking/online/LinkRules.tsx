"use client";

import { Icon, IconTile, TileTitle } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { Choice } from "../LinkGlass";
import type { OnlineView } from "../online-view";
import type { PublicWindowDays } from "../settings";
import { Cartao } from "./sheets";

/** Quando o horário vale, por quantos dias a agenda abre, serviços e fila. */
export function LinkRules({
  view,
  onNeedsOk,
  onWindow,
  onServices,
  onWaitlist,
}: {
  view: OnlineView;
  onNeedsOk: (needsOk: boolean) => void;
  onWindow: (days: PublicWindowDays) => void;
  onServices: () => void;
  onWaitlist: (on: boolean) => void;
}) {
  const waiting = view.waitlistCount ? ` · ${view.waitlistCount} na fila` : "";
  return (
    <>
      <Cartao label="Regras do link">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <TileTitle icon="check" tint="green" as="h2">
            Quando o cliente marca
          </TileTitle>
          <Choice
            label="Quando o cliente marca"
            value={view.needsOk ? "ok" : "hora"}
            onPick={(v) => (v === "ok") !== view.needsOk && onNeedsOk(v === "ok")}
            options={[
              { value: "hora", label: "Vale na hora" },
              { value: "ok", label: "Eu aprovo" },
            ]}
          />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 pt-2">
          <TileTitle icon="calendar" tint="blue" as="h2">
            Agenda aberta por
          </TileTitle>
          <Choice
            label="Agenda aberta por"
            value={String(view.windowDays)}
            onPick={(v) => Number(v) !== view.windowDays && onWindow(Number(v) as PublicWindowDays)}
            options={["7", "14", "30"].map((d) => ({ value: d, label: `${d} dias` }))}
          />
        </div>
      </Cartao>
      <Cartao label="Mais do link">
        <button type="button" onClick={onServices} className="ao-linha">
          <IconTile name="scissors" tint="pink" />
          <span className="min-w-0 flex-1 text-left font-bold">Serviços no link</span>
          <span className="text-sm font-bold text-primary-text">
            {view.services.filter((s) => s.visible).length} de {view.services.length}
          </span>
          <Icon name="chevronRight" size={16} className="text-muted" />
        </button>
        <div className="ao-linha">
          <IconTile name="hourglass" tint="orange" />
          <span className="min-w-0 flex-1">
            <b className="block">Fila de espera</b>
            <span className="block text-sm font-semibold text-muted">
              {view.waitlistOn ? `Quem espera é avisado se abrir vaga${waiting}` : "Desligada"}
            </span>
          </span>
          <Switch checked={view.waitlistOn} onChange={onWaitlist} label="Fila de espera" />
        </div>
      </Cartao>
    </>
  );
}
