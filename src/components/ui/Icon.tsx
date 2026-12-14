import type { ReactNode } from "react";

/**
 * Conjunto único de ícones do app, no mesmo traço da barra de baixo (24px, linha 2, pontas redondas).
 * Desenho simples que explica a ação sozinho; o texto do lado continua sendo o nome para leitores de tela.
 */
const PATHS = {
  userPlus: (
    <>
      <circle cx="10" cy="8" r="3.5" />
      <path d="M3.5 19.5c.8-3.4 3.3-5 6.5-5s5.7 1.6 6.5 5M18 8v6M15 11h6" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  list: <path d="M5 7h14M5 12h14M5 17h14" />,
  columns: (
    <>
      <rect x="4" y="5" width="4.5" height="14" rx="1.5" />
      <rect x="10" y="5" width="4.5" height="14" rx="1.5" />
      <rect x="16" y="5" width="4" height="14" rx="1.5" />
    </>
  ),
  checkCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.3l2.8 2.8L16.2 9.5" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.2" fill="currentColor" />
    </>
  ),
  reschedule: (
    <>
      <path d="M20 11a8 8 0 1 0-2.3 5.7" />
      <path d="M20 5v6h-6" />
      <path d="M12 8v4l2.5 1.5" />
    </>
  ),
  userX: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M17 9l4 4M21 9l-4 4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  wifiOff: (
    <>
      <path d="M3 3l18 18" />
      <path d="M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M14.5 10.4A10 10 0 0 1 19 13M2 9.5a15 15 0 0 1 4.3-2.6M10.5 5.6A15 15 0 0 1 22 9.5" />
      <circle cx="12" cy="20" r="0.9" fill="currentColor" />
    </>
  ),
  coins: (
    <>
      <ellipse cx="9" cy="7" rx="6" ry="3" />
      <path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7" />
      <path d="M9 17c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.6-2.4-2.9-5.5-3" />
    </>
  ),
  wallet: (
    <>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
      <rect x="4" y="7.5" width="16.5" height="12" rx="3" />
      <path d="M16.5 13.5h1.5" />
    </>
  ),
  arrowUp: (
    <>
      <path d="M12 19V5" />
      <path d="M6 11l6-6 6 6" />
    </>
  ),
  arrowDown: (
    <>
      <path d="M12 5v14" />
      <path d="M6 13l6 6 6-6" />
    </>
  ),
  forecast: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="3.5" />
      <path d="M8 3v4M16 3v4M3.5 10h17" />
      <path d="M12 13v2.5l1.8 1.2" />
    </>
  ),
  ticket: (
    <>
      <path d="M3.5 8.5a2 2 0 0 0 0 4v3a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-3a2 2 0 0 0 0-4v-3a2 2 0 0 0-2-2h-13a2 2 0 0 0-2 2Z" />
      <path d="M14 5.5v12" strokeDasharray="2 2.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="4.5" />
      <path d="M8 3v3.5M16 3v3.5M3.5 10h17" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  hourglass: (
    <>
      <path d="M7 3.5h10M7 20.5h10" />
      <path d="M8 3.5c0 4 4 5 4 8.5s-4 4.5-4 8.5M16 3.5c0 4-4 5-4 8.5s4 4.5 4 8.5" />
    </>
  ),
  scissors: (
    <>
      <circle cx="6" cy="6.5" r="2.8" />
      <circle cx="6" cy="17.5" r="2.8" />
      <path d="M8.3 8.2L20 18M8.3 15.8L20 6" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5Z" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l7 3v5.5c0 4.3-3 8-7 9.5-4-1.5-7-5.2-7-9.5V6Z" />
      <path d="M9 12l2.2 2.2L15.5 10" />
    </>
  ),
  chat: <path d="M4.5 19.5l1.2-3.6A8 8 0 1 1 8.6 19Z" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </>
  ),
  help: (
    <>
      <path d="M4.5 19.5l1.2-3.6A8 8 0 1 1 8.6 19Z" />
      <path d="M10 9.6a2.2 2.2 0 0 1 4.2.9c0 1.4-2.2 1.9-2.2 3.1M12 16.3h.01" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12.5" rx="3" />
      <path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14.5h9" />
    </>
  ),
  chevronUp: <path d="M6 15l6-6 6 6" />,
  chevronRight: <path d="M9 6l6 6-6 6" />,
  logout: <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" />,
  message: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3.5" />
      <path d="M7.5 10h9M7.5 14h5.5" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  sparkles: (
    <>
      <path d="M11 3l1.8 4.7L17.5 9.5l-4.7 1.8L11 16l-1.8-4.7L4.5 9.5l4.7-1.8Z" />
      <path d="M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3" />
      <path d="M18 3v4h-4M6 21v-4h4" />
    </>
  ),
  phone: (
    <>
      <rect x="6.5" y="2.5" width="11" height="19" rx="3" />
      <path d="M10.5 18.5h3" />
    </>
  ),
  map: (
    <>
      <path d="M9 4.5l-5 2v13l5-2 6 2 5-2v-13l-5 2Z" />
      <path d="M9 4.5v13M15 6.5v13" />
    </>
  ),
  google: (
    <>
      <path d="M20 12.2h-8" />
      <path d="M19.7 10A8 8 0 1 0 20 12.2" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" />
      <path d="M5 19.5h14" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="12" height="12" rx="3" />
      <path d="M15.5 5.5v-.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h.5" />
    </>
  ),
  paste: (
    <>
      <rect x="5" y="4.5" width="14" height="17" rx="3" />
      <path d="M9 4.5V3.8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v.7a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1ZM9 12h6M9 16h4" />
    </>
  ),
  swap: (
    <>
      <path d="M8 3 4 7l4 4M4 7h16" />
      <path d="M16 21l4-4-4-4M20 17H4" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </>
  ),
  calLink: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="4.5" />
      <path d="M8 3v3.5M16 3v3.5M3.5 10h17" />
      <path d="M10.5 16.2a2 2 0 0 0 2.8 0l1.4-1.4a2 2 0 0 0-2.8-2.8" />
      <path d="M13.5 13.8a2 2 0 0 0-2.8 0l-1.4 1.4a2 2 0 0 0 2.8 2.8" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />
    </>
  ),
  external: (
    <>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M18 14v3.5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 4 17.5v-9A2.5 2.5 0 0 1 6.5 6H10" />
    </>
  ),
  arrowRight: <path d="M4.5 12h15M14 6.5l5.5 5.5-5.5 5.5" />,
  arrowLeft: <path d="M19.5 12h-15M10 6.5L4.5 12l5.5 5.5" />,
  lock: (
    <>
      <rect x="4.5" y="10.5" width="15" height="10" rx="3" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5v.01" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M10.2 5.7A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.3 7.4C3.9 9.1 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M4 4l16 16" />
    </>
  ),
  megaphone: (
    <>
      <path d="M4 10v4a1.5 1.5 0 0 0 1.5 1.5H8l7 4V4.5l-7 4H5.5A1.5 1.5 0 0 0 4 10Z" />
      <path d="M8 15.5l1.2 4M18.5 9.5a3.5 3.5 0 0 1 0 5" />
    </>
  ),
  share: (
    <>
      <path d="M12 3.5v11M7.5 8L12 3.5 16.5 8" />
      <path d="M8 11.5H6.5A2.5 2.5 0 0 0 4 14v4a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 20 18v-4a2.5 2.5 0 0 0-2.5-2.5H16" />
    </>
  ),
  pix: <path d="M12 3.2 16.3 7.5 12 11.8 7.7 7.5ZM12 12.2l4.3 4.3-4.3 4.3-4.3-4.3ZM3.2 12l4.3-4.3 4.3 4.3-4.3 4.3ZM12.2 12l4.3-4.3 4.3 4.3-4.3 4.3Z" />,
  card: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="3" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="m20.5 15.5-4.5-4.5-8.5 8.5" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  send: (
    <>
      <path d="M21 3 3 10.5l7.2 2.6L13.5 21Z" />
      <path d="m10.2 13.1 4.6-4.6" />
    </>
  ),
  pause: <path d="M9 5.5v13M15 5.5v13" />,
  play: <path d="M8 5.5v13l10-6.5-10-6.5Z" />,
  percent: (
    <>
      <path d="M18.5 5.5l-13 13" />
      <circle cx="7" cy="7" r="2.3" />
      <circle cx="17" cy="17" r="2.3" />
    </>
  ),
  home: <path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-6h-6v6H5.5A1.5 1.5 0 0 1 4 19Z" />,
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6Z" />,
  box: (
    <>
      <path d="M4 7.5 12 4l8 3.5v9L12 20l-8-3.5Z" />
      <path d="M4 7.5l8 3.5 8-3.5M12 11v9" />
    </>
  ),
  stop: <rect x="6" y="6" width="12" height="12" rx="2.5" />,
  panelLeft: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="4" />
      <path d="M9.5 4.5v15" />
    </>
  ),
  pencil: <path d="M4.5 19.5l1-4.2L15.8 5a2.1 2.1 0 0 1 3 3L8.7 18.5l-4.2 1ZM13.8 7l3 3" />,
  trash: (
    <>
      <path d="M4.5 6.5h15M9.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v1.5" />
      <path d="M6.5 6.5l.8 12a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9l.8-12M10 10.5v6M14 10.5v6" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className ?? ""}`}
    >
      {PATHS[name]}
    </svg>
  );
}

/** Cores dos quadradinhos, como nos Ajustes do iPhone: cada assunto tem a sua. */
const TILE = {
  green: "#25B864",
  blue: "#3D7CF2",
  lavender: "#7A5CFF",
  pink: "#E5547F",
  orange: "#F2923D",
  red: "#E5484D",
  teal: "#1FA9B8",
  gray: "#8A84A3",
} as const;

export type Tint = keyof typeof TILE;

/** Cor cheia de um tom (para ícone de traço sobre fundo branco). */
export const tintColor = (t: Tint): string => TILE[t];

/** Quadradinho colorido com o desenho branco dentro (título dos cartões de Ajustes). */
export function IconTile({ name, tint, size = "md" }: { name: IconName; tint: Tint; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={`icon-tile grid shrink-0 place-content-center text-white shadow-[0_2px_6px_-2px_rgba(23,20,43,0.35)] ${
        size === "lg" ? "size-12 rounded-[14px]" : "size-8 rounded-[9px]"
      }`}
      style={{ background: TILE[tint] }}
    >
      <Icon name={name} size={size === "lg" ? 26 : 18} />
    </span>
  );
}

/** Título de cartão com quadradinho: o desenho diz do que se trata antes de ler. */
export function TileTitle({
  icon,
  tint,
  as: Tag = "p",
  id,
  className = "",
  children,
}: {
  icon: IconName;
  tint: Tint;
  as?: "p" | "h2" | "h3";
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag id={id} className={`flex items-center gap-2.5 font-bold ${className}`}>
      <IconTile name={icon} tint={tint} />
      <span className="min-w-0">{children}</span>
    </Tag>
  );
}
