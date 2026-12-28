"use client";

import { useState, type ReactNode } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Switch } from "@/components/ui/Switch";
import { formatBRL } from "@/lib/dates";
import { ERROR_MESSAGES, type ErrorCode } from "@/lib/errors";
import { LinkButton, LinkField } from "../LinkGlass";
import type { OnlineView } from "../online-view";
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
