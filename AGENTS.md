# AGENTS.md · Bubbly (repo ayumi-assitent)

PWA mobile (iPhone) de gestão de salão/estúdio de beleza: agenda, clientes, serviços, vagas, financeiro, WhatsApp com lembretes e IA, avisos no celular, Google Agenda. Cliente piloto: Yumi. Nome do produto: **Bubbly** (o código ainda tem "mimo"/"assist" em alguns nomes). Mascote padrão: Bolha.

Stack: Next.js 16 (App Router, Server Actions) · React 19 · Tailwind 4 · Drizzle + Postgres (RLS por estúdio) · Better Auth · pg-boss (worker separado) · Evolution API (WhatsApp) · Web Push · Anthropic SDK · Railway (web + worker + Postgres + Bucket).

Este arquivo **roteia**. O detalhe de cada módulo fica em `docs/modulos/`.

## Caminho de leitura (sempre nesta ordem, só o necessário)

1. **Este arquivo** inteiro (regras e caminho de task).
2. **`docs/modulos/README.md`**: o mapa do app: "Como o app funciona" mostra o que liga em quê; ache o(s) módulo(s) da task na tabela e leia a coluna "Mexeu aqui? Confira".
3. **A ficha do módulo** (`docs/modulos/<modulo>.md`) A ficha é uma página curta: abra só o arquivo do assunto que ela indicar (e o vizinho, se houver ligação forte). Nunca leia todas as fichas.
4. **Graphify** para achar símbolo/arquivo e quem chama: `graphify explain "<funcao>"`, `graphify path "<A>" "<B>"`, `graphify query "<pergunta>" --budget 800`. Visão geral: `graphify-out/GRAPH_REPORT.md`.
5. **Código**: só os arquivos que a ficha e o graphify apontaram, com offset/limit. Testes do módulo (`tests/unit`, `tests/db`, `tests/e2e`) antes de mudar regra.
6. Se a task depende de versão do Next: `node_modules/next/dist/docs/` (bloco abaixo).

Decisões de produto e o que é de cada plano (Individual x Empresa): `docs/decisoes/`.

`.ai/` é histórico da fase sem código (05/11/2026); não use como estado atual. Notion só quando a task pedir decisão de produto.

## Caminho de task

**Antes de codar**
- Diga em 1 linha qual módulo e qual fluxo a task toca (ex.: "lembretes → 2º aviso → messaging/port").
- Liste o impacto cruzado pela ficha: tabelas, jobs do worker, telas que usam o módulo, push/sino, Google, textos de WhatsApp.
- Regra nova de domínio vai em `core.ts`/arquivo puro (testável); `actions.ts` só valida (zod), pega o estúdio (`requireTenant`), chama o core em `withTenant` e faz `revalidatePath`.

**Durante**
- Siga as regras permanentes abaixo. Toda ação mostra carregando, erro e sucesso.
- Mudou banco: nova migration `src/db/migrations/00NN_nome.sql` (próximo número: `git fetch` e `git ls-tree --name-only origin/main src/db/migrations/ | sort | tail -1`, mais 1; confira também os PRs abertos e não reaproveite buracos) + `src/db/schema.ts` + policy RLS se for tabela nova.
- Mudou algo que o worker usa (`reminders`, `owner-notices`, `push`, `messaging`): lembre que web e worker precisam de Redeploy.

**Depois**
- `pnpm typecheck && pnpm lint && pnpm test` (e2e do módulo se mexeu em tela: `pnpm test:e2e tests/e2e/<arquivo>.spec.ts`).
- Revisão de segurança dos arquivos tocados (tenant/RLS, segredo em log, entrada sem validação).
- Tela, seção de Ajustes ou folha nova: acrescente ao catálogo da busca (`features/search/catalog.ts`, ver `docs/modulos/busca.md`).
- **Atualize a ficha do módulo** se mudou finalidade, ligação, tabela, job ou cuidado, e **sempre que modificar o projeto (código ou doc), rode `graphify update .` antes de encerrar a task**, para manter o índice atualizado (ele fica fora do git).
- Regra nova entra no arquivo do assunto, no lugar da antiga, sem criar seção com data ou número de PR. A história fica no git.
- Commit, PR, merge (autorizado) e avise o Fernando o que precisa de Redeploy no Railway (ele clica).

## Regras permanentes

- **Vai mexer em tela, sheet, texto ou campo?** Leia [`docs/regras-ui.md`](docs/regras-ui.md) inteiro antes de codar. É obrigatório.
- Erros para a usuária só pelo catálogo `src/lib/errors.ts` (pt-BR). Server action devolve `ok()/fail()`.
- Dados sempre por estúdio: `requireTenant()` + `withTenant(tenantId, tx => ...)` (RLS com `app.tenant_id`). Nunca `getDb()` direto em dado de estúdio, exceto rotinas que iteram estúdios (worker) ou leitura de `tenants`/`memberships` pelo dono.
- Datas no fuso do estúdio: `src/lib/dates.ts` (UTC-3 fixo). Dinheiro em centavos (`src/lib/money.ts`). Telefone E.164 (`src/lib/phone.ts`).
- Log: `src/lib/log.ts`, nunca telefone completo, token ou texto de mensagem.
- `.env.local` aponta para o banco de **produção**: cuidado em teste local; desligue o proxy ao terminar. Nada de migration destrutiva sem OK.
- Dependência nova só com motivo claro (prefira nativo).

## Skills e fluxo de trabalho (local e nuvem)

As skills do projeto ficam versionadas em `.claude/skills/`, então threads locais e na nuvem carregam as mesmas. O plugin **Superpowers** vem do marketplace oficial e é ativado em `.claude/settings.json`; se uma sessão não o carregar, rode `/plugin install superpowers@claude-plugins-official`.

Fluxo de uma task, com a skill de cada etapa:

| Etapa | Skill |
|---|---|
| Entender e planejar | `superpowers:brainstorming` (ideia nova) → `superpowers:writing-plans`; `context-engineering` para montar o contexto; `graphify` para achar código |
| Implementar | `superpowers:test-driven-development`, `boas-praticas-codigo`; `engenharia-ia-sistemas` se tocar IA (classify, ai-policy, Anthropic); `supabase-postgres-best-practices` em migration, RLS e query |
| UI | `webcode-design-language` → `webcode-ui-patterns` → `webcode-components`; `webcode-interface-craft` em tela nova. As regras de `docs/regras-ui.md` prevalecem (iPhone, vaul, `Icon.tsx`) |
| Revisar, testar e caçar bugs | `superpowers:systematic-debugging` (bug), `doubt-driven-development` (decisão arriscada), `security-audit` (tenant, RLS, segredo), `performance-optimization`, `webcode-design-review` (tela), `superpowers:verification-before-completion` antes de dizer que terminou |

Plano novo: `docs/superpowers/plans/<data>-<tema>/`, com `README.md` curto e um `tarefa-N.md` por tarefa. Quem executa lê o README e a tarefa da vez.

Skill nova ou atualizada vem da fonte (`~/.agents/skills` ou o repo `webcode-design`) e é copiada para cá. Nunca coloque segredo, arquivo de ambiente ou token dentro de uma skill.

## Git e ambiente

- Repo local: `C:\Users\ferna\Desktop\WebCode\Projetos\ayumi-assitent`. Para não brigar com outra thread, trabalhe num worktree (`git worktree add ..\ayumi-<tema> -b claude/<tema> origin/main`).
- CI (`.github/workflows/ci.yml`): migrate, typecheck, lint, vitest, playwright.
- Deploy Railway: config em `.railway/railway.ts` (IaC, aplicado com `railway config apply`): web migra no start, worker roda `pnpm worker`.
- Comandos: `pnpm dev`, `pnpm worker`, `pnpm db:migrate`, `pnpm test`, `pnpm test:e2e`.
- **Testes de banco e e2e só em Postgres local `_test`** (trava em `tests/db-guard.ts`: recusa host remoto ou nome sem `_test`). Subir: `docker run -d --name bubbly-test-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=assist_test -p 127.0.0.1:54331:5432 postgres:16`; depois `$env:DATABASE_URL="postgres://postgres:postgres@localhost:54331/assist_test"; pnpm db:migrate; pnpm test`.
- **Onde rodar:** híbrido. Código, bug, testes e PR na nuvem; o PC só para teste em aparelho, o que precisa de `.env.local`/produção e vídeos.
- **Na nuvem** (sem Docker): `bash scripts/test-db-nuvem.sh` sobe o banco `_test`; e2e com `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium` e `--trace off`. O Graphify é instalado ao abrir a sessão. Não há `.env.local` e o app em produção é bloqueado pela rede.
- **Trava de produção** (`.claude/hooks/guarda-producao.mjs`): merge ou push na main com migration, e migrate fora do banco `_test` local, pedem a confirmação do Fernando. Não contornar.
- Graphify (índice em `graphify-out/`, fora do git, sem LLM): criar com `graphify extract . --code-only` + `graphify cluster-only . --no-label --no-viz`; atualizar com `graphify update .`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
