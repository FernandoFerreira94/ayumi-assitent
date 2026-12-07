import type { DeliveryView } from "../delivery-state";

/**
 * Tiques do WhatsApp: relógio (enviando), 1 tique (WhatsApp recebeu), 2 tiques (chegou no celular), 2 tiques azuis
 * (lida) e alerta (não chegou). Só desenho: o texto ao lado diz a situação para leitores de tela.
 */
export function DeliveryTicks({ ticks, size = 16 }: { ticks: DeliveryView["ticks"]; size?: number }) {
  const color = ticks === "read" ? "text-read" : ticks === "fail" ? "text-fail" : "";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-ticks={ticks}
      className={`shrink-0 ${color}`}
    >
      {ticks === "clock" ? (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </>
      ) : ticks === "one" ? (
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      ) : ticks === "fail" ? (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5v5.5M12 16.5v.01" />
        </>
      ) : (
        <>
          <path d="M1.5 12.5L6 17l9.5-9.5" />
          <path d="M10 15.5l1.5 1.5L21 7.5" />
        </>
      )}
    </svg>
  );
}
