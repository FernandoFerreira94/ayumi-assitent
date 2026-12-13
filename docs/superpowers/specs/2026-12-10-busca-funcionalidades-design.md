# Busca de funcionalidades (design)

Aprovado pelo Fernando em 10/12/2026 (card "Lupa no topo de toda tela" + "Aprovado pode implementar").
Prancha: `/mnt/project-files/busca-funcionalidades/prancha-busca.html` (.png ao lado).

## Por quê
O app cresceu; a pessoa nem sempre acha a tela, a seção de Ajustes ou a folha que procura. Ela escreve o que quer e recebe botões que levam direto até lá.

## O que é
- **Onde:** lupa ao lado do sino no `PageShell` (toda tela, celular e desktop). No tablet/desktop, também um campo "Buscar no Bubbly" com `Ctrl K` no topo do menu lateral (abaixo da marca, acima de "Novo agendamento"). Atalho global **Ctrl+K / ⌘K** (funciona mesmo digitando num campo). A tecla "/" continua sendo a busca da tela.
- **Como abre:** celular = folha vaul quase tela cheia, campo no topo com foco e teclado aberto, botão "Fechar". Desktop (≥768 px) = diálogo central (`notif-dialog`/`notif-panel`), 640 px.
- **Resultado:** linha com ícone de cor cheia + ícone branco (`IconTile`), título, subtítulo e caminho curto ("Ajustes › WhatsApp"); trechos que bateram destacados. Máx. 6. O primeiro já marcado; ↑/↓ escolhem, Enter abre, Esc fecha.
- **Vazio (sem texto):** "Últimos que você abriu" (até 2, `localStorage`, só ids) + "Mais usados" (3 fixos: Novo agendamento, Nova despesa, Vagas e lista de espera).
- **Sem resultado:** Bolha (mascote atual) + "Ainda não tem \"<texto>\"" + botão "Pedir ao suporte" → `/ajustes/suporte?texto=<texto>` (campo da conversa já preenchido com "Procurei por \"<texto>\" no app e não achei. "). Abaixo, "Talvez seja isto": o melhor resultado com 1 erro a mais de tolerância, se houver.
- **Destinos:** rota (página, seção, aba, âncora) ou ação: `novo-agendamento` (chama `openNewAppointment()`); `/financeiro?abrir=despesa` abre a folha Nova despesa.

## Busca (local, sem IA, sem dependência)
Normaliza (minúsculas, sem acento, sem pontuação). Cada palavra da consulta precisa bater em alguma palavra do título, sinônimos ou subtítulo: igual, começo de palavra, ou (palavra ≥ 4 letras) distância de edição ≤ 1. Pontuação: título > sinônimo > subtítulo; igual > prefixo > erro. Empate: ordem do catálogo.

## Catálogo
Um arquivo tipado `src/features/search/catalog.ts` (~50-60 itens) com `id`, `title`, `subtitle`, `path` (caminho curto), `icon`, `tint`, `keywords` (sinônimos pt-BR), `target` (`{ href }` ou `{ action }`), e opcionais `ownerOnly`, `flag`. Filtro por papel/flag já existe na função de busca; hoje a main não tem papel de profissional, então `ownerOnly` não esconde nada (passa a valer na Empresa). Teste garante que todo `href` aponta para uma página existente em `src/app/(app)`.

## Fora (não-objetivos)
Buscar clientes/agendamentos (dados), IA, servidor, telemetria de termos.

## Abordagens consideradas
Lupa em toda tela (escolhida), campo só no Painel (some nas outras telas), busca dentro do menu (escondida).
