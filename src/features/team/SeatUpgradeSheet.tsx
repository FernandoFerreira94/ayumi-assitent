"use client";

import { useState } from "react";
import { formatBRL } from "@/lib/dates";
import { canBuy } from "@/features/billing/buyable";
import { PLANS, priceCents, type PlanId } from "@/features/billing/plans";
import { payHref } from "@/features/billing/site-choice";
import { PlanSheetShell } from "@/features/billing/ui/PlanSheetShell";
import { useNativeShell, useSettled } from "@/features/install/useNativeShell";
import { Aba, Abas } from "@/components/ui/Abas";
import { Botao, BotaoLink } from "@/components/ui/Botao";

const TEAM = PLANS.filter((p) => p.kind === "empresa");
const SIZE: Record<string, string> = { empresa_2_3: "2 a 3", empresa_4_6: "4 a 6", empresa_7_10: "7 a 10" };
/** Faixa do Empresa pelo número de vagas (3, 6, 10): é o que o servidor devolve em BILLING_SEATS_FULL. */
const BY_SEATS: Record<number, PlanId> = { 3: "empresa_2_3", 6: "empresa_4_6", 10: "empresa_7_10" };

const monthly = (id: PlanId) => formatBRL(priceCents(PLANS.find((p) => p.id === id)!, "month"));
const checkoutHref = (planId: PlanId) => payHref({ planId, interval: "month", autoAgenda: false });

const primary = "btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70";
const ghost = "btn-glass flex min-h-12 items-center justify-center rounded-2xl px-5 font-bold";

/**
 * Folha que abre quando o plano não tem vaga para mais uma pessoa (prancha meu plano e pacotes, telas t1 e t2).
 * `limit` é o número de vagas do plano atual. Sem pagamento aberto ou em cortesia (`billingOn` falso), só informa e
 * leva ao suporte: a conta nunca troca de plano de graça. Com ele, leva a /assinar; para quem está no Individual, só
 * quando o Empresa estiver à venda. Quem não paga a conta (gerente) só vê o recado para a dona.
 * Nos apps da loja (e antes de saber o aparelho) não há preço nem caminho para pagar: só o suporte, ou o aviso de que
 * não há vaga.
 */
export function SeatUpgradeSheet({
  open,
  onOpenChange,
  limit,
  billingOn,
  canManage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  limit: number;
  billingOn: boolean;
  canManage: boolean;
}) {
  const [size, setSize] = useState<PlanId>(TEAM[0]!.id);
  const native = useNativeShell();
  const settled = useSettled();
  const sell = settled && !native;

  const close = (label: string) => (
    <Botao type="button" onClick={() => onOpenChange(false)} className={ghost}>
      {label}
    </Botao>
  );
  const band = (id: PlanId) => (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-soft px-4 py-3">
      <b>{PLANS.find((p) => p.id === id)!.name}</b>
      <span>
        <b className="tabular-nums">{monthly(id)}</b>
        <span className="text-xs font-semibold text-muted">/mês</span>
      </span>
    </div>
  );
  const askOwner = (
    <p className="rounded-2xl bg-wait-bg px-4 py-3 text-sm font-bold">
      {billingOn ? "Peça para a dona da conta mudar o plano." : "Peça para a dona da conta falar com o suporte."}
    </p>
  );

  const support = (
    <BotaoLink href="/ajustes/suporte" className={primary}>
      Falar com o suporte
    </BotaoLink>
  );

  const current = BY_SEATS[limit];
  const next = current ? TEAM[TEAM.findIndex((p) => p.id === current) + 1]?.id : undefined;

  let title: string;
  let body: React.ReactNode;
  if (!sell && (billingOn || limit > 1)) {
    title = "Plano sem vaga";
    body = (
      <>
        <p className="text-sm font-semibold text-muted">O plano desta conta não tem vaga para mais uma pessoa.</p>
        {close("Entendi")}
      </>
    );
  } else if (limit <= 1 && billingOn && !TEAM.some((p) => canBuy(p, "individual"))) {
    title = "O Empresa chega em breve.";
    body = (
      <>
        <p className="text-sm font-semibold text-muted">O Individual é para uma profissional só.</p>
        {close("Entendi")}
      </>
    );
  } else if (limit <= 1 && (!billingOn || !canManage)) {
    title = "Equipe é do plano Empresa";
    body = (
      <>
        <p className="text-sm font-semibold text-muted">
          O Individual é para uma profissional só.{canManage ? " Para ter equipe, fale com a gente." : ""}
        </p>
        {canManage ? (
          <>
            {support}
            {close("Agora não")}
          </>
        ) : (
          <>
            {askOwner}
            {close("Entendi")}
          </>
        )}
      </>
    );
  } else if (limit <= 1) {
    title = "Para ter equipe, mude para o Empresa";
    body = (
      <>
        <div className="grid gap-2">
          <span className="text-sm font-bold text-muted">Quantas pessoas atendem, contando você?</span>
          <Abas
            papel="radiogroup"
            label="Tamanho da equipe"
            value={size}
            antes="grid grid-cols-3 gap-1 rounded-full bg-soft p-1"
            className="grid grid-cols-3"
          >
            {TEAM.map((p) => (
              <Aba
                key={p.id}
                on={size === p.id}
                role="radio"
                aria-checked={size === p.id}
                onClick={() => setSize(p.id)}
                antes={`min-h-11 rounded-full px-2 text-sm font-bold ${size === p.id ? "bg-primary text-on-primary shadow-sm" : "text-muted"}`}
                className="px-2 text-sm"
              >
                {SIZE[p.id] ?? p.name}
              </Aba>
            ))}
          </Abas>
        </div>
        {band(size)}
        <p className="text-sm font-semibold text-muted">Você conclui a troca na página de pagamento.</p>
        <BotaoLink href={checkoutHref(size)} className={primary}>
          Continuar para o pagamento
        </BotaoLink>
        {close("Agora não")}
      </>
    );
  } else if (next) {
    title = "Sua equipe está completa";
    body = (
      <>
        <p className="text-sm font-semibold text-muted">
          O {PLANS.find((p) => p.id === current)!.name} tem {limit} de {limit} vagas em uso. Para adicionar mais gente,{" "}
          {billingOn ? "mude para a próxima faixa" : "fale com o suporte"}.
        </p>
        {!canManage ? (
          askOwner
        ) : billingOn ? (
          <>
            {band(next)}
            <BotaoLink href={checkoutHref(next)} className={primary}>
              Mudar para {SIZE[next]}
            </BotaoLink>
          </>
        ) : (
          support
        )}
        {close("Ver minha equipe")}
      </>
    );
  } else {
    title = "Fale com a gente";
    body = (
      <>
        <p className="text-sm font-semibold text-muted">
          Sua equipe chegou a {limit} pessoas, o máximo do Empresa. Fale com a gente para montar um plano do seu tamanho.
        </p>
        {support}
        {close("Agora não")}
      </>
    );
  }

  return (
    <PlanSheetShell open={open} onOpenChange={onOpenChange} title={title} description="Vagas do plano">
      <div className="grid gap-4 pb-2">{body}</div>
    </PlanSheetShell>
  );
}
