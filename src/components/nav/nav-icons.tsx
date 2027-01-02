/**
 * Traços dos ícones das telas, iguais no leque e no menu do avatar: a mesma tela tem o mesmo desenho
 * em qualquer lugar. Cada nav embrulha no próprio <svg> (tamanho e espessura dele).
 */
export const NAV_ICONS = {
  conversa: <path d="M4.5 19.5l1.2-3.6A8 8 0 1 1 8.6 19Z" />,
  ajuda: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.7M12 17.2h.01" />
    </>
  ),
  painel: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="2.5" />
      <rect x="13" y="3" width="8" height="5" rx="2" />
      <rect x="13" y="11" width="8" height="10" rx="2.5" />
      <rect x="3" y="14" width="8" height="7" rx="2" />
    </>
  ),
  calendario: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </>
  ),
  servicos: (
    <>
      <path d="M6 3l12 12M18 3L6 15" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="18" r="3" />
    </>
  ),
  produtos: (
    <>
      <path d="M4 7.5 12 4l8 3.5v9L12 20l-8-3.5Z" />
      <path d="M4 7.5l8 3.5 8-3.5M12 11v9" />
    </>
  ),
  clientes: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" />
    </>
  ),
  financeiro: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v9h9" />
    </>
  ),
  planos: (
    <>
      <path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" />
      <path d="M10 6v12" strokeDasharray="2 2.5" />
    </>
  ),
  pagamentos: (
    <>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
      <rect x="4" y="7.5" width="16.5" height="12" rx="3" />
      <path d="M16.5 13.5h1.5" />
    </>
  ),
  vagas: (
    <>
      <path d="M12 7v5l3 2" />
      <circle cx="12" cy="12" r="9" />
    </>
  ),
  agendamentos: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1.2" />
      <circle cx="4.5" cy="12" r="1.2" />
      <circle cx="4.5" cy="18" r="1.2" />
    </>
  ),
  pendencias: (
    <>
      <path d="M9 12l2 2 4-4" />
      <rect x="4" y="3" width="16" height="18" rx="3" />
    </>
  ),
  ajustes: (
    <>
      <path d="M4 7h16M4 17h16" />
      <circle cx="9" cy="7" r="2.5" />
      <circle cx="15" cy="17" r="2.5" />
    </>
  ),
  gestao: (
    <>
      <path d="M4 20h16" />
      <path d="M7 16v-5M12 16V5M17 16V9" />
    </>
  ),
  meusNumeros: (
    <>
      <path d="M3 17l5.5-5.5 4 4L20 8" />
      <path d="M15 8h5v5" />
    </>
  ),
  equipe: (
    <>
      <circle cx="12" cy="7.5" r="3" />
      <circle cx="5" cy="10" r="2.2" />
      <circle cx="19" cy="10" r="2.2" />
      <path d="M6.5 20a5.5 5.5 0 0 1 11 0M1.5 19a3.5 3.5 0 0 1 4.5-3.4M22.5 19a3.5 3.5 0 0 0-4.5-3.4" />
    </>
  ),
  admin: (
    <>
      <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  meuPlano: <path d="M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8ZM19 4v3M20.5 5.5h-3" />,
  novo: <path d="M12 5v14M5 12h14" />,
};
