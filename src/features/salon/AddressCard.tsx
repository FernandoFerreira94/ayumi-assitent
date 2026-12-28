"use client";

import { useActionState, useState } from "react";
import { useSalvo } from "@/components/feedback/useSalvo";
import { Botao } from "@/components/ui/Botao";
import { SaveButton } from "@/components/feedback/SaveButton";
import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, SHEET_SCROLL, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { notify } from "@/components/feedback/toast";
import { Icon, TileTitle } from "@/components/ui/Icon";
import type { ActionResult } from "@/lib/errors";
import { formatAddress, mapsUrl, type StudioAddress } from "./address";
import { saveAddress } from "./address-actions";
import { AddressFields } from "./AddressFields";
import { orOffline } from "@/lib/or-offline";

/**
 * Endereço do estabelecimento (Ajustes > Estabelecimento): cartão com o endereço salvo e o sheet de edição.
 * Vai no convite que a cliente salva na agenda, no evento do Google e nas mensagens ({endereco} e {mapa}).
 */
export function AddressCard({ initial }: { initial: StudioAddress }) {
  const side = useSheetSide();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(initial);
  const [f, setF] = useState(initial);
  const line = formatAddress(saved);

  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await orOffline(saveAddress(prev, fd));
    if (res.ok) {
      await salvo("Endereço salvo");
      setSaved(f);
      setOpen(false);
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const err = state && !state.ok && state.code === "VALIDATION" ? state.field : undefined;

  function openSheet(v: boolean) {
    if (v) setF(saved);
    setOpen(v);
  }

  return (
    <div className="glass grid gap-4 rounded-[1.75rem] px-5 py-4">
      <div className="grid gap-1">
        <TileTitle as="h2" icon="map" tint="pink">
          Endereço do estabelecimento
        </TileTitle>
        <p className="text-sm font-semibold text-muted">
          Vai no horário que o cliente salva na própria agenda (iPhone e Google) e pode entrar nas mensagens do WhatsApp
          com {"{endereco}"} e {"{mapa}"}.
        </p>
      </div>

      {line ? (
        <div className="grid gap-2 rounded-2xl bg-soft px-4 py-3">
          <p className="text-base font-bold leading-6">{line}</p>
          <a
            href={mapsUrl(line)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary-text"
          >
            <Icon name="external" size={16} />
            Ver no mapa
          </a>
        </div>
      ) : (
        <p className="rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait">
          Nenhum endereço cadastrado ainda. Sem ele, o cliente não vê onde fica o estabelecimento no convite.
        </p>
      )}

      <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={openSheet}>
        <Botao
          como={Drawer.Trigger}
          className="btn-tint inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-base font-bold"
        >
          {line ? "Editar endereço" : "Cadastrar endereço"}
        </Botao>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] max-w-[520px] flex-col rounded-t-3xl pt-4 outline-none",
              "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            <div className="px-5 md:px-0">
              <Drawer.Title className="pb-1 text-xl font-bold">Endereço do estabelecimento</Drawer.Title>
              <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
                Digite o CEP que o resto vem sozinho. Depois é só pôr o número.
              </Drawer.Description>
            </div>
            <form action={action} className={SHEET_SCROLL} noValidate>
              <div className="grid gap-3">
                <AddressFields value={f} onChange={setF} error={err} />
                <SaveButton pendingLabel="Salvando…" savedLabel="Endereço salvo" salvar={salvar}>
                  Salvar endereço
                </SaveButton>
              </div>
            </form>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
}
