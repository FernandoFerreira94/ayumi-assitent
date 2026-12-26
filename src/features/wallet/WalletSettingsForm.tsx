"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { useSalvo } from "@/components/feedback/useSalvo";
import { SaveButton } from "@/components/feedback/SaveButton";
import { notify } from "@/components/feedback/toast";
import { Icon, TileTitle } from "@/components/ui/Icon";
import { SelectCurto } from "@/components/ui/SelectCurto";
import { Switch } from "@/components/ui/Switch";
import { useGlass } from "@/features/glass/useGlass";
import type { ActionResult } from "@/lib/errors";
import { saveWalletSettingsAction } from "./actions";
import type { WalletSettings } from "./core";
import { normalizePixKey } from "./pix-brcode";
import { cardFeePctText, maskPercentInput } from "./rules";
import { orOffline } from "@/lib/or-offline";

// 16px: abaixo disso o iPhone dá zoom ao tocar no campo
const sel = "min-h-11 rounded-full border border-line bg-white px-3 text-base font-semibold";
const DEPOSIT = [10, 20, 30, 40, 50, 100];
const NOTICE = [0, 2, 6, 12, 24, 48, 72];
const VALIDITY = [30, 60, 90, 120, 180, 365];

/** Mantém a opção salva na lista mesmo se não for uma das sugeridas. */
const withSaved = (list: number[], v: number) => (list.includes(v) ? list : [...list, v].sort((a, b) => a - b));
const hoursLabel = (h: number) => (h === 0 ? "qualquer antecedência" : h === 1 ? "1 hora" : `${h} horas`);

/**
 * Ajustes > Pagamentos. Uma decisão por linha, com a frase pronta do que acontece. Tudo já vem com o padrão
 * aprovado (sinal 30%, 24 h, sinal fica em falta e em cima da hora, pacote 90 dias); a dona só muda se quiser.
 */
export type WalletPart = "deposit" | "cancel" | "package" | "pix" | "fee";

/**
 * `only` mostra só alguns cartões (folhas da página Pagamentos); os outros continuam no formulário, escondidos,
 * para o salvar mandar tudo e nada voltar ao padrão. `onSaved` fecha a folha depois de salvar.
 */
export function WalletSettingsForm({
  settings,
  only,
  onSaved,
}: {
  settings: WalletSettings;
  only?: readonly WalletPart[];
  onSaved?: () => void;
}) {
  const show = (p: WalletPart) => !only || only.includes(p);
  const [lateKeeps, setLateKeeps] = useState(settings.lateCancelKeepsDeposit);
  const [noShowKeeps, setNoShowKeeps] = useState(settings.noShowKeepsDeposit);
  const [pix, setPix] = useState(settings.pixKey ?? "");
  const pixOk = !pix.trim() || normalizePixKey(pix) !== null;
  const [noShowSession, setNoShowSession] = useState(settings.noShowUsesSession);
  const [deposit, setDeposit] = useState(settings.depositPct);
  const [validDays, setValidDays] = useState(settings.packageValidDays);
  const [notice, setNotice] = useState(settings.cancelNoticeHours);
  const [cardFee, setCardFee] = useState(cardFeePctText(settings.cardFeeBps));
  const { salvar, salvo } = useSalvo();
  const [state, action, pending] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await orOffline(saveWalletSettingsAction(prev, fd));
    if (res.ok) {
      await salvo("Pagamentos salvos");
      onSaved?.();
    }
    else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const bad = state && !state.ok && state.code === "VALIDATION" ? state.field : null;

  return (
    <form
      // Sem <form action>: o React reseta o formulário depois da ação e os selects voltavam ao valor antigo
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(() => action(new FormData(e.currentTarget)));
      }}
      className="grid gap-3"
    >
      <Card icon="coins" tint="green" title="Sinal" hidden={!show("deposit")}>
        <Row
          label="Sinal sugerido"
          hint="Opcional. Já vem preenchido ao agendar, e dá para mudar."
          control={
            <Escolha
              name="depositPct"
              label="Sinal sugerido"
              values={withSaved(DEPOSIT, settings.depositPct)}
              text={(p) => (p === 100 ? "Valor todo" : `${p}%`)}
              value={deposit}
              onChange={setDeposit}
              invalid={bad === "depositPct"}
            />
          }
        />
      </Card>

      <Card icon="reschedule" tint="orange" title="Cancelamento e falta" hidden={!show("cancel")}>
        <Row
          label="Prazo para cancelar sem perder nada"
          hint={
            notice === 0
              ? "Cancelou: tudo vira crédito do cliente."
              : `Cancelou com ${hoursLabel(notice)} ou mais: tudo vira crédito do cliente.`
          }
          control={
            <Escolha
              name="cancelNoticeHours"
              label="Antecedência para virar crédito"
              values={withSaved(NOTICE, settings.cancelNoticeHours)}
              text={(h) => (h === 0 ? "Sempre" : `${h}h`)}
              value={notice}
              onChange={setNotice}
              invalid={bad === "cancelNoticeHours"}
            />
          }
        />
        <Toggle
          name="lateCancelKeepsDeposit"
          checked={lateKeeps}
          onChange={setLateKeeps}
          label={
            notice === 0
              ? "Cancelou em cima da hora: você fica com o sinal"
              : `Cancelou com menos de ${notice}h: você fica com o sinal`
          }
          hint={
            lateKeeps
              ? "Se ele pagou mais que o sinal, a diferença vira crédito."
              : "Tudo o que ele pagou vira crédito."
          }
        />
        <Toggle
          name="noShowKeepsDeposit"
          checked={noShowKeeps}
          onChange={setNoShowKeeps}
          label="Faltou: você fica com o sinal"
          hint={
            noShowKeeps
              ? "Se ele pagou mais que o sinal, a diferença vira crédito."
              : "Tudo o que ele pagou vira crédito."
          }
        />
        <Toggle
          name="noShowUsesSession"
          checked={noShowSession}
          onChange={setNoShowSession}
          label="Faltou com pacote: perde a sessão"
          hint={noShowSession ? "A sessão conta como usada." : "A sessão volta para o pacote."}
        />
        <p className="flex items-center gap-2 rounded-2xl bg-soft px-3 py-2 text-sm font-semibold">
          <Icon name="reschedule" size={16} className="text-primary-text" />
          Remarcar não muda nada: o que foi pago continua valendo.
        </p>
      </Card>

      <Card icon="ticket" tint="lavender" title="Pacotes" hidden={!show("package")}>
        <Row
          label="Validade padrão"
          hint="Vale para pacotes vendidos daqui para frente. Crédito não vence."
          control={
            <Escolha
              name="packageValidDays"
              label="Validade padrão dos pacotes"
              values={withSaved(VALIDITY, settings.packageValidDays)}
              text={(d) => `${d} dias`}
              value={validDays}
              onChange={setValidDays}
              invalid={bad === "packageValidDays"}
            />
          }
        />
      </Card>

      <Card icon="pix" tint="teal" title="Pix" hidden={!show("pix")}>
        <label htmlFor="pix-key" className="grid gap-1.5">
          <span className="text-sm font-bold">Chave Pix do estabelecimento</span>
          <input
            id="pix-key"
            name="pixKey"
            value={pix}
            onChange={(e) => setPix(e.target.value)}
            maxLength={140}
            autoComplete="off"
            placeholder="CPF, e-mail, telefone…"
            aria-invalid={bad === "pixKey"}
            className="min-h-12 rounded-2xl border border-line bg-white px-4 text-base"
          />
          <span className="text-sm font-semibold text-muted">
            {pixOk
              ? "Opcional. Vai na mensagem do sinal, com o Pix copia e cola já com o valor."
              : "Não reconheci o tipo da chave: o cliente recebe só a chave em texto, sem o copia e cola."}
          </span>
        </label>
      </Card>

      <Card icon="card" tint="blue" title="Taxa do cartão" hidden={!show("fee")}>
        <label htmlFor="card-fee" className="grid gap-1.5">
          <span className="text-sm font-bold">Taxa do cartão (%)</span>
          <div className="relative">
            <input
              id="card-fee"
              name="cardFeePct"
              value={cardFee}
              onChange={(e) => setCardFee(maskPercentInput(e.target.value))}
              inputMode="decimal"
              maxLength={5}
              autoComplete="off"
              placeholder="Ex.: 4,5"
              aria-invalid={bad === "cardFeePct"}
              aria-describedby="card-fee-help"
              className="min-h-12 w-full rounded-2xl border border-line bg-white py-0 pl-4 pr-10 text-base"
            />
            <span aria-hidden className="pointer-events-none absolute inset-y-0 right-4 grid place-items-center text-base font-bold text-muted">
              %
            </span>
          </div>
          <span id="card-fee-help" className="text-sm font-semibold text-muted">
            {bad === "cardFeePct"
              ? "Use um número de 0 a 20, com até 2 casas (ex.: 4,5)."
              : "É o quanto o Mercado Pago desconta de cada pagamento no cartão. Ex.: taxa de 4,5% e o cliente paga R$ 100,00 no cartão: a taxa é R$ 4,50 e você recebe R$ 95,50. No Pix não tem taxa. Veja o número no painel do Mercado Pago."}
          </span>
        </label>
      </Card>

      {bad ? (
        <p role="alert" className="text-sm font-semibold text-primary-text">
          Confira o campo destacado.
        </p>
      ) : null}
      <SaveButton pending={pending} pendingLabel="Salvando…" savedLabel="Pagamentos salvos" salvar={salvar}>
        Salvar pagamentos
      </SaveButton>
    </form>
  );
}

function Card({
  icon,
  tint,
  title,
  hidden = false,
  children,
}: {
  icon: Parameters<typeof TileTitle>[0]["icon"];
  tint: Parameters<typeof TileTitle>[0]["tint"];
  title: string;
  hidden?: boolean;
  children: ReactNode;
}) {
  return (
    <div hidden={hidden} className="glass grid gap-4 rounded-[1.75rem] p-5">
      <TileTitle as="h2" icon={icon} tint={tint}>
        {title}
      </TileTitle>
      {children}
    </div>
  );
}

function Row({ label, hint, control }: { label: string; hint: string; control: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-base font-bold">{label}</span>
        {control}
      </div>
      <p className="text-sm font-semibold text-muted">{hint}</p>
    </div>
  );
}

function Toggle({
  name,
  checked,
  onChange,
  label,
  hint,
}: {
  name: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <div className="grid gap-1.5 border-t border-line pt-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-base font-bold">{label}</span>
        <Switch checked={checked} onChange={onChange} label={label} />
        {checked ? <input type="hidden" name={name} value="on" /> : null}
      </div>
      <p className="text-sm font-semibold text-muted">{hint}</p>
    </div>
  );
}

/** Poucas opções numa lista: a do aparelho, ou a de vidro com a chave. */
function Escolha({
  name,
  label,
  values,
  text,
  value,
  onChange,
  invalid,
}: {
  name: string;
  label: string;
  values: number[];
  text: (v: number) => string;
  value: number;
  onChange: (v: number) => void;
  invalid: boolean;
}) {
  if (useGlass())
    return (
      <SelectCurto
        name={name}
        label={label}
        options={values.map((v) => ({ value: v, label: text(v) }))}
        value={value}
        onChange={onChange}
        invalid={invalid}
      />
    );
  return (
    <select
      name={name}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={sel}
      aria-invalid={invalid}
    >
      {values.map((v) => (
        <option key={v} value={v}>
          {text(v)}
        </option>
      ))}
    </select>
  );
}
