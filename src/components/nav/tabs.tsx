export const svg = (d: React.ReactNode, filled = false) => (
  <svg
    viewBox="0 0 24 24"
    fill={filled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {d}
  </svg>
);

/** Cada aba tem o desenho vazado e o preenchido (aba atual), como nas barras de app do iPhone. */
export const TABS = [
  {
    href: "/agenda",
    label: "Painel",
    icon: (on: boolean) =>
      svg(
        <>
          <rect x="3" y="3" width="8" height="8" rx="2.5" />
          <rect x="13" y="3" width="8" height="5" rx="2" />
          <rect x="13" y="11" width="8" height="10" rx="2.5" />
          <rect x="3" y="14" width="8" height="7" rx="2" />
        </>,
        on,
      ),
  },
  {
    href: "/calendario",
    label: "Calendário",
    icon: (on: boolean) =>
      on ? (
        svg(
          <>
            <rect x="3" y="5" width="18" height="16" rx="3" fill="currentColor" />
            <path d="M8 3v4M16 3v4" />
            <path d="M3 10h18" stroke="#fff" />
          </>,
        )
      ) : (
        svg(
          <>
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M8 3v4M16 3v4M3 10h18" />
          </>,
        )
      ),
  },
  {
    href: "/financeiro",
    label: "Financeiro",
    // Nome curto que aparece na aba atual (cabe na lente em telas estreitas)
    short: "Financeiro",
    icon: (on: boolean) =>
      on ? (
        svg(
          <>
            <circle cx="12" cy="12" r="9" fill="currentColor" />
            <path d="M12 3v9h9" stroke="#fff" />
          </>,
        )
      ) : (
        svg(
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3v9h9" />
          </>,
        )
      ),
  },
  {
    // Só a recepção abre: ocupa o lugar do Financeiro
    href: "/meu-caixa",
    label: "Meu caixa",
    short: "Caixa",
    icon: (on: boolean) =>
      svg(
        <>
          <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
          <rect x="4" y="7.5" width="16.5" height="12" rx="3" />
          <path d="M16.5 13.5h1.5" />
        </>,
        on,
      ),
  },
  {
    href: "/clientes",
    label: "Clientes",
    icon: (on: boolean) =>
      svg(
        <>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20a6.5 6.5 0 0 1 13 0Z" />
          <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" fill="none" />
        </>,
        on,
      ),
  },
] as const;
