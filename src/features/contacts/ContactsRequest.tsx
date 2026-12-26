"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { BringClientsCard } from "./BringClientsCard";
import { ImportSheet } from "./ImportSheet";
import { declineContacts } from "./share-actions";

/** Folha do pedido da dona (`/clientes?trazer=1`): escolher os contatos ou recusar. */
export function ContactsRequest({ salonName }: { salonName: string }) {
  const router = useRouter();
  const side = useSheetSide();
  const [open, setOpen] = useState(true);
  const [picking, setPicking] = useState(false);

  // Sai do endereço com `?trazer=1`: recarregar a tela não reabre a folha
  const leave = () => router.replace("/clientes");

  async function refuse() {
    setOpen(false);
    const res = await declineContacts().catch(() => null);
    if (!res?.ok) return notify.error(res ? res.code : "NETWORK", () => void refuse());
    leave();
  }

  return (
    <>
      <Drawer.Root direction={side} open={open} onOpenChange={setOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-[520px] rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
              "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            <Drawer.Title className="pb-1 text-center text-xl font-bold">{salonName} pediu seus clientes</Drawer.Title>
            <Drawer.Description className="pb-4 text-center text-sm font-semibold text-muted">
              Você escolhe quais contatos levar. Ninguém vê sua agenda do celular inteira.
            </Drawer.Description>
            <div className="min-h-0 overflow-y-auto">
              <BringClientsCard
                mode="request"
                onPick={() => {
                  setOpen(false);
                  setPicking(true);
                }}
                onSkip={() => void refuse()}
              />
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
      <ImportSheet preselect={false} trigger={false} open={picking} onOpenChange={setPicking} onImported={leave} />
    </>
  );
}
