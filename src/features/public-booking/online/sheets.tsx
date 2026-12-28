"use client";

import { useState, type ReactNode } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Switch } from "@/components/ui/Switch";
import { normalizePixKey } from "@/features/wallet/pix-brcode";
import { formatBRL } from "@/lib/dates";
import { ERROR_MESSAGES, type ErrorCode } from "@/lib/errors";
import { Choice, LinkButton, LinkField } from "../LinkGlass";
import type { OnlineView } from "../online-view";
import { payAmount } from "../pay-rules";
import { normalizeSlug, slugProblem } from "../slug";

export const Cartao = ({ children, label }: { children: ReactNode; label: string }) => (
  <section aria-label={label} className="ao-cartao">
    {children}
  </section>
);

/** Folha da tela: miolo que rola num filho (o vaul trava a rolagem da própria folha no iPhone) e rodapé fixo. */
export function Folha({
  aberta,
  fecha,
  titulo,
  desc,
  children,
  rodape,
}: {
  aberta: boolean;
  fecha: () => void;
  titulo: string;
  desc?: string;
  children: ReactNode;
  rodape?: ReactNode;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} open={aberta} onOpenChange={(o) => !o && fecha()} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[90dvh] max-w-[520px] rounded-t-3xl outline-none",
            "sheet ao-folha z-60 flex flex-col",
          )}
        >
          <SidePanelClose />
          <span aria-hidden className="ao-puxador" />
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-5 pt-3 pb-4 md:px-0">
            <Drawer.Title className="text-xl font-bold">{titulo}</Drawer.Title>
            <Drawer.Description className={desc ? "pt-1 font-semibold text-muted" : "sr-only"}>{desc ?? titulo}</Drawer.Description>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 pt-4">{children}</div>
          </div>
          {rodape ? <div className="px-5 pt-2 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0 md:pb-0">{rodape}</div> : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function Principal({ children, busy, disabled, onClick }: { children: ReactNode; busy?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <LinkButton tone="primary" glass="min-h-13 w-full" onClick={onClick} disabled={disabled || busy} aria-busy={busy}>
      {busy ? <span className="spin" aria-hidden /> : null}
      <span>{children}</span>
    </LinkButton>
  );
}

const PASSOS = [
  ["Entre na sua conta", "Você sai um instante e volta para esta tela."],
  ["Autorize a Bubbly", "Só para criar as cobranças. O dinheiro cai direto na sua conta."],
  ["Pronto", "O link passa a cobrar por Pix e cartão."],
];

export function ConectarSheet({
  aberta,
  fecha,
  reconectar,
  indo,
  onContinuar,
  onGuia,
}: {
  aberta: boolean;
  fecha: () => void;
  reconectar: boolean;
  indo: boolean;
  onContinuar: () => void;
  onGuia: () => void;
}) {
  return (
    <Folha
      aberta={aberta}
      fecha={fecha}
      titulo={reconectar ? "Reconectar o Mercado Pago" : "Conectar o Mercado Pago"}
      rodape={
        <Principal busy={indo} onClick={onContinuar}>
          {indo ? "Abrindo o Mercado Pago…" : "Continuar no Mercado Pago"}
        </Principal>
      }
    >
      <ol className="grid gap-3">
        {PASSOS.map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="ao-num">{i + 1}</span>
            <span className="min-w-0">
              <b className="block">{t}</b>
              <span className="text-sm font-semibold text-muted">{d}</span>
            </span>
          </li>
        ))}
      </ol>
      <button type="button" className="ao-texto" onClick={onGuia}>
        Ainda não tenho conta
      </button>
    </Folha>
  );
}

export function MercadoPagoSheet({
  aberta,
  fecha,
  view,
  busy,
  onCard,
  onUse,
  onDisconnect,
}: {
  aberta: boolean;
  fecha: () => void;
  view: OnlineView;
  busy: boolean;
  onCard: (on: boolean) => void;
  onUse: (way: "mercadopago" | "pix") => void;
  onDisconnect: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const close = () => {
    setConfirming(false);
    fecha();
  };
  return (
    <Folha aberta={aberta} fecha={close} titulo="Mercado Pago" desc={view.account?.liveMode === false ? "Conectado · modo teste" : "Conectado"}>
      <div className="flex items-center justify-between gap-3">
        <b>Aceitar cartão</b>
        <Switch checked={view.acceptCard} onChange={onCard} label="Aceitar cartão" />
      </div>
      {view.inUse !== "mercadopago" ? (
        <Principal busy={busy} onClick={() => onUse("mercadopago")}>
          Usar no meu link
        </Principal>
      ) : view.pixMasked ? (
        <LinkButton glass="min-h-12 w-full" onClick={() => onUse("pix")} disabled={busy}>
          Trocar para o meu Pix
        </LinkButton>
      ) : null}
      {confirming ? (
        <div role="alertdialog" aria-label="Desconectar o Mercado Pago?" className="grid gap-3 rounded-2xl bg-soft p-4">
          <p className="text-sm font-semibold">
            <b className="block text-base">Desconectar o Mercado Pago?</b>O sinal volta para o Pix próprio. Links já enviados deixam de
            funcionar.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <LinkButton glass="min-h-11" onClick={() => setConfirming(false)} disabled={busy}>
              Cancelar
            </LinkButton>
            <button
              data-ajuda="desconectar-mp"
              type="button"
              className="min-h-11 rounded-full bg-fail px-4 text-sm font-bold text-white disabled:opacity-60"
              disabled={busy}
              aria-busy={busy}
              onClick={onDisconnect}
            >
              {busy ? "Desconectando…" : "Desconectar"}
            </button>
          </div>
        </div>
      ) : (
        <button data-ajuda="desconectar-mp" type="button" className="ao-texto text-fail" onClick={() => setConfirming(true)}>
          Desconectar
        </button>
      )}
    </Folha>
  );
}

export function PixSheet({
  aberta,
  fecha,
  atual,
  busy,
  onSave,
}: {
  aberta: boolean;
  fecha: () => void;
  atual: string | null;
  busy: boolean;
  onSave: (key: string) => void;
}) {
  const [chave, setChave] = useState("");
  const ok = !!normalizePixKey(chave);
  const bad = !ok && chave.trim().length >= 5;
  return (
    <Folha
      aberta={aberta}
      fecha={() => {
        setChave("");
        fecha();
      }}
      titulo="Meu Pix"
      desc={atual ? `Chave atual: ${atual}` : "O cliente paga nesta chave e manda o comprovante no WhatsApp."}
      rodape={
        <Principal busy={busy} disabled={!ok} onClick={() => onSave(chave)}>
          {busy ? "Salvando…" : "Salvar e usar"}
        </Principal>
      }
    >
      <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5 font-bold">
        {atual ? "Nova chave" : "Chave Pix"}
        <LinkField
          value={chave}
          onChange={(e) => setChave(e.target.value)}
          placeholder="CPF, celular, e-mail ou aleatória"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={140}
          aria-invalid={bad}
        />
      </label>
      {bad ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          Essa chave Pix não foi reconhecida. Confira os números ou o e-mail.
        </p>
      ) : null}
    </Folha>
  );
}

/** Montada só enquanto aberta: o rascunho começa sempre do endereço atual. */
export function EnderecoSheet({
  fecha,
  slug,
  saved,
  host,
  busy,
  error,
  submit,
  onSave,
}: {
  fecha: () => void;
  slug: string;
  saved: boolean;
  host: string;
  busy: boolean;
  error: ErrorCode | null;
  submit: string;
  onSave: (slug: string) => void;
}) {
  const [draft, setDraft] = useState(slug);
  const clean = normalizeSlug(draft);
  const problem = slugProblem(clean);
  const message = error
    ? ERROR_MESSAGES[error]
    : draft && problem
      ? problem === "reservado"
        ? ERROR_MESSAGES.SLUG_RESERVED
        : "Use de 3 a 30 letras, números ou hífen."
      : null;
  return (
    <Folha
      aberta
      fecha={fecha}
      titulo="Endereço do link"
      desc={saved ? "Quem tem o endereço antigo não consegue mais abrir." : "É o que o cliente abre para marcar."}
      rodape={
        <Principal busy={busy} disabled={!!problem} onClick={() => onSave(clean)}>
          {busy ? "Salvando…" : submit}
        </Principal>
      }
    >
      <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5 font-bold">
        <span className="break-all">{host}/s/</span>
        <LinkField
          value={draft}
          onChange={(e) =>
            setDraft(
              e.target.value
                .normalize("NFD")
                .replace(/\p{M}/gu, "")
                .toLowerCase()
                .replace(/[^a-z0-9-]+/g, "-"),
            )
          }
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
          aria-invalid={!!message}
        />
      </label>
      {message ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          {message}
        </p>
      ) : null}
    </Folha>
  );
}

export function ServicosSheet({
  aberta,
  fecha,
  services,
  onToggle,
}: {
  aberta: boolean;
  fecha: () => void;
  services: OnlineView["services"];
  onToggle: (id: string, visible: boolean) => void;
}) {
  return (
    <Folha aberta={aberta} fecha={fecha} titulo="Serviços no link" desc="O cliente só vê os ligados.">
      {services.length ? (
        <ul className="grid grid-cols-[minmax(0,1fr)]">
          {services.map((s) => (
            <li key={s.id} className="ao-linha">
              <span className="min-w-0 flex-1">
                <b className="block break-words">{s.name}</b>
                <span className="text-sm font-semibold text-muted">
                  {s.durationMin} min · {formatBRL(s.priceCents)}
                  {s.depositRequired ? " · pede sinal" : ""}
                </span>
              </span>
              <Switch checked={s.visible} onChange={(v) => onToggle(s.id, v)} label={s.name} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm font-semibold text-muted">Nenhum serviço à venda. Cadastre um em Serviços.</p>
      )}
    </Folha>
  );
}

const EXEMPLO = 15000;

export function SinalSheet({ aberta, fecha, pct, onPick }: { aberta: boolean; fecha: () => void; pct: number; onPick: (pct: number) => void }) {
  // Quem escolheu outro valor em Pagamentos vê o dele entre as opções
  const options = [...new Set([20, 30, 40, 50, pct])].sort((a, b) => a - b);
  return (
    <Folha aberta={aberta} fecha={fecha} titulo="Valor do sinal" desc="Parte do preço do serviço, paga ao agendar.">
      <Choice
        label="Valor do sinal"
        value={String(pct)}
        onPick={(v) => Number(v) !== pct && onPick(Number(v))}
        options={options.map((v) => ({ value: String(v), label: `${v}%` }))}
      />
      <p className="ao-aviso">
        Num serviço de {formatBRL(EXEMPLO)}, o cliente paga <b>{formatBRL(payAmount("deposit", EXEMPLO, pct))}</b> agora.
      </p>
    </Folha>
  );
}
