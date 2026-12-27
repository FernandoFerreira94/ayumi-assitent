# Busca de funcionalidades

Atualizado em 26/12/2026.

**Em linguagem simples:** a lupa no topo de toda tela (e `Ctrl K` / `⌘ K`) abre uma busca. A pessoa escreve o que quer ("zap", "taxa do cartão", "gasto") e recebe botões que levam direto à tela, seção de Ajustes ou folha certa. Para todos ela acha só as funcionalidades do app. Na conta com a chave do vidro ela acha também **clientes e serviços** (ver "Em vidro").

**Finalidade:** achar tela, seção ou folha sem saber onde mora. As funcionalidades são locais: sem IA, sem servidor, sem telemetria de termos.

## Arquivos
- `features/search/catalog.ts`: `CATALOG` (um item por destino: `id`, `title`, `subtitle`, `path` "Ajustes › WhatsApp", `icon`, `tint`, `keywords` com sinônimos pt-BR, `target` `{ href }` ou `{ action }`, `ownerOnly?`, `flag?`) e `POPULAR_IDS` (os 3 do estado vazio).
- `features/search/match.ts`: `normalize`, `searchCatalog` (puro) e `nearMiss` ("Talvez seja isto"). Cada palavra da consulta precisa bater (igual, começo de palavra, ou erro de 1 letra em palavra de 4+ letras); título pesa mais que sinônimo, que pesa mais que subtítulo; empate = ordem do catálogo; máx. 6. Consulta com menos de 3 letras (já normalizada) é tratada como vazia; "de/da/do/para..." são ignoradas.
- `features/search/SearchHost.tsx`: montado uma vez em `app/(app)/layout.tsx`. Celular = folha vaul quase tela cheia; ≥768 px = `<dialog class="notif-dialog">` central. ↑/↓ escolhem, Enter abre, Esc fecha. Abre por `openSearch()` (`open.ts`, evento `bubbly:busca`).
- `features/search/recent.ts`: últimos 2 abertos em `localStorage` (`bubbly:busca:recentes`, só ids; lixo ou storage negado = vazio).
- Entradas: `components/nav/SearchButton.tsx` (lupa no `PageShell`, antes do sino), botão "Buscar no Bubbly" no `SideNav` (classe `.sidenav-search`) e `Ctrl/⌘ K` em `components/nav/Shortcuts.tsx` (vale digitando; com outra folha/diálogo aberto não abre por cima). A tecla "/" continua sendo a busca da tela.

## Em vidro (só com a chave, prancha 13)
- `features/search/BuscaVidro.tsx` usa o `glass-search` do kit: campo que cresce, fontes Clientes, Serviços e Telas, e "Mais usados" enquanto está vazio. `SearchHost` escolhe entre ela e a lista de sempre; se o arquivo do vidro não baixar, fica a de sempre.
- Dados: `data-core.ts` (consulta por estabelecimento, respeita o que o profissional pode ver) e `actions.ts` (`searchDataAction`, só leitura). O texto digitado nunca vai para log. "Telas" espera até 3 s pelos dados para o destaque não pular de linha.
- **No celular** (com ou sem a chave) não usa a `BuscaVidro`: a `ScreenSearch` do `SearchHost` põe o campo embaixo, junto do teclado, e a lista cresce para cima com o melhor resultado mais perto do campo. Com a chave, acha também clientes e serviços (filtros acima do campo). A lista leva `data-vaul-no-drag` (rolar não puxa a folha). Teste: `vidro-padrao.spec.ts` com o teclado falso de `tests/e2e/teclado-falso.ts`.
- Cliente abre a ficha; serviço abre `/servicos?q=<nome>` já filtrado (`ServicesCatalog startQuery`).

## Como acrescentar um destino
Tela, seção ou folha nova entra no `CATALOG` (título e subtítulo curtos, caminho com " › ", sinônimos de como a pessoa fala). `href` precisa apontar para uma página existente em `src/app/(app)` (o teste confere). Âncora (`#google`) ou aba (`?aba=pacotes`) vão no `href`. Folha que abre por parâmetro (como `/financeiro?abrir=despesa`, lido em `NewExpenseSheet` com `openFromUrl`) precisa limpar o parâmetro ao fechar.

## Ligações
- Nova despesa: `finance/NewExpenseSheet` (`?abrir=despesa`, só a instância da tela Financeiro).
- Sem resultado: "Pedir ao suporte" leva a `/ajustes/suporte?texto=<texto>`; `chamados/ui/OpenTicketSheet` recebe `initialText` ("Procurei por "<texto>" no app e não achei.").
- Novo agendamento: ação `novo-agendamento` chama `openNewAppointment()` (`appointments/QuickBook`).
- Últimas ações: item `ultimas-acoes`, com `target.action`; `features/search/run-action.ts` (usado pelas duas lupas) abre a folha ([ultimas-acoes.md](ultimas-acoes.md)). Ação nova entra em `SearchAction` e nesse mapa.
- Taxa da maquininha: não tem tela própria; é a linha "Taxa do cartão" em Pagamentos > Configurar (`payments/ui/PaymentRules`), por isso o item `taxa-cartao` aponta para `/pagamentos?aba=configurar`.
- `ownerOnly` não esconde nada na main (não há papel de profissional); passa a valer no plano Empresa.

## Testes
`tests/unit/search-match.test.ts`, `search-catalog.test.ts` (ids únicos, todo href existe), `search-recent.test.ts`, `search-host.test.tsx`, `search-button.test.tsx`; em vidro: `busca-vidro.test.tsx`, `tests/db/busca-dados.test.ts`, e2e `vidro-padrao.spec.ts`.

Spec e plano: `docs/superpowers/arquivo/specs/2026-12-10-busca-funcionalidades-design.md` e `docs/superpowers/arquivo/plans/2026-12-10-busca-funcionalidades.md`.
