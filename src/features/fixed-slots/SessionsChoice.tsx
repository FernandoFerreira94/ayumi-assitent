"use client";

import { useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { ResultBubble } from "@/components/feedback/ResultBubble";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { firstName } from "@/lib/names";
import { bookAllAction, createFixedSlotAction, type ScheduleMessage } from "./actions";
import { BookAllList } from "./BookAllList";
import { choiceChip, dayMonth, FixedSlotForm, primaryButton } from "./FixedSlotForm";
import { fixedLabel, fixedScheduleText, type FixedRule } from "./rules";

export type SoldPackage = {
  id: string;
  name: string;
  sessions: number;
  priceCents: number;
  services: { id: string; name: string }[];
  /** validade como a venda mostra ("13/03") */
  expiresOn?: string;
};

type Option = "later" | "all" | "fixed";
type Done = {
  title: string;
  label: string | null;
  dates: string[];
  missed: string[];
  message: ScheduleMessage;
};

const OPTIONS: { key: Option; name: string; detail: (n: number) => string }[] = [
  { key: "later", name: "Agendar depois", detail: () => "Marca cada vez, como hoje." },
  {
    key: "all",
    name: "Agendar todas agora",
    detail: (n) => `As ${n} sessões já entram na agenda, com dias que você confere.`,
  },
  {
    key: "fixed",
    name: "Horário fixo",
    detail: () => "Mesmo dia e hora sempre. O Bubbly marca sozinho, sem remarcar toda semana.",
  },
];

/**
 * Passo depois da venda do pacote: "Como ficam as sessões?". Vive dentro da folha da venda (usa o título dela);
 * `onClose` fecha a folha.
 */
export function SessionsChoice({
  client,
  pkg,
  onClose,
}: {
  client: { id: string; name: string };
  pkg: SoldPackage;
  onClose: () => void;
}) {
  const [step, setStep] = useState<"choice" | "all" | "fixed">("choice");
  const [option, setOption] = useState<Option>("fixed");
  const [serviceId, setServiceId] = useState(pkg.services[0]!.id);
  const [done, setDone] = useState<Done | null>(null);
  const [pending, start] = useTransition();
  const first = firstName(client.name);
  const service = pkg.services.find((s) => s.id === serviceId)!.name;
  const sale = { clientId: client.id, clientPackageId: pkg.id, serviceIds: [serviceId] };

  function fix(rule: FixedRule) {
    start(async () => {
      const r = await createFixedSlotAction({ ...sale, rule }).catch(() => null);
      if (!r?.ok) {
        notify.error(r ? r.code : "NETWORK");
        return;
      }
      setDone({
        title: "Horário fixo criado",
        label: fixedLabel(rule),
        dates: r.data.created,
        missed: r.data.missed.map((m) => m.date),
        message: r.data.message,
      });
    });
  }

  function bookAll(items: { date: string; time: string }[]) {
    start(async () => {
      const r = await bookAllAction({ ...sale, items }).catch(() => null);
      if (!r?.ok) {
        notify.error(r ? r.code : "NETWORK");
        return;
      }
      setDone({
        title: "Sessões marcadas",
        label: null,
        dates: items.map((i) => i.date),
        missed: [],
        message: r.data.message,
      });
    });
  }

  if (done) {
    const marked = `${done.dates.length} já na agenda`;
    return (
      <div className="grid justify-items-center gap-3 text-center">
        <ResultBubble kind="ok" />
        <div className="grid gap-1">
          <Drawer.Title className="text-2xl font-bold">{done.title}</Drawer.Title>
          <Drawer.Description className="text-sm font-semibold text-muted">
            {[first, done.label, marked].filter(Boolean).join(" · ")}
          </Drawer.Description>
        </div>
        {done.missed.length ? (
          <p className="w-full rounded-2xl bg-wait-bg px-4 py-3 text-left text-sm font-semibold text-wait">
            Não marquei {done.missed.map(dayMonth).join(", ")}. Escolha outro horário na ficha do cliente.
          </p>
        ) : null}
        {done.message === "sent" && done.dates.length ? (
          <div className="grid w-full gap-1.5 text-left">
            <p className="text-sm font-bold">Mensagem ao {first}</p>
            <div className="rounded-3xl bg-[#e7ddd4] p-3">
              <p className="whitespace-pre-line rounded-2xl rounded-bl-sm bg-white px-3 py-2.5 text-sm font-semibold">
                {fixedScheduleText({ clientFirstName: first, label: done.label, service, dates: done.dates })}
              </p>
            </div>
          </div>
        ) : (
          <p className="w-full rounded-2xl bg-soft px-4 py-3 text-left text-sm font-semibold">
            {done.message === "failed"
              ? "A mensagem ao cliente não saiu. Os horários estão marcados."
              : "O cliente não recebeu mensagem pelo WhatsApp."}
          </p>
        )}
        <button type="button" onClick={onClose} className={primaryButton}>
          Pronto
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-3">
        {step !== "choice" ? (
          <button
            type="button"
            aria-label="Voltar"
            onClick={() => setStep("choice")}
            disabled={pending}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-soft text-primary-text"
          >
            <Icon name="arrowLeft" size={18} />
          </button>
        ) : null}
        <b className="text-sm">
          {step === "fixed" ? "Horário fixo" : step === "all" ? "Agendar todas" : "Pacote vendido"}
        </b>
        <span className="ml-auto flex gap-1.5 md:mr-12" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={`h-1.5 w-6 rounded-full ${i < 2 || step !== "choice" ? "bg-primary" : "bg-line"}`}
            />
          ))}
        </span>
      </div>
      <div className="grid gap-0.5">
        <Drawer.Title className="text-xl font-bold">
          {step === "choice" ? "Como ficam as sessões?" : step === "all" ? `${pkg.sessions} sessões` : "Horário fixo"}
        </Drawer.Title>
        <Drawer.Description className="text-sm font-semibold text-muted">
          {[first, pkg.name, `${pkg.sessions} sessões`, formatBRL(pkg.priceCents)].join(" · ")}
        </Drawer.Description>
      </div>

      {step === "choice" ? (
        <>
          <div className="grid gap-2" role="radiogroup" aria-label="Como ficam as sessões">
            {OPTIONS.map((o) => (
              <button
                key={o.key}
                type="button"
                role="radio"
                aria-checked={option === o.key}
                onClick={() => setOption(o.key)}
                className="flex items-start gap-3 rounded-2xl border-2 border-line bg-surface px-3 py-3 text-left aria-checked:border-primary aria-checked:bg-soft"
              >
                <span
                  className={`grid size-6 shrink-0 place-items-center rounded-full border-2 ${option === o.key ? "border-primary bg-primary text-on-primary" : "border-line"}`}
                >
                  {option === o.key ? <Icon name="check" size={14} /> : null}
                </span>
                <span className="min-w-0">
                  <span className="block font-bold">
                    {o.name}
                    {o.key === "fixed" ? (
                      <span className="ml-1.5 inline-block rounded-full bg-soft px-2 py-0.5 text-[11px] text-primary-text">
                        ↻ recomendado p/ cliente fixo
                      </span>
                    ) : null}
                  </span>
                  <span className="block text-xs font-semibold text-muted">{o.detail(pkg.sessions)}</span>
                </span>
              </button>
            ))}
          </div>
          {pkg.services.length > 1 && option !== "later" ? (
            <div className="grid gap-1.5">
              <p className="text-sm font-bold">Serviço</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Serviço">
                {pkg.services.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={serviceId === s.id}
                    onClick={() => setServiceId(s.id)}
                    className={choiceChip}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-primary-text">
            Dá para mudar depois, na ficha do cliente.
          </p>
          <button
            type="button"
            onClick={() => (option === "later" ? onClose() : setStep(option))}
            className={primaryButton}
          >
            Continuar
          </button>
        </>
      ) : step === "fixed" ? (
        <FixedSlotForm
          clientId={client.id}
          serviceIds={sale.serviceIds}
          used={0}
          total={pkg.sessions}
          pending={pending}
          onSubmit={fix}
        />
      ) : (
        <BookAllList
          clientId={client.id}
          serviceIds={sale.serviceIds}
          count={Math.min(pkg.sessions, 30)}
          used={0}
          expiresOn={pkg.expiresOn}
          pending={pending}
          onSubmit={bookAll}
        />
      )}
    </div>
  );
}
