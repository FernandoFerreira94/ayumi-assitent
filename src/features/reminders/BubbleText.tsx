import { Icon } from "@/components/ui/Icon";
import { mapsUrl } from "@/features/salon/address";
import type { SalonMessageOpts } from "./text";

/**
 * Texto do balão na prévia: onde entraria o link do {mapa} aparece um cartão de localização, como o WhatsApp
 * mostra. O envio real continua mandando o link.
 */
export function BubbleText({ text, salon }: { text: string; salon: SalonMessageOpts }) {
  const address = salon.address?.trim();
  const link = address ? salon.mapUrl || mapsUrl(address) : null;
  if (!link || !text.includes(link)) return <>{text}</>;
  const name = salon.name?.trim() || address!;
  return text.split(link).map((part, i) => (
    <span key={i}>
      {i > 0 ? <MapCard name={name} /> : null}
      {part}
    </span>
  ));
}

function MapCard({ name }: { name: string }) {
  return (
    <span
      role="img"
      aria-label={`Mapa: ${name}`}
      className="my-1 block w-56 max-w-full overflow-hidden rounded-xl bg-surface"
    >
      <span className="relative block h-24 bg-ok-bg">
        <svg
          viewBox="0 0 224 96"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 size-full"
          aria-hidden="true"
        >
          <path d="M-10 70L234 34M60 -10L96 106M168 -10L150 106" fill="none" stroke="var(--surface)" strokeWidth="9" />
          <path d="M-10 24L234 8" fill="none" stroke="var(--surface)" strokeWidth="4" />
        </svg>
        <span className="absolute left-1/2 top-1/2 grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[var(--primary)] text-white shadow-md">
          <Icon name="map" size={20} />
        </span>
      </span>
      <span className="block break-words px-3 py-2 text-sm font-bold">{name}</span>
    </span>
  );
}
