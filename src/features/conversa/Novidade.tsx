"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { CONVERSATION_CLOSED, openConversation } from "@/features/messaging/ConversationHost";
import { AvisoCard, type FolhaDoSino } from "@/features/notifications/AvisoCard";
import type { Desfazer } from "@/features/notifications/Remarcar";
import { slotLabel } from "@/features/notifications/dia";
import { refusePublicBookingAction } from "@/features/public-booking/actions";
import { ApproveSheet } from "@/features/public-booking/ApproveSheet";
import { OPEN_STAGES } from "@/features/waitlist/answer-rules";
import { OfferSheet } from "@/features/waitlist/OfferSheet";
import { formatTime, todayStr } from "@/lib/dates";
import type { ErrorCode } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import type { Guardada } from "./linha";
import { buscarNovidades, fecharNovidade, reabrirNovidade } from "./store";
import { sugestaoDe } from "./sugerir";

/** O que os cartões da conversa dividem: um aberto por vez, o Desfazer de agora e as folhas que eles abrem. */
export function useNovidades(novidades: Guardada[]) {
  const router = useRouter();
  const [aberta, setAberta] = useState<string | null>(null);
  const [desfaz, setDesfaz] = useState<ReadonlyMap<string, Desfazer>>(new Map());
  const [versao, setVersao] = useState(0);
  const [erro, setErro] = useState<{ chave: string; code: ErrorCode } | null>(null);
  const [folha, setFolha] = useState<{ tipo: "aprovar" | "oferecer"; chave: string } | null>(null);
  const [folhaAberta, setFolhaAberta] = useState(false);
  const alvo = folha ? novidades.find((n) => n.chave === folha.chave) : undefined;

  /** Voltou de uma folha: o cartão busca os dados de novo e a lista também. */
  const voltou = useCallback(() => {
    setVersao((v) => v + 1);
    void buscarNovidades();
  }, []);
  useEffect(() => {
    window.addEventListener(CONVERSATION_CLOSED, voltou);
    return () => window.removeEventListener(CONVERSATION_CLOSED, voltou);
  }, [voltou]);

  const resolver = (n: Guardada, texto: string, volta?: Desfazer) => {
    if (volta) setDesfaz((d) => new Map(d).set(n.chave, volta));
    fecharNovidade(n, texto);
  };
  const abrir = (n: Guardada, tipo: FolhaDoSino) => {
    const { aviso } = n;
    if (tipo === "aprovar" || tipo === "oferecer") {
      setFolha({ tipo, chave: n.chave });
      setFolhaAberta(true);
    } else if (tipo === "whatsapp" && aviso.client) openConversation(aviso.client.id, "");
    else if (tipo === "agendar" && aviso.waitlist) {
      const { clientId, date, time, serviceIds, entryId } = aviso.waitlist;
      openNewAppointment({ clientId, date, time, serviceIds, waitlistEntryId: entryId });
    } else router.push(aviso.href);
  };
  const recusar = async (n: Guardada) => {
    setErro(null);
    const res = await orOffline(refusePublicBookingAction(n.aviso.approval!.appointmentId));
    if (!res.ok) return setErro({ chave: n.chave, code: res.code });
    resolver(n, "Pedido recusado, horário livre");
    router.refresh();
  };
  const mudaFolha = (on: boolean) => {
    setFolhaAberta(on);
    if (!on) voltou();
  };

  const cartao = (n: Guardada) => (
    <AvisoCard
      aviso={n.aviso}
      open={aberta === n.chave}
      resolved={n.fim ? { aviso: n.aviso, texto: n.fim, desfaz: n.sozinha ? undefined : desfaz.get(n.chave), index: 0 } : undefined}
      versao={versao}
      erro={erro?.chave === n.chave ? erro.code : null}
      onToggle={() => setAberta((c) => (c === n.chave ? null : n.chave))}
      onRead={() => fecharNovidade(n, "Já visto")}
      onFolha={(tipo) => abrir(n, tipo)}
      onPausar={(on) => (on ? undefined : voltou())}
      onResolved={(texto, volta) => resolver(n, texto, volta)}
      onUndone={() => {
        setDesfaz((d) => new Map([...d].filter(([k]) => k !== n.chave)));
        reabrirNovidade(n);
      }}
      sugestao={(detalhe) => sugestaoDe(n.aviso, detalhe, new Date())}
    />
  );

  const vaga = folha?.tipo === "oferecer" ? alvo?.aviso.waitlist : undefined;
  const folhas = (
    <>
      {vaga ? (
        <OfferSheet
          key={`${folha!.chave}|${vaga.offer?.stage ?? ""}|${vaga.offer?.at ?? ""}`}
          open={folhaAberta}
          onOpenChange={mudaFolha}
          entries={vaga.entries}
          date={vaga.date}
          time={vaga.time}
          offer={vaga.offer && OPEN_STAGES.includes(vaga.offer.stage) ? vaga.offer : null}
          onSent={() => void buscarNovidades()}
          onOpenWhatsApp={(e) => {
            setFolhaAberta(false);
            if (e.clientId) openConversation(e.clientId, e.chatText ?? "");
          }}
        />
      ) : null}
      {folha?.tipo === "aprovar" ? (
        <ApproveSheet
          appointmentId={alvo?.aviso.approval?.appointmentId ?? null}
          open={folhaAberta}
          onOpenChange={mudaFolha}
          onApproved={(avisou) => {
            if (alvo) resolver(alvo, avisou ? "Pedido aprovado" : "Pedido aprovado, o cliente não recebeu mensagem");
            router.refresh();
          }}
          onRefuse={() => alvo && void recusar(alvo)}
        />
      ) : null}
    </>
  );
  return { cartao, folhas };
}

/** Uma novidade na conversa: quando foi e o cartão que abre com os dados, a sugestão e as ações. */
export function Novidade({ n, children }: { n: Guardada; children: React.ReactNode }) {
  const quando = new Date(n.em);
  const rotulo = slotLabel(todayStr(quando), formatTime(quando), new Date());
  return (
    <div className="conv-m conv-nov conv-ent" data-cartao="">
      <time dateTime={n.em}>{rotulo.charAt(0).toUpperCase() + rotulo.slice(1)}</time>
      <ul>{children}</ul>
    </div>
  );
}
