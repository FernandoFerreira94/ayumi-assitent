import { Icon, type IconName } from "@/components/ui/Icon";
import type { SalonInfo } from "@/features/public-booking/salon-info";
import { mapsUrl } from "@/features/salon/address";

function Line({ icon, href, children }: { icon: IconName; href?: string; children: React.ReactNode }) {
  const cls = "flex min-h-11 items-center gap-3 py-2 text-sm font-bold";
  const body = (
    <>
      <Icon name={icon} className="text-primary-text" />
      <span className="min-w-0 break-words">{children}</span>
    </>
  );
  return (
    <li className="border-t border-line first:border-0">
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={`${cls} rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
        >
          {body}
        </a>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  );
}

/** "Sobre o salão". O endereço completo só chega para cliente identificado; visitante vê bairro e cidade. */
export function SalonInfoCard({ info, address }: { info: SalonInfo; address: string | null }) {
  const place = address ?? info.area;
  const { hours, instagram, noticeHours } = info;
  if (!place && !hours.length && !instagram && !noticeHours) return null;
  return (
    <section className="glass grid rounded-[1.75rem] p-4">
      <h2 className="font-bold">Sobre o salão</h2>
      <ul className="grid">
        {place ? (
          <Line icon="map" href={address ? mapsUrl(address) : undefined}>
            {place}
          </Line>
        ) : null}
        {hours.length ? (
          <Line icon="clock">
            {hours.map((h) => (
              <span key={h.days} className="block">
                {h.days}, {h.time}
              </span>
            ))}
          </Line>
        ) : null}
        {instagram ? (
          <Line icon="external" href={`https://instagram.com/${encodeURIComponent(instagram)}`}>
            @{instagram}
          </Line>
        ) : null}
        {noticeHours ? <Line icon="alert">Mudanças até {noticeHours} h antes</Line> : null}
      </ul>
    </section>
  );
}
