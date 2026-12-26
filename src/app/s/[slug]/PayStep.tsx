"use client";

import { Icon, TileTitle } from "@/components/ui/Icon";
import type { PayWay, PublicPay } from "@/features/public-booking/pay-rules";
import { formatBRL } from "@/lib/dates";

/** `means`: o Mercado Pago aceita Pix ou cartão; na chave própria é só Pix. */
const label = (means: string): Record<PublicPay, { title: string; hint: string }> => ({
  local: { title: "No atendimento", hint: "Paga no dia" },
  deposit: { title: "Sinal agora", hint: `${means} · garante o horário` },
  full: { title: "Tudo agora", hint: `${means} · horário garantido` },
});

/** Só pergunta quando há o que escolher: mais de uma opção, ou a única opção não é "no atendimento". */
export const asksPayment = (choices: PublicPay[]) => choices.length > 1 || (choices.length === 1 && choices[0] !== "local");

/** "Como quer pagar?": opções do horário escolhido e, sempre que se fala em pagar, por onde o dinheiro passa. */
export function PayStep({
  choices,
  value,
  onChange,
  priceCents,
  depositCents,
  way,
}: {
  way: PayWay | null;
  choices: PublicPay[];
  value: PublicPay | null;
  onChange: (pay: PublicPay) => void;
  priceCents: number;
  depositCents: number;
}) {
  const labels = label(way === "pix" ? "Pix" : "Pix ou cartão");
  return (
    <fieldset className="glass grid gap-2 rounded-[1.75rem] p-4">
      <legend className="sr-only">Como quer pagar?</legend>
      <TileTitle icon="wallet" tint="green" className="mb-1">
        Como quer pagar?
      </TileTitle>
      {choices.map((c) => (
        <label
          key={c}
          className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-line bg-surface px-3.5 py-2.5 has-[:checked]:border-primary has-[:checked]:bg-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary"
        >
          <input type="radio" name="pay" value={c} checked={value === c} onChange={() => onChange(c)} className="size-5 flex-none accent-[var(--primary)]" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{labels[c].title}</span>
            <span className="block text-sm font-semibold text-muted">{labels[c].hint}</span>
          </span>
          <span className="font-bold">{formatBRL(c === "deposit" ? depositCents : priceCents)}</span>
        </label>
      ))}
      {way === "pix" ? null : (
        <p className="flex items-center gap-1.5 pt-1 text-sm font-semibold text-muted">
          <Icon name="shield" size={16} />
          Pagamento seguro pelo Mercado Pago
        </p>
      )}
    </fieldset>
  );
}
