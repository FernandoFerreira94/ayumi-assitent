"use client";

import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { AdminBlock } from "@/features/admin/ui/AdminBlock";
import { parseSupportPhone } from "@/features/support/contact-rules";
import { maskPhone, phoneLabel } from "@/lib/phone";
import { disableOwnerCommands, saveOwnerPhone } from "../admin-actions";

const FIELD = "min-h-12 w-full min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2.5 text-base font-semibold";

const typed = (value: string) => {
  const e164 = parseSupportPhone(value);
  return e164 ? phoneLabel(e164) : maskPhone(value);
};

/** Número que dá comandos à Bubbly pelo WhatsApp de suporte. `current` em E.164; null = desligado. */
export function OwnerPhoneForm({ current }: { current: string | null }) {
  const saved = current ? phoneLabel(current) : "";
  const [phone, setPhone] = useState(saved);
  const [invalid, setInvalid] = useState(false);
  const [noticeFailed, setNoticeFailed] = useState(false);
  const [pending, start] = useTransition();

  function save() {
    start(async () => {
      const res = await saveOwnerPhone({ phone }).catch(() => null);
      setInvalid(!!res && !res.ok && res.field === "phone");
      setNoticeFailed(!!res?.ok && !res.data?.noticeSent);
      if (res?.ok) notify.success("Número salvo", "Já pode dar comandos pelo WhatsApp.");
      else if (!res) notify.error("NETWORK", save);
      else if (res.field !== "phone") notify.error(res.code);
    });
  }

  function disable() {
    start(async () => {
      const res = await disableOwnerCommands().catch(() => null);
      if (res?.ok) {
        setPhone("");
        setNoticeFailed(false);
        notify.success("Comandos desligados", "Ninguém mais comanda pelo WhatsApp.");
      } else if (!res) notify.error("NETWORK", disable);
      else notify.error(res.code);
    });
  }

  return (
    <AdminBlock id="numero-dono" title="Comandos pelo meu WhatsApp" icon="shield" tint="lavender">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="grid gap-2 p-4"
      >
        <label htmlFor="owner-phone" className="text-sm font-bold">
          Seu número
        </label>
        <div className="flex gap-2">
          <input
            id="owner-phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => {
              setPhone(typed(e.target.value));
              setInvalid(false);
            }}
            aria-invalid={invalid}
            aria-describedby="owner-phone-help"
            className={FIELD}
          />
          <Botao
            type="submit"
            disabled={pending || !phone || phone === saved}
            className="btn-tint min-h-12 rounded-2xl px-4 font-bold disabled:opacity-60"
          >
            {pending ? "Salvando…" : "Salvar"}
          </Botao>
        </div>
        {invalid ? (
          <p role="alert" className="text-sm font-bold text-fail">
            Confira o número com DDD.
          </p>
        ) : null}
        {noticeFailed ? (
          <p role="status" className="text-sm font-bold text-wait">
            Número salvo, mas o aviso não chegou a sair. Confira a conexão do WhatsApp.
          </p>
        ) : null}
        <p id="owner-phone-help" className="text-sm font-semibold text-muted">
          Só este número pode me dar comandos. Dias grátis e mensagens sempre pedem o seu sim.
        </p>
        {current ? (
          <Botao
            type="button"
            onClick={disable}
            disabled={pending}
            className="min-h-11 justify-self-start rounded-2xl px-3 font-bold text-fail disabled:opacity-60"
          >
            Desligar
          </Botao>
        ) : null}
      </form>
    </AdminBlock>
  );
}
