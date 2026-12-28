"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { loadChatClient } from "./actions";
import { ChatSheet } from "./ChatSheet";

/** Evento para abrir a conversa com texto pronto (o aviso "Abriu horário" do sino): a dona edita e envia. */
export const OPEN_CONVERSATION = "ayumi:abrir-conversa";

/** Avisa que a conversa fechou (o sino volta a aparecer). */
export const CONVERSATION_CLOSED = "bubbly:conversa-fechada";
const closed = () => window.dispatchEvent(new Event(CONVERSATION_CLOSED));

export function openConversation(clientId: string, text: string) {
  window.dispatchEvent(new CustomEvent<{ clientId: string; text: string }>(OPEN_CONVERSATION, { detail: { clientId, text } }));
}

/**
 * Abre a conversa com uma cliente por cima de qualquer tela quando o endereço tem `?conversa=<id>`: é para onde
 * levam a notificação no celular e os avisos do sino. Fechar tira o parâmetro sem recarregar a página.
 */
export function ConversationHost() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const id = params.get("conversa");
  const [client, setClient] = useState<{ id: string; name: string; phone: string } | null>(null);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    function onOpen(e: Event) {
      const { clientId, text } = (e as CustomEvent<{ clientId: string; text: string }>).detail;
      setDraft(text);
      const next = new URLSearchParams(window.location.search);
      next.set("conversa", clientId);
      router.push(`${pathname}?${next}`, { scroll: false });
    }
    window.addEventListener(OPEN_CONVERSATION, onOpen);
    return () => window.removeEventListener(OPEN_CONVERSATION, onOpen);
  }, [pathname, router]);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    void loadChatClient(id)
      .catch(() => null)
      .then((res) => {
        if (!alive) return;
        if (res?.ok) setClient({ id, ...res.data });
        else {
          notify.error(res && !res.ok ? res.code : "NETWORK");
          router.replace(pathname, { scroll: false });
          closed();
        }
      });
    return () => {
      alive = false;
    };
  }, [id, pathname, router]);

  if (!client || client.id !== id) return null;
  return (
    <ChatSheet
      // texto novo para a mesma cliente: o campo só lê initialText ao montar
      key={`${client.id}:${draft}`}
      clientId={client.id}
      clientName={client.name}
      phone={client.phone}
      open
      initialText={draft || undefined}
      onOpenChange={(next) => {
        if (next) return;
        setClient(null);
        setDraft("");
        router.replace(pathname, { scroll: false });
        closed();
      }}
    />
  );
}
