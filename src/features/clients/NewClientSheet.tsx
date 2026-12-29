"use client";

import { useActionState, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { SaveButton } from "@/components/feedback/SaveButton";
import { useSalvo } from "@/components/feedback/useSalvo";
import { notify } from "@/components/feedback/toast";
import type { ActionResult } from "@/lib/errors";
import { maskClientPhone, phoneLabel, toClientE164 } from "@/lib/phone";
import { useDeviceContacts, ContactsDenied, pickDeviceContact } from "@/features/native/device-contacts";
import { createClient } from "./actions";
import { BirthdayField, InstagramField, PhoneField } from "./ContactFields";
import { orOffline } from "@/lib/or-offline";

const input = "min-h-13 w-full rounded-2xl border px-4 text-base font-semibold";

/**
 * "Novo cliente" numa folha; `label` troca o texto do botão (ex.: "Cadastrar cliente" no estado vazio de Planos).
 * Dentro de outra folha (ex.: o agendar) vem controlada de fora: `open`/`onOpenChange`, `nested`, sem botão
 * (`trigger={false}`), e `onCreated` recebe o id da cliente recém-cadastrada.
 */
export function NewClientSheet({
  label = "Novo cliente",
  open: controlledOpen,
  onOpenChange,
  nested = false,
  trigger = true,
  onCreated,
}: {
  label?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  nested?: boolean;
  trigger?: boolean;
  onCreated?: (id: string) => void;
} = {}) {
  const side = useSheetSide();
  const device = useDeviceContacts();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (v: boolean) => {
    if (controlledOpen === undefined) setOwnOpen(v);
    onOpenChange?.(v);
  };
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  /** Muda a cada cadastro salvo: limpa os campos não controlados (Instagram) */
  const [formKey, setFormKey] = useState(0);

  async function fromAgenda() {
    try {
      const c = await pickDeviceContact();
      if (!c) return;
      if (c.name) setName(c.name.slice(0, 80));
      const e164 = toClientE164(c.phone);
      setPhone(e164 ? phoneLabel(e164) : maskClientPhone(c.phone));
    } catch (e) {
      if (e instanceof ContactsDenied) {
        notify.warning("Sem acesso aos contatos", "Libere em Ajustes do celular → Bubbly → Contatos.");
      } else notify.error("UNKNOWN");
    }
  }
  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: ActionResult<{ id: string }> | null, fd: FormData) => {
    const res = await orOffline(createClient(prev, fd));
    if (res.ok) {
      await salvo("Cliente cadastrado");
      setOpen(false);
      setName("");
      setPhone("");
      setFormKey((k) => k + 1);
      onCreated?.(res.data.id);
    } else if (res.code !== "VALIDATION" && res.code !== "PHONE_EXISTS") {
      notify.error(res.code);
    }
    return res;
  }, null);

  const err = state && !state.ok ? state : null;

  return (
    <Root direction={side} repositionInputs={false} open={open} onOpenChange={setOpen}>
      {trigger ? (
        <Botao
          como={Drawer.Trigger}
          className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold"
        >
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="10" cy="8" r="4" />
            <path d="M3 20c1.3-3.6 3.9-5.5 7-5.5 1.3 0 2.5.3 3.5.9M18 14v6M15 17h6" />
          </svg>
          {label}
        </Botao>
      ) : null}
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-w-[520px] rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
            "sheet z-50",
          )}
        >
          <SidePanelClose />
          <Drawer.Title className="pb-1 text-xl font-bold">Novo cliente</Drawer.Title>
          <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
            Só o nome é obrigatório. Sem WhatsApp, o cliente não recebe lembretes.
          </Drawer.Description>
          {device && (
            <Botao
              type="button"
              onClick={() => void fromAgenda()}
              className="btn-glass mb-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold"
            >
              Escolher da agenda do celular
            </Botao>
          )}
          <form action={action} className="grid gap-3">
            <label className="grid gap-1 text-sm font-bold">
              Nome
              <input
                name="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
                placeholder="Ex.: Maria Souza"
                className={input}
                aria-invalid={err?.field === "name"}
              />
              {err?.field === "name" ? (
                <span role="alert" className="text-xs text-primary-text">
                  Informe o nome
                </span>
              ) : null}
            </label>
            <PhoneField phone={phone} setPhone={setPhone} err={err} />
            <InstagramField key={formKey} err={err} />
            <BirthdayField key={formKey} err={err} />
            <SaveButton pendingLabel="Salvando…" glassLabel="Salvar cliente" savedLabel="Cliente salvo" salvar={salvar}>
              Salvar
            </SaveButton>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
