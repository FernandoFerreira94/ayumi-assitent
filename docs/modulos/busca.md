# Busca de funcionalidades

Atualizado em 10/12/2026.

**Em linguagem simples:** a lupa no topo de toda tela (e `Ctrl K` / `⌘ K`) abre uma busca. A pessoa escreve o que quer ("zap", "taxa do cartão", "gasto") e recebe botões que levam direto à tela, seção de Ajustes ou folha certa. Não busca dados (clientes, agendamentos), só as funcionalidades do app.

**Finalidade:** achar tela, seção ou folha sem saber onde mora. Tudo local: sem IA, sem servidor, sem telemetria de termos.

## Arquivos
- `features/search/catalog.ts`: `CATALOG` (um item por destino: `id`, `title`, `subtitle`, `path` "Ajustes › WhatsApp", `icon`, `tint`, `keywords` com sinônimos pt-BR, `target` `{ href }` ou `{ action }`, `ownerOnly?`, `flag?`) e `POPULAR_IDS` (os 3 do estado vazio).
- `features/search/match.ts`: `normalize`, `searchCatalog` (puro) e `nearMiss` ("Talvez seja isto"). Cada palavra da consulta precisa bater (igual, começo de palavra, ou erro de 1 letra em palavra de 4+ letras); título pesa mais que sinônimo, que pesa mais que subtítulo; empate = ordem do catálogo; máx. 6. Consulta com menos de 3 letras (já normalizada) é tratada como vazia; "de/da/do/para..." são ignoradas.
- `features/search/SearchHost.tsx`: montado uma vez em `app/(app)/layout.tsx`. Celular = folha vaul quase tela cheia; ≥768 px = `<dialog class="notif-dialog">` central. ↑/↓ escolhem, Enter abre, Esc fecha. Abre por `openSearch()` (`open.ts`, evento `bubbly:busca`).
- `features/search/recent.ts`: últimos 2 abertos em `localStorage` (`bubbly:busca:recentes`, só ids; lixo ou storage negado = vazio).
- Entradas: `components/nav/SearchButton.tsx` (lupa no `PageShell`, antes do sino), botão "Buscar no Bubbly" no `SideNav` (classe `.sidenav-search`) e `Ctrl/⌘ K` em `components/nav/Shortcuts.tsx` (vale digitando; com outra folha/diálogo aberto não abre por cima). A tecla "/" continua sendo a busca da tela.

## Como acrescentar um destino
Tela, seção ou folha nova entra no `CATALOG` (título e subtítulo curtos, caminho com " › ", sinônimos de como a pessoa fala). `href` precisa apontar para uma página existente em `src/app/(app)` (o teste confere). Âncora (`#google`) ou aba (`?aba=pacotes`) vão no `href`. Folha que abre por parâmetro (como `/financeiro?abrir=despesa`, lido em `NewExpenseSheet` com `openFromUrl`) precisa limpar o parâmetro ao fechar.

## Ligações
- Nova despesa: `finance/NewExpenseSheet` (`?abrir=despesa`, só a instância da tela Financeiro).
- Sem resultado: "Pedir ao suporte" leva a `/ajustes/suporte?texto=<texto>`; `chamados/ui/OpenTicketSheet` recebe `initialText` ("Procurei por "<texto>" no app e não achei.").
- Novo agendamento: ação `novo-agendamento` chama `openNewAppointment()` (`appointments/QuickBook`).
- Taxa da maquininha: não tem tela própria; é a linha "Taxa do cartão" em Pagamentos > Configurar (`payments/ui/PaymentRules`), por isso o item `taxa-cartao` aponta para `/pagamentos?aba=configurar`.
- `ownerOnly` não esconde nada na main (não há papel de profissional); passa a valer no plano Empresa.

## Testes
`tests/unit/search-match.test.ts`, `search-catalog.test.ts` (ids únicos, todo href existe), `search-recent.test.ts`, `search-host.test.tsx`, `search-button.test.tsx`.

Spec e plano: `docs/superpowers/arquivo/specs/2026-12-10-busca-funcionalidades-design.md` e `docs/superpowers/arquivo/plans/2026-12-10-busca-funcionalidades.md`.
