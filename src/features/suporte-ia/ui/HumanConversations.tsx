"use client";

import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { AdminBlock, adminRow, adminRows } from "@/features/admin/ui/AdminBlock";
import { phoneLabel } from "@/lib/phone";
import { releaseHumanConversation } from "../admin-actions";
import type { HumanConversation } from "../human-conversations";

const until = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** Conversas em que a Bubbly está calada; o telefone aparece porque esta tela é só do dono. */
export function HumanConversations({ items }: { items: HumanConversation[] }) {
  // Guarda o prazo junto: se o dono assumir de novo, o prazo muda e a conversa volta a aparecer
  const [released, setReleased] = useState<HumanConversation[]>([]);
  const [pending, start] = useTransition();
  const visible = items.filter((i) => !released.some((r) => r.phone === i.phone && r.humanUntil === i.humanUntil));
  if (visible.length === 0) return null;

  function release(item: HumanConversation) {
    start(async () => {
      const res = await releaseHumanConversation(item.phone).catch(() => null);
      if (!res || !res.ok) {
        notify.error(res ? res.code : "NETWORK", () => release(item));
        return;
      }
      setReleased((r) => [...r, item]);
      notify.success("A Bubbly voltou a responder esta conversa");
    });
  }

  return (
    <AdminBlock id="conversas" title="Conversas com você" icon="user" tint="orange">
      <p className="border-b border-line px-4 py-3 text-sm font-semibold text-muted">
        A Bubbly não responde estas conversas até o horário indicado.
      </p>
      <ul className={adminRows}>
        {visible.map((c) => (
          <li key={c.phone} className={`grid gap-2 ${adminRow}`}>
            <p className="font-bold">{phoneLabel(c.phone)}</p>
            <p className="text-sm font-semibold text-muted">Bubbly calada até {until.format(new Date(c.humanUntil))}</p>
            <div className="flex flex-wrap gap-2">
              <a
                href={`https://wa.me/${c.phone.replace(/\D/g, "")}`}
                target="_blank"
                rel="noreferrer"
                className="btn-tint inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold"
              >
                Abrir no WhatsApp
              </a>
              <button
                type="button"
                className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-60"
                onClick={() => release(c)}
                disabled={pending}
                aria-busy={pending}
              >
                Devolver para a Bubbly
              </button>
            </div>
          </li>
        ))}
      </ul>
    </AdminBlock>
  );
}
