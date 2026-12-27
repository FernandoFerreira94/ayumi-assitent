"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { GlassFill, useSurfaceGlass } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { confirmIdentity } from "@/features/native/lock";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";
import { reservedInfo, type ReservedInfo } from "./actions";
import { NotifyAsk } from "./NotifyAsk";
import { reservedFacts } from "./reserved-facts";

type Loaded = { id: string; state: "ok"; info: ReservedInfo } | { id: string; state: "gone" | "error" };

/**
 * "Horário reservado para {nome}": o horário só não cabe por causa de uma reserva (sinal pedido e ainda não pago).
 * A dona mantém a reserva ou cancela e usa o horário (com a pergunta "Avisar no WhatsApp?" quando a cliente tem
 * telefone). Fechar sem escolher = manter: nada é cancelado sem um toque explícito. `nested` quando abre por cima
 * de outra folha (agendar, editar).
 */
export function ReservedAsk({
  reservedId,
  open,
  nested = false,
  onKeep,
  onReplace,
}: {
  reservedId: string;
  open: boolean;
  nested?: boolean;
  onKeep: () => void;
  onReplace: (notify: boolean) => void;
}) {
  const side = useSheetSide();
  // Pergunta curta: no celular a folha fica solta das bordas, em vidro. No computador segue no painel ao lado
  const glass = useSurfaceGlass() && side !== "right";
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  // As duas saídas que cancelam a reserva passam por aqui: quem abre esta folha não pede de novo
  async function replace(notify: boolean) {
    if (await confirmIdentity("Cancelar a reserva")) onReplace(notify);
  }
  // Sempre por cima das folhas de agendar/editar (z-50), com ou sem Drawer pai
  return (
    <Root direction={side} repositionInputs={false} open={open} onOpenChange={(o) => !o && onKeep()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content
          data-glass-host={glass ? "" : undefined}
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-w-[520px] rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
            glass ? "folha-solta z-60" : "sheet z-60",
          )}
        >
          {glass ? <GlassFill kind="clear" parado /> : null}
          {glass ? (
            <button type="button" aria-label="Fechar" onClick={onKeep} className="folha-solta-x">
              <Icon name="close" size={18} />
            </button>
          ) : (
            <SidePanelClose />
          )}
          {/* Monta só aberta: cada abertura começa no passo 1 e busca os dados de novo */}
          {open ? <Body reservedId={reservedId} onKeep={onKeep} onReplace={(notify) => void replace(notify)} /> : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}

function Body({
  reservedId,
  onKeep,
  onReplace,
}: {
  reservedId: string;
  onKeep: () => void;
  onReplace: (notify: boolean) => void;
}) {
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<(Loaded & { retry: number }) | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let alive = true;
    const done = (l: Loaded) => alive && setLoaded({ ...l, retry });
    reservedInfo(reservedId)
      .then((r) =>
        done(r.ok ? { id: reservedId, state: "ok", info: r.data } : { id: reservedId, state: r.code === "NOT_FOUND" ? "gone" : "error" }),
      )
      .catch(() => done({ id: reservedId, state: "error" }));
    return () => {
      alive = false;
    };
  }, [reservedId, retry]);

  const current = loaded && loaded.id === reservedId && loaded.retry === retry ? loaded : null;
  const btn = "flex min-h-13 items-center justify-center gap-2 rounded-full px-5 text-base font-bold";

  if (!current) {
    return (
      <>
        <Drawer.Title className="sr-only">Horário reservado</Drawer.Title>
        <Drawer.Description className="sr-only">Carregando a reserva</Drawer.Description>
        <LoadingRegion label="Carregando a reserva">
          <div className="grid gap-3 pt-2">
            <Skeleton className="h-7 w-3/4 rounded-xl" />
            <Skeleton className="h-5 w-full rounded-xl" />
            <Skeleton className="h-13 w-full rounded-full" />
            <Skeleton className="h-13 w-full rounded-full" />
          </div>
        </LoadingRegion>
      </>
    );
  }

  if (current.state !== "ok") {
    const gone = current.state === "gone";
    return (
      <>
        <Drawer.Title className="pb-1 text-xl font-bold">{gone ? "Essa reserva mudou" : "Não deu para ver a reserva"}</Drawer.Title>
        <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
          {gone
            ? "Ela já foi paga, cancelada ou passou. Volte e confira os horários."
            : "Tente de novo em instantes."}
        </Drawer.Description>
        <div className="grid gap-2">
          {gone ? null : (
            <Botao type="button" onClick={() => setRetry((n) => n + 1)} className={`${btn} btn-tint`}>
              Tentar de novo
            </Botao>
          )}
          <Botao type="button" onClick={onKeep} className={`${btn} ${gone ? "btn-tint" : "btn-glass"}`}>
            Voltar
          </Botao>
        </div>
      </>
    );
  }

  const { info } = current;
  const facts = reservedFacts(info, new Date());

  if (asking) {
    return (
      <>
        <Drawer.Title className="sr-only">{facts.title}</Drawer.Title>
        <Drawer.Description className="sr-only">Avisar {info.client} do cancelamento</Drawer.Description>
        <NotifyAsk
          title={`Avisar ${info.client} no WhatsApp?`}
          text="Se marcar, ele recebe a mensagem de que o horário foi cancelado."
          confirmLabel="Cancelar reserva e agendar"
          danger
          onConfirm={onReplace}
          onBack={() => setAsking(false)}
        />
      </>
    );
  }

  return (
    <>
      <Drawer.Title className="pb-1 text-xl font-bold">{facts.title}</Drawer.Title>
      <Drawer.Description className="grid gap-0.5 pb-4 text-sm font-semibold text-muted">
        <span>{facts.when}</span>
        <span className="flex items-center gap-1.5 text-wait">
          <Icon name="clock" size={14} />
          {facts.pay}
        </span>
      </Drawer.Description>
      <div className="grid gap-2">
        <Botao type="button" autoFocus onClick={onKeep} className={`${btn} btn-tint`}>
          Manter a reserva
        </Botao>
        <button
          type="button"
          // Sem telefone ou com SAIR não há o que avisar: cancela direto
          onClick={() => (info.hasPhone ? setAsking(true) : onReplace(false))}
          className={`${btn} border border-fail text-fail`}
        >
          Cancelar reserva e agendar
        </button>
      </div>
    </>
  );
}
