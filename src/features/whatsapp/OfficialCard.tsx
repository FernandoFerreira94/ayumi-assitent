"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { TileTitle } from "@/components/ui/Icon";
import { Botao } from "@/components/ui/Botao";
import { useNativeShell } from "@/features/install/useNativeShell";
import { messageFor } from "@/lib/errors";
import { ConnectSheet } from "./ConnectSheet";
import { NoticesSheet } from "./NoticesSheet";
import { Sheet } from "./Sheet";
import type { SignupResult } from "./embedded-signup";
import { connectOfficial, disconnectOfficial } from "./meta-actions";
import type { OfficialView } from "./official";
import { orOffline } from "@/lib/or-offline";

const STOPPED =
  "O Bubbly não envia nada até ter saldo. As mensagens das clientes continuam chegando, e você pode responder pelo app do WhatsApp no celular.";
const NOT_FINISHED = "A janela da Meta foi fechada antes do fim. Nada mudou no seu WhatsApp.";
const BOX = "glass grid gap-3 rounded-[1.75rem] px-5 py-4";
const PRIMARY = "btn-tint flex min-h-13 items-center justify-center rounded-full px-5 font-bold disabled:opacity-60";
const SECONDARY = "btn-glass min-h-11 rounded-full px-4 font-bold disabled:opacity-60";
const LINK = "min-h-11 rounded-full px-4 font-bold text-primary-text";
const DANGER = "min-h-11 rounded-full px-4 font-bold text-fail";
// Navegação completa de propósito: só este documento tem a política que libera o SDK da Meta
const CONNECT_URL = "/ajustes/whatsapp?conectar=1";

/** WhatsApp oficial (Meta) em Ajustes: conectar, acompanhar os avisos e desconectar (telas 1 a 7). */
export function OfficialCard({
  view,
  autoOpen,
  stopped,
}: {
  view: OfficialView;
  autoOpen?: boolean;
  /** Saldo de mensagens zerado: nada sai até ela ter saldo */
  stopped?: boolean;
}) {
  const router = useRouter();
  const native = useNativeShell();
  const [sheet, setSheet] = useState<"connect" | "notices" | "disconnect" | null>(autoOpen ? "connect" : null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o endereço só existe no navegador
    if (new URLSearchParams(window.location.search).has("conectar")) setSheet("connect");
  }, []);

  const clearAddress = () => window.history.replaceState(null, "", window.location.pathname);

  const finishSignup = (result: SignupResult | null) => {
    if (!result) {
      setSheet(null);
      setFailure(NOT_FINISHED);
      return;
    }
    start(async () => {
      const r = await orOffline(connectOfficial(result));
      setSheet(null);
      clearAddress();
      setFailure(r.ok ? null : messageFor(r.code));
      if (r.ok) router.refresh();
    });
  };

  const disconnect = () =>
    start(async () => {
      const r = await orOffline(disconnectOfficial());
      setSheet(null);
      setFailure(r.ok ? null : messageFor(r.code));
      if (r.ok) router.refresh();
    });

  const title = (
    <TileTitle icon="chat" tint="green">
      WhatsApp do estabelecimento
    </TileTitle>
  );
  const who = (badge: string, tone: string) => (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="font-bold">{view.phone}</p>
        {view.name ? <p className="text-muted">{view.name}</p> : null}
      </div>
      <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-bold ${tone}`}>{badge}</span>
    </div>
  );
  const connect = (label: string) =>
    native ? (
      <p className="font-semibold">Para conectar, abra o Bubbly no navegador do celular ou no computador.</p>
    ) : !view.signup ? (
      <p className="font-semibold text-muted">Indisponível no momento. Tente de novo em instantes.</p>
    ) : (
      <Botao como="a" href={CONNECT_URL} className={PRIMARY}>
        {label}
      </Botao>
    );
  const retry = failure ? (
    <div className="grid gap-2" role="alert">
      <p className="font-bold">{failure === NOT_FINISHED ? "Conexão não terminou" : "Não deu certo"}</p>
      <p className="text-muted">{failure}</p>
      {view.signup && !native ? (
        <Botao type="button" className={SECONDARY} onClick={() => setSheet("connect")}>
          Tentar de novo
        </Botao>
      ) : null}
    </div>
  ) : null;

  let card;
  if (view.status === "off")
    card = (
      <>
        <p className="font-bold">Não conectado</p>
        <p className="text-muted">Lembretes e confirmações de toda a equipe saem do mesmo número.</p>
        <div>
          <p className="font-bold">Tenha em mãos</p>
          <ul className="list-disc pl-5 text-muted">
            <li>
              O celular com o <strong>WhatsApp Business</strong> do estabelecimento, atualizado
            </li>
            <li>Uma conta do Facebook</li>
          </ul>
        </div>
        {retry ?? connect("Conectar WhatsApp")}
      </>
    );
  else if (view.status === "down")
    card = (
      <>
        {/* "Parado" e "conexão não terminou" nunca aparecem juntos */}
        {retry ?? (
          <>
            {who("Parado", "bg-soft text-fail")}
            <p className="font-bold">Os avisos pararam de sair</p>
            <p className="text-muted">
              {view.downReason === "inactive"
                ? "O WhatsApp ficou muitos dias sem uso no celular e a Meta desconectou o número."
                : "O número foi desconectado da Meta."}
            </p>
            {connect("Conectar de novo")}
          </>
        )}
      </>
    );
  else {
    const rejected = view.notices.some((n) => n.state === "rejected");
    card = (
      <>
        {who("Conectado", "bg-ok-bg text-ok")}
        {stopped ? <p className="text-muted">{STOPPED}</p> : null}
        {view.pending && !stopped ? (
          <div>
            <p className="font-bold">A Meta está analisando seus avisos</p>
            <p className="text-muted">
              {view.approved} de {view.total} aprovados. Cada aviso começa a sair quando for aprovado. Não precisa esperar
              aqui.
            </p>
          </div>
        ) : (
          <dl className="grid gap-1">
            {stopped ? null : (
              <div className="flex justify-between">
                <dt className="text-muted">Avisos aprovados</dt>
                <dd className="font-bold tabular-nums">
                  {view.approved} de {view.total}
                </dd>
              </div>
            )}
            {view.quality ? (
              <div className="flex justify-between">
                <dt className="text-muted">Saúde do número</dt>
                <dd className="font-bold">{view.quality}</dd>
              </div>
            ) : null}
          </dl>
        )}
        {view.pending || rejected ? (
          <button type="button" className={LINK} onClick={() => setSheet("notices")}>
            Ver avisos
          </button>
        ) : null}
        {view.pending ? null : (
          <p className="text-muted">Abra o WhatsApp no celular toda semana para o número não desconectar.</p>
        )}
        {retry}
        <button data-ajuda="desconectar-whatsapp" type="button" className={DANGER} onClick={() => setSheet("disconnect")}>
          Desconectar
        </button>
      </>
    );
  }

  return (
    <div className={BOX}>
      {title}
      {card}
      {view.signup && !native ? (
        <ConnectSheet
          open={sheet === "connect"}
          signup={view.signup}
          busy={pending}
          onClose={() => setSheet(null)}
          onSignup={finishSignup}
        />
      ) : null}
      <NoticesSheet open={sheet === "notices"} notices={view.notices} onClose={() => setSheet(null)} />
      <Sheet
        open={sheet === "disconnect"}
        title="Desconectar o WhatsApp?"
        onClose={() => setSheet(null)}
        actions={
          <>
            <button
              data-ajuda="desconectar-whatsapp"
              type="button"
              className="min-h-13 rounded-full bg-fail px-5 font-bold text-white disabled:opacity-60"
              disabled={pending}
              aria-busy={pending}
              onClick={disconnect}
            >
              {pending ? "Desconectando…" : "Desconectar"}
            </button>
            <Botao type="button" className={SECONDARY} onClick={() => setSheet(null)} disabled={pending}>
              Cancelar
            </Botao>
          </>
        }
      >
        <p className="text-muted">Lembretes e confirmações param de sair até você conectar de novo.</p>
      </Sheet>
    </div>
  );
}
