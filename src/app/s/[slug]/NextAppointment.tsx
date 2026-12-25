import { Icon, type IconName } from "@/components/ui/Icon";
import type { NextAppointment as Next } from "@/features/public-booking/home";
import { mapsUrl } from "@/features/salon/address";
import { formatBRL } from "@/lib/dates";
import { dayMonth, shortWhen, weekdayShort, whatsappLink } from "./dates";
import { Surface, useLinkGlass } from "@/features/public-booking/LinkGlass";
import { PixStep } from "./PixStep";

export type ChangeKind = "reschedule" | "swap" | "cancel";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function stateLabel({ state, asked }: Next): string {
  switch (state) {
    case "confirmed":
      return "Confirmado";
    case "pending":
      return "Aguardando confirmação";
    case "awaiting":
      return "Aguardando o ok do salão";
    case "paying":
      return "Aguardando pagamento";
    case "asked_cancel":
      return "Você pediu para cancelar";
    case "asked_reschedule":
      // pedido feito fora do link pode não ter dia nem hora
      if (!asked) return "Você pediu para remarcar";
      return `Você pediu ${asked.time ? shortWhen(asked.date, asked.time) : `${weekdayShort(asked.date)}, ${dayMonth(asked.date)}`}`;
  }
}

/** Uma ação da grade: botão (abre folha) ou link para fora (WhatsApp, mapa). */
function Action({ icon, label, ...to }: { icon: IconName; label: string } & ({ href: string } | { onClick: () => void; disabled: boolean })) {
  const glass = useLinkGlass();
  const cls = `flex min-h-11 flex-col items-center gap-1.5 rounded-2xl text-center text-xs font-bold leading-tight disabled:opacity-60 ${focusRing}`;
  const body = (
    <>
      <span aria-hidden="true" className={glass ? "text-primary-text" : "grid size-12 place-items-center rounded-2xl bg-soft text-primary-text"}>
        <Icon name={icon} size={22} />
      </span>
      {label}
    </>
  );
  return "href" in to ? (
    <a href={to.href} target="_blank" rel="noopener noreferrer" className={cls}>
      {body}
    </a>
  ) : (
    <button type="button" onClick={to.onClick} disabled={to.disabled} className={cls}>
      {body}
    </button>
  );
}

/** Próximo horário do cliente e o que dá para fazer com ele. O que pode mudar vem pronto do servidor (`actions`). */
export function NextAppointment({
  next,
  contactPhone,
  address,
  busy,
  onChange,
  salon = "",
}: {
  next: Next;
  contactPhone: string | null;
  address: string | null;
  busy: boolean;
  onChange: (kind: ChangeKind) => void;
  /** Nome do estabelecimento, para a tela do Pix */
  salon?: string;
}) {
  const glass = useLinkGlass();
  const { actions } = next;
  const when = shortWhen(next.date, next.time);
  const day = weekdayShort(next.date);
  const talk = whatsappLink(contactPhone, `Oi! É sobre meu horário de ${when}.`);
  const swapTalk = actions.swap === "whatsapp" ? whatsappLink(contactPhone, `Oi! Quero trocar o serviço do meu horário de ${when}.`) : null;
  const change = (kind: ChangeKind) => ({ onClick: () => onChange(kind), disabled: busy });
  const items = [
    actions.reschedule ? <Action key="reschedule" icon="reschedule" label="Remarcar" {...change("reschedule")} /> : null,
    actions.swap === "now" ? <Action key="swap" icon="scissors" label="Trocar serviço" {...change("swap")} /> : null,
    swapTalk ? <Action key="swap" icon="scissors" label="Trocar serviço" href={swapTalk} /> : null,
    talk ? <Action key="talk" icon="chat" label="WhatsApp" href={talk} /> : null,
    address ? <Action key="map" icon="map" label="Como chegar" href={mapsUrl(address)} /> : null,
  ].filter((item) => item !== null);

  return (
    <>
      <div className="grid gap-0.5 wrap-anywhere rounded-2xl bg-primary px-4 py-3.5 text-on-primary">
        <p className="text-xs font-semibold opacity-90">Seu próximo horário</p>
        <p className="text-xl font-bold">
          {day[0].toUpperCase() + day.slice(1)}, {dayMonth(next.date)} · {next.time}
        </p>
        <p className="text-sm font-semibold opacity-90">
          {next.service}
          {next.professional ? ` com ${next.professional}` : ""} · {next.durationMin} min · {formatBRL(next.priceCents)}
        </p>
        <p
          className={`mt-1.5 justify-self-start rounded-full px-2.5 py-1 text-xs font-bold ${
            next.state === "confirmed" ? "bg-on-primary/20" : "bg-wait-bg text-wait"
          }`}
        >
          {stateLabel(next)}
        </p>
      </div>
      {next.pix ? (
        <PixStep
          pix={next.pix}
          when={when.charAt(0).toUpperCase() + when.slice(1)}
          service={next.service}
          salon={salon}
          contactPhone={contactPhone}
          full={next.pix.amountCents >= next.priceCents}
        />
      ) : null}
      {next.state === "asked_reschedule" ? (
        <p className="text-sm font-semibold text-muted">Seu horário atual continua reservado até o salão responder.</p>
      ) : null}
      {items.length ? (
        <div {...(glass ? { "data-glass-host": "", className: "link-acoes" } : { className: "grid auto-cols-fr grid-flow-col items-start gap-1.5" })}>
          {glass ? <Surface /> : null}
          {items}
        </div>
      ) : null}
      {actions.cancel ? (
        <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-sm font-semibold text-muted">
          Não vai poder vir?
          <button type="button" {...change("cancel")} className={`min-h-11 px-1 font-bold text-primary-text disabled:opacity-60 ${focusRing}`}>
            Pedir cancelamento
          </button>
        </p>
      ) : null}
    </>
  );
}
