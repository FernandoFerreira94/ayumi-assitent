"use client";

import { lazy, useState, type ReactNode } from "react";
import { Botao } from "@/components/ui/Botao";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { Drawer } from "@/components/ui/Gaveta";
import { Reserva } from "@/components/ui/Reserva";
import { useGlass } from "@/features/glass/useGlass";
import { useTranslations } from "next-intl";

const SegurarVidro = lazy(() => import("@/components/ui/SegurarVidro"));

/**
 * Folha de confirmação forte: o botão vermelho só libera depois de digitar a palavra (sem diferença de maiúscula).
 * Usada no Excluir minha conta e no Excluir de pacote/promoção/produto. `onConfirm` devolve true para fechar.
 * Com a chave do vidro o botão vira "segure para excluir", no lugar da palavra; `semVolta` pede os dois (a conta inteira).
 */
export function TypeToConfirmSheet({
  open,
  onOpenChange,
  title,
  description,
  word,
  confirmLabel,
  busyLabel,
  onConfirm,
  semVolta = false,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  /** palavra a digitar, mostrada como está ("EXCLUIR", "excluir") */
  word: string;
  confirmLabel: string;
  busyLabel?: string;
  onConfirm: (typed: string) => Promise<boolean>;
  /** apaga tudo de uma vez: no vidro também digita a palavra antes de segurar */
  semVolta?: boolean;
  /** conteúdo extra entre a explicação e o campo (ex.: o que acontece com quem já usou) */
  children?: ReactNode;
}) {
  const t = useTranslations("ui");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const glass = useGlass();
  const digita = !glass || semVolta;
  const ready = !digita || text.trim().toLowerCase() === word.toLowerCase();

  async function confirm() {
    setBusy(true);
    const done = await onConfirm(digita ? text : word).catch(() => false);
    setBusy(false);
    if (done) {
      setText("");
      onOpenChange(false);
    }
  }

  const plain = (
    <button
      type="button"
      onClick={() => void confirm()}
      disabled={busy || !ready}
      aria-busy={busy}
      className="flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-fail px-5 font-bold text-white disabled:opacity-50"
    >
      {busy ? <span className="spin" aria-hidden="true" /> : null}
      {busy ? busyLabel : confirmLabel}
    </button>
  );

  return (
    <Drawer.Root
      open={open}
      repositionInputs={false}
      dismissible={!busy}
      onOpenChange={(v) => {
        if (busy) return;
        if (!v) setText("");
        onOpenChange(v);
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content className="sheet fixed inset-x-0 bottom-0 z-50 mx-auto max-w-[520px] rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none">
          <Drawer.Title className="pb-1 text-xl font-bold">{title}</Drawer.Title>
          <Drawer.Description className="pb-4 text-sm font-semibold text-muted">{description}</Drawer.Description>
          {children}
          {digita ? (
            <label className="grid gap-1 pb-4 text-sm font-bold">
              {t("digiteConfirmar", { palavra: word })}
              <CampoVidro>
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  autoCapitalize={word === word.toUpperCase() ? "characters" : "none"}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  disabled={busy}
                  className="min-h-13 w-full min-w-0 rounded-full border px-5 text-base font-semibold"
                />
              </CampoVidro>
            </label>
          ) : null}
          <div className="grid gap-2">
            {glass ? (
              <Reserva fallback={<div className="skel h-13 rounded-2xl" />} failed={plain}>
                <SegurarVidro busy={busy} busyLabel={busyLabel} disabled={!ready} onConfirm={() => void confirm()} />
              </Reserva>
            ) : (
              plain
            )}
            <Botao
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={busy}
              className="btn-glass flex min-h-13 items-center justify-center rounded-2xl px-5 font-bold"
            >
              {t("cancelar")}
            </Botao>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
