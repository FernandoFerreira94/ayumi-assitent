"use client";

import { useRef, useState, type Ref } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, sheetClass, useSheetSide, } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { BotaoCancelar } from "@/components/ui/BotaoCancelar";
import { GlassFill, useSurfaceGlass } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";
import { useArmado } from "@/lib/use-armado";
import { useTranslations } from "next-intl";

export type Linha = { label: string; value: string; antes?: string };
export type Item = { id: string; titulo: string; detalhe: string; valor?: string };
export type Efeito = { texto: string; tom: "info" | "ok" | "wait" | "fail" };

type Props = {
  open: boolean;
  /** Aberta por cima de outra folha. */
  nested?: boolean;
  titulo: string;
  estado?: "loading" | "error" | "ready";
  /** Texto do estado "error". */
  erro?: string;
  /** O que mudou desde que a tela abriu. */
  aviso?: string;
  /** Trocou o que se confirma sem fechar a tela: caixa desmarcada e trava de novo. */
  versao?: string;
  linhas?: Linha[];
  itens?: Item[];
  efeitos: Efeito[] | ((marcada: boolean) => Efeito[]);
  /** Rótulo da caixa; sem ele não há caixa. */
  caixa?: string;
  confirmar: string;
  ocupado?: boolean;
  ocupadoLabel?: string;
  /** Cancelamento: botão vermelho; no vidro, de segurar. */
  danger?: boolean;
  onConfirm: (marcada: boolean) => void;
  /** Voltar, fechar, Esc e toque fora. */
  onBack: () => void;
  onRetry?: () => void;
};

const TOM: Record<Efeito["tom"], string> = {
  info: "bg-soft text-fg",
  ok: "bg-ok-bg text-ok",
  wait: "bg-wait-bg text-wait",
  fail: "bg-fail-bg text-fail",
};

const BTN = "flex min-h-13 items-center justify-center gap-2 rounded-full px-5 text-base font-bold disabled:opacity-60";

/**
 * Resumo completo antes de uma ação importante: nada acontece antes do último botão, que só vale 500 ms depois de
 * ficar disponível (toque duplo na tela anterior não confirma). Título, caixa e botões ficam sempre à vista; o
 * resto rola no meio, para nada sair da tela em aparelho baixo ou com fonte ampliada.
 */
export function Conferencia(props: Props) {
  const t = useTranslations("ui");
  const { open, nested = false, estado = "ready", ocupado = false, onBack } = props;
  const side = useSheetSide();
  // No celular a folha fica solta das bordas, em vidro. No computador segue no painel ao lado
  const glass = useSurfaceGlass() && side !== "right";
  const armado = useArmado(open && estado === "ready" && !ocupado, `${props.versao}|${props.aviso}`);
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const voltar = useRef<HTMLButtonElement>(null);
  return (
    <Root
      direction={side}
      repositionInputs={false}
      open={open}
      dismissible={!ocupado}
      onOpenChange={(o) => !o && onBack()}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content
          role="alertdialog"
          // Aberta sobre outra folha, o autoFocus do botão é desfeito pela folha de baixo, que ainda prende o foco
          onOpenAutoFocus={() => voltar.current?.focus()}
          data-glass-host={glass ? "" : undefined}
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
            glass ? "folha-solta z-60 flex flex-col" : "sheet z-60 flex flex-col",
          )}
        >
          {glass ? <GlassFill kind="clear" parado /> : null}
          {glass ? (
            <button type="button" aria-label={t("fechar")} disabled={ocupado} onClick={onBack} className="folha-solta-x">
              <Icon name="close" size={18} />
            </button>
          ) : (
            <SidePanelClose />
          )}
          {/* Monta só aberta: a caixa nasce desmarcada em cada abertura */}
          {open ? (
            <Corpo
              key={props.versao}
              {...props}
              folha
              comXis={side === "right"}
              armado={armado}
              voltar={voltar}
            />
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}

/** O mesmo miolo sem a folha, para dentro de um card (o sino). */
export function ConferenciaNoLugar(props: Omit<Props, "open" | "nested">) {
  const { estado = "ready", ocupado = false, titulo } = props;
  const armado = useArmado(estado === "ready" && !ocupado, `${props.versao}|${props.aviso}`);
  const voltar = useRef<HTMLButtonElement>(null);
  return (
    <div role="alertdialog" aria-label={titulo} aria-busy={ocupado} className="flex flex-col">
      <Corpo key={props.versao} {...props} open armado={armado} voltar={voltar} />
    </div>
  );
}

function Descricao({ folha, children }: { folha: boolean; children: React.ReactElement }) {
  return folha ? <Drawer.Description asChild>{children}</Drawer.Description> : children;
}

function Corpo({
  folha = false,
  comXis = false,
  armado,
  voltar,
  titulo,
  estado = "ready",
  erro,
  aviso,
  linhas = [],
  itens = [],
  efeitos,
  caixa,
  confirmar,
  ocupado = false,
  ocupadoLabel,
  danger = false,
  onConfirm,
  onBack,
  onRetry,
}: Props & {
  /** Dentro de uma folha, título e descrição são os dela (leitor de tela) */
  folha?: boolean;
  comXis?: boolean;
  armado: () => boolean;
  voltar: Ref<HTMLButtonElement>;
}) {
  const t = useTranslations("ui");
  const [marcada, setMarcada] = useState(false);
  const pronta = estado === "ready";
  // Caixa que sumiu depois de marcada não pode mandar mensagem
  const avisar = !!caixa && marcada;
  const lista = typeof efeitos === "function" ? efeitos(avisar) : efeitos;
  const confirma = () => armado() && onConfirm(avisar);

  return (
    <>
      {/* Folga à direita para o X do painel não cobrir o título */}
      {folha ? (
        <Drawer.Title className={`shrink-0 pb-3 text-xl font-bold ${comXis ? "pr-12" : ""}`}>{titulo}</Drawer.Title>
      ) : (
        <b className="shrink-0 pb-3 text-base">{titulo}</b>
      )}

      {/* A rolagem fica num filho: o vaul põe touch-action: none na folha e, se ela mesma rolar, o iPhone trava */}
      <div
        role="region"
        aria-label={t("resumo")}
        tabIndex={0}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain"
      >
        {pronta && aviso ? (
          <p role="alert" className="rounded-2xl bg-wait-bg px-4 py-3 text-sm font-bold text-wait">
            {aviso}
          </p>
        ) : null}

        {pronta && linhas.length > 0 ? (
          <dl className="grid gap-2">
            {linhas.map((l) => (
              <div key={l.label} className="flex items-baseline justify-between gap-4">
                <dt className="shrink-0 text-sm font-semibold text-muted">{l.label}</dt>
                <dd className="min-w-0 text-right text-base font-bold break-words">
                  {l.antes ? <del className="block text-sm font-semibold text-muted">{l.antes}</del> : null}
                  {l.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        {pronta && itens.length > 0 ? (
          // Altura própria: os efeitos aparecem logo depois da lista, não no fim de 50 itens
          <ul aria-label={t("itens")} tabIndex={0} className="max-h-[35dvh] space-y-2 overflow-y-auto">
            {itens.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 rounded-2xl bg-soft px-4 py-2">
                <span className="min-w-0">
                  <span className="block text-base font-bold break-words">{i.titulo}</span>
                  <span className="block text-sm font-semibold text-muted">{i.detalhe}</span>
                </span>
                {i.valor ? <span className="shrink-0 text-base font-bold">{i.valor}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}

        <Descricao folha={folha}>
          <div className="grid gap-2">
            {estado === "loading" ? (
              <LoadingRegion label={t("carregandoResumo")}>
                <div className="grid gap-2">
                  <Skeleton className="h-5 w-full rounded-xl" />
                  <Skeleton className="h-13 w-full rounded-2xl" />
                </div>
              </LoadingRegion>
            ) : estado === "error" ? (
              <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-base font-bold text-fail">
                {erro}
              </p>
            ) : (
              lista.map((e) => (
                <p key={e.texto} className={`rounded-2xl px-4 py-3 text-base font-semibold ${TOM[e.tom]}`}>
                  {e.texto}
                </p>
              ))
            )}
          </div>
        </Descricao>
      </div>

      <div className="grid shrink-0 gap-3 pt-3">
        {pronta && caixa ? (
          <label className="flex min-h-13 cursor-pointer items-center gap-3 rounded-2xl bg-soft px-4 py-3 text-base font-semibold">
            <input
              type="checkbox"
              checked={marcada}
              disabled={ocupado}
              onChange={(e) => setMarcada(e.target.checked)}
              className="size-6 shrink-0 accent-[var(--primary)]"
            />
            <Icon name="chat" size={20} />
            <span>{caixa}</span>
          </label>
        ) : null}

        <div className="grid gap-2">
          {estado !== "error" ? (
            // Chaves distintas: o foco de "Tentar de novo" não pode cair no botão que confirma
            danger ? (
              <BotaoCancelar
                key="confirmar"
                label={confirmar}
                busy={ocupado}
                busyLabel={ocupadoLabel}
                disabled={!pronta}
                onConfirm={confirma}
                className={BTN}
              />
            ) : (
              <Botao
                key="confirmar"
                type="button"
                disabled={!pronta || ocupado}
                aria-busy={ocupado}
                onClick={confirma}
                className={`${BTN} btn-tint`}
              >
                {ocupado ? (ocupadoLabel ?? confirmar) : confirmar}
              </Botao>
            )
          ) : onRetry ? (
            <Botao key="tentar" type="button" onClick={onRetry} className={`${BTN} btn-tint`}>
              {t("tentarDeNovo")}
            </Botao>
          ) : null}
          <button
            type="button"
            ref={voltar}
            // Foco no "Voltar": Enter ou toque sem querer não muda nada
            autoFocus
            disabled={ocupado}
            onClick={onBack}
            className={`${BTN} min-h-11 text-primary-text`}
          >
            {t("voltar")}
          </button>
        </div>
      </div>
    </>
  );
}
