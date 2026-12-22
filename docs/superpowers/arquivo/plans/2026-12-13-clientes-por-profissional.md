# Clientes por profissional (Empresa) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (um único Sonnet executa; **sem segundo revisor**, por decisão do usuário em 13/12: quem executa roda tsc, lint e testes). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar quem atende cada cliente, filtrar a lista por profissional e deixar a profissional trazer contatos de fora para o salão com permissão registrada.

**Architecture:** "Quem atende" é calculado de `appointments` + `clients.created_by_professional_id` numa consulta agrupada e numa regra pura (`clients/serves.ts`); a página `/clientes` filtra por `?p=`. O compartilhamento ganha uma tabela `contact_shares` (estado por profissional, RLS por salão) e a coluna `clients.brought_from`; ações em `features/contacts/share-actions.ts`; telas reaproveitam `ImportSheet`, `EntryFlow`, `ProfessionalSheet`, Meu perfil e o sino.

**Tech Stack:** Next.js (App Router, server actions), Drizzle + Postgres (RLS `withTenant`), Vitest (unit/db), Playwright (e2e), Tailwind v4.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-13-clientes-por-profissional-design.md`

## Global Constraints

- Branch base `claude/empresa`; trabalhar em worktree no PC (`C:\Users\ferna\Desktop\WebCode\Projetos\...`), PR para `claude/empresa`, **nunca** main.
- Migration: número **0142** (reservado pelo coordenador em 13/12; 0135-0141 são de outras threads). Só roda depois que o usuário liberar: `New-Item .claude\liberar-migrations` na pasta do worktree. Não burlar a trava.
- Testes só em banco `_test` (docker postgres 55440); **nunca** `.env.local` (é produção).
- Textos: "o cliente" neutro; "Sem profissional ainda", "Com Ana", "Ana e Bia", "Ana, Bia +1"; "Quer trazer seus clientes?"; "Pedir para trazer os clientes"; erro `TOO_SOON` = "Você já pediu esta semana. Dá para pedir de novo em alguns dias."
- UX: sheet/diálogo, nunca página nova; campos ≥16px; toast via `notify`; loading/erro/sucesso visíveis; regra de leveza (só uma linha discreta na lista).
- Salão com 1 profissional ativa: nada novo aparece (sem linha, sem filtro, sem bloco, sem passo).
- Ao fim: atualizar `docs/modulos/clientes.md` e `equipe.md`, rodar `graphify update .`.

## Review Focus

- Cliente anonimizada ("Cliente removida"): não aparece em filtro nem conta em "Sem". (Task 2)
- Profissional desativada (`active=false`): continua em "quem atende" dos clientes antigos, mas não aparece como avatar do filtro. (Task 1, Task 2)
- `?p=` com id de outro salão ou lixo: ignorado (lista sem filtro), nunca erro. (Task 2)
- Gerente chamando `previewFromGoogle`: continua `FORBIDDEN` (não usa token da dona). (Task 5)
- Pedido repetido em menos de 7 dias e pedido para profissional sem login: `TOO_SOON` / `NO_LOGIN` sem push. (Task 4)

---

### Task 1: Regra pura "quem atende"

**Files:**
- Create: `src/features/clients/serves.ts`
- Test: `tests/unit/client-serves.test.ts`

**Interfaces:**
- Produces:
  - `type ServeRow = { clientId: string; professionalId: string; done: number; lastAt: Date }`
  - `type ProInfo = { id: string; name: string; color: string | null; active: boolean }`
  - `type Serve = { professionalId: string; name: string; color: string | null; done: number; onlyCreated: boolean }`
  - `whoServes(rows: ServeRow[], createdBy: string | null, pros: Map<string, ProInfo>): Serve[]`
  - `servesLabel(list: Pick<Serve, "name">[]): string`
  - `firstName(display: string): string`

- [ ] **Step 1: testes que falham** em `tests/unit/client-serves.test.ts`:
  - `whoServes` ordena por `done` desc, empate por `lastAt` desc.
  - cadastradora sem atendimento entra por último com `onlyCreated: true`, `done: 0`; se já tem atendimento não duplica.
  - profissional ausente do `pros` (outro salão) é descartada.
  - `servesLabel([])` = `"Sem profissional ainda"`; `[Ana]` = `"Com Ana"`; `[Ana,Bia]` = `"Ana e Bia"`; `[Ana,Bia,Carla,Duda]` = `"Ana, Bia +2"`.
  - `firstName("Ana Paula Souza")` = `"Ana"`; `firstName("  ")` = `"?"`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/client-serves.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** implementar as três funções (puras, sem import de banco).
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5:** commit `feat(clientes): regra de quem atende cada cliente`.

### Task 2: Consulta, filtro `?p=` e linha na lista

**Files:**
- Modify: `src/features/clients/core.ts` (nova `clientServeRows`)
- Modify: `src/features/clients/filters.ts` (`parseProFilter`, `applyProFilter`)
- Modify: `src/app/(app)/clientes/page.tsx`
- Modify: `src/features/clients/ClientRow.tsx` (prop opcional `serves`)
- Modify: `src/features/clients/ClientsDesk.tsx` (`ClientFilters` preserva `p`; novo `ProFilter`)
- Modify: `src/features/team/Dot.tsx` (tamanho `"xs"` = `size-5 text-[10px] ring-2 ring-white`)
- Test: `tests/db/client-serves.test.ts`, `tests/unit/clients-filters.test.ts` (acrescentar), `tests/e2e/clientes.spec.ts` (acrescentar)

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `clientServeRows(tx: Tx): Promise<ServeRow[]>` — `appointments` com `status <> 'cancelled'`, `group by client_id, professional_id`, `done = count filter (status='done')`, `lastAt = max(starts_at)`. Sem recorte (só é chamada com recorte nulo).
  - `parseProFilter(raw: unknown, pros: ProInfo[]): string | "sem" | null` — aceita `"sem"` ou id de profissional ativa da lista; o resto = null.
  - `applyProFilter<T extends { id: string }>(rows: T[], serves: Map<string, Serve[]>, p: string | "sem"): T[]`
  - `ClientRow` aceita `serves?: { name: string; color: string | null }[]` e desenha a pilha de `Dot xs` + `servesLabel` abaixo do telefone; sem a prop, nada muda.
  - `ProFilter({ pros, active }: { pros: ProInfo[]; active: string | "sem" | null })` — avatares "Todas", cada ativa (`Dot md`, anel `ring-primary` quando ativa) e "Sem", como `Link` mantendo `f` e trocando `p`.

- [ ] **Step 1: testes que falham.**
  - db: salão com Ana (3 concluídos com X), Bia (1 concluído com X, 1 futuro com Y), cancelado da Carla com Z → `clientServeRows` não traz Carla; X tem Ana `done 3`, Bia `done 1`; Y tem Bia `done 0`. Isolamento: linhas de outro salão não aparecem.
  - unit: `parseProFilter("lixo", pros)` = null; id de inativa = null; `"sem"` = `"sem"`. `applyProFilter(..., "sem")` só quem tem lista vazia.
  - e2e (dona, 2 profissionais): lista mostra "Ana e Bia" na cliente atendida pelas duas; tocar no avatar Ana reduz a contagem para "N de M clientes"; com Sumidos ligado o `p` continua na URL; login de profissional não vê os avatares.
- [ ] **Step 2:** `pnpm vitest run tests/db/client-serves.test.ts tests/unit/clients-filters.test.ts` → FAIL.
- [ ] **Step 3:** implementar. Na página: carregar `serveRows` e profissionais (`id, display_name, color, active`) só quando `scopeId == null`; montar `Map<clientId, Serve[]>` com `whoServes(rows, c.createdByProfessionalId, pros)`; mostrar `ProFilter` e a linha só com 2+ ativas; `p` aplica antes do filtro `f`; busca (`q`) ignora `p`. Anonimizadas já saem em `searchClients`.
- [ ] **Step 4:** vitest → PASS; `pnpm playwright test tests/e2e/clientes.spec.ts --trace off` → PASS.
- [ ] **Step 5:** commit `feat(clientes): quem atende na lista e filtro por profissional`.

### Task 3: Bloco "Quem atende" na ficha

**Files:**
- Modify: `src/features/clients/actions.ts` (`ClientCard.serves`, `loadClientCard`)
- Modify: `src/features/clients/ClientRow.tsx` (`ClientCardContent` desenha o bloco)
- Test: `tests/db/client-serves.test.ts` (acrescentar), `tests/e2e/clientes.spec.ts` (acrescentar)

**Interfaces:**
- Consumes: Task 1, `clientServeRows` (Task 2; filtrar pelo cliente com `where client_id = id` — acrescentar parâmetro opcional `clientId?: string`).
- Produces: `ClientCard.serves: Serve[] | null` — null para login `professional` (recorte não nulo) ou salão com 1 profissional ativa.

- [ ] **Step 1: testes que falham:** `loadClientCard` como dona traz `serves` na ordem da regra; como profissional traz `null`; e2e abre a ficha no desktop e vê "Quem atende" com "6 atend." da Ana.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar; barra proporcional ao maior `done`; rótulo "N atend.", "agendado" (done 0 e não `onlyCreated`) ou "cadastrou" (`onlyCreated`); cor da barra `var(--svc-<color>)`.
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5:** commit `feat(clientes): quem atende na ficha`.

### Task 4: Banco e regras do compartilhamento (migration)

**Files:**
- Create: `src/db/migrations/0142_contact_shares.sql`
- Modify: `src/db/schema.ts` (`contactShares`, `clients.broughtFrom`)
- Create: `src/features/contacts/share.ts` (core, recebe `tx`)
- Create: `src/features/contacts/share-actions.ts` (server actions)
- Modify: `src/lib/errors.ts` (`TOO_SOON`, `NO_LOGIN`)
- Test: `tests/db/contact-shares.test.ts`, `tests/unit/contact-share-rules.test.ts`

**Interfaces:**
- Produces:
  - SQL: `contact_shares (id uuid pk default gen_random_uuid(), tenant_id uuid not null references tenants on delete cascade, professional_id uuid not null references professionals on delete cascade, status text not null check (status in ('requested','shared','declined','stopped')), requested_at timestamptz, requested_by uuid, decided_at timestamptz, imported_count int not null default 0, last_import_at timestamptz, unique (tenant_id, professional_id))` + RLS `tenant_isolation` igual às demais; `alter table clients add column brought_from text check (brought_from in ('device','google','file'))`.
  - `type ShareStatus = "none" | "requested" | "shared" | "declined" | "stopped"`
  - `canRequest(lastRequestedAt: Date | null, now: Date): boolean` (pura, 7 dias) em `share.ts`
  - `shareOf(tx, professionalId): Promise<{ status: ShareStatus; importedCount: number; decidedAt: Date | null; lastImportAt: Date | null }>`
  - `markRequested(tx, professionalId, userId, now)`, `markDecision(tx, professionalId, status: "declined" | "stopped", now)`, `recordImport(tx, professionalId, created: number, now)` (status → `shared`)
  - actions: `requestContacts(professionalId: string): Promise<ActionResult>` (só `team.terms`, ou seja dona; `TOO_SOON`; sem login ligado = `NO_LOGIN`; depois do commit manda push `{ title: "O salão pediu seus clientes", body: "Toque para escolher ou recusar", url: "/clientes?trazer=1", tag: "contatos-<id>" }` só para os logins dela, padrão `payroll/notify.ts` `loginsOf` + `pushFromEnv`, sem lançar), `declineContacts(): Promise<ActionResult>` (profissional; `declined`), `stopSharing(): Promise<ActionResult>` (profissional; `stopped`), `loadMyShare(): Promise<ActionResult<...shareOf>>`.

- [ ] **Step 0:** pedir ao usuário a liberação da migration com o comando pronto (PowerShell, na pasta do worktree): `New-Item .claude\liberar-migrations`. Esperar.
- [ ] **Step 1: testes que falham:** unit `canRequest(null)` = true, 6 dias = false, 7 dias = true. db: `markRequested` 2x em seguida pela action = `TOO_SOON`; `recordImport` soma e vira `shared`; `stopSharing` não apaga clientes; outro salão não lê a linha (RLS); profissional sem login = `NO_LOGIN` e nenhum push (porta fake).
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** migration + schema + core + actions.
- [ ] **Step 4:** rodar → PASS; `pnpm tsc --noEmit`.
- [ ] **Step 5:** commit `feat(contatos): registro de compartilhamento da profissional`.

### Task 5: Importação da profissional (nada pré-marcado, origem, Google dela)

**Files:**
- Modify: `src/features/contacts/ImportSheet.tsx` (props `preselect`, `open/onOpenChange`, `trigger`)
- Modify: `src/features/contacts/actions.ts` (`importSelected` recebe `source`; `previewFromGoogle` libera a profissional)
- Modify: `src/features/contacts/core.ts` (`importClients(..., createdBy, source?)` grava `brought_from` só quando `createdBy` existe)
- Modify: `src/app/(app)/clientes/page.tsx` (`ImportSheet preselect={me.role !== "professional"} google={...}`)
- Test: `tests/db/contacts.test.ts` (acrescentar), `tests/unit/permissions.test.ts` se tocar

**Interfaces:**
- Consumes: `recordImport` (Task 4).
- Produces: `importSelected(raw: { list: Candidate[]; source: "device" | "google" | "file" })` — formato novo do input; ao importar como `professional`, chama `recordImport(tx, me.professionalId, created, now)` na mesma transação. `ImportSheet` com `preselect={false}` não marca ninguém ao carregar a prévia (linha 93 hoje marca todos os novos).
- Google: `previewFromGoogle` permite dona (`salon.settings`) **ou** `role === "professional"` com `professionalId` (token da própria); gerente segue `FORBIDDEN`. `google` prop na página = dona ou profissional.

- [ ] **Step 1: testes que falham:** db `importClients` como profissional grava `brought_from='device'` e `created_by_professional_id`; como dona não grava `brought_from`; import da profissional soma `imported_count`. Unit/db: gerente em `previewFromGoogle` = `FORBIDDEN`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5:** commit `feat(contatos): profissional escolhe os contatos que traz`.

### Task 6: Telas do compartilhamento (primeiro acesso, pedido, Meu perfil, Equipe)

**Files:**
- Create: `src/features/contacts/BringClientsCard.tsx` (miolo comum: título, 3 itens ✓/✕, "Escolher contatos", "Agora não"/"Recusar", nota LGPD)
- Modify: `src/features/onboarding/steps.ts` (passo `"contacts"` depois de `"you"`; `isSkipped` quando `!facts.isProfessional || facts.soloSalon`; `EntryFacts` ganha `isProfessional: boolean; soloSalon: boolean`)
- Modify: `src/features/onboarding/EntryFlow.tsx`, `src/app/primeiro-acesso/page.tsx`
- Modify: `src/app/(app)/clientes/page.tsx` (`?trazer=1` abre folha com `BringClientsCard` quando o status é `requested`)
- Modify: `src/components/nav/NotificationBell.tsx` + `src/features/notifications/core.ts` (`shareAviso(status)` = aviso "O salão pediu seus clientes" com `href: "/clientes?trazer=1"` enquanto `requested`)
- Modify: `src/app/(app)/perfil/page.tsx` (card "Compartilhar meus contatos": status, "Você trouxe N clientes em dd/mm", switch → `stopSharing`, "Trazer mais contatos"), só login `professional` em salão com 2+ ativas
- Modify: `src/features/team/ProfessionalSheet.tsx` (bloco "Clientes dela": atende no salão, trouxe de fora, status `shared` verde "Compartilhou em dd/mm", `requested` âmbar "Pedido enviado", senão "Ainda não" + botão "Pedir para trazer os clientes" → `requestContacts`), só dona
- Test: `tests/unit/entry-steps.test.ts` (acrescentar), `tests/e2e/equipe.spec.ts` (acrescentar), `tests/e2e/primeiro-acesso.spec.ts` (acrescentar)

**Interfaces:**
- Consumes: Tasks 4 e 5 (`loadMyShare`, `requestContacts`, `declineContacts`, `stopSharing`, `ImportSheet preselect={false}`).
- Produces: `BringClientsCard({ mode, onPick, onSkip }: { mode: "entry" | "request"; onPick: () => void; onSkip: () => void })`.

- [ ] **Step 1: testes que falham:** unit `isSkipped("contacts", {isProfessional:false,...})` = true, profissional em salão de 2 = false. e2e: dona abre a folha da Bia, toca "Pedir para trazer os clientes", vê toast e "Pedido enviado"; segundo toque = mensagem de `TOO_SOON`. e2e: profissional convidada no primeiro acesso vê "Quer trazer seus clientes?", "Agora não" segue o fluxo; sino da profissional com pedido mostra o aviso e abre a folha.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar seguindo a prancha (textos exatos dela).
- [ ] **Step 4:** `pnpm vitest run` dos arquivos tocados + `pnpm playwright test tests/e2e/equipe.spec.ts tests/e2e/primeiro-acesso.spec.ts tests/e2e/clientes.spec.ts --trace off` → PASS; `pnpm tsc --noEmit && pnpm lint`.
- [ ] **Step 5:** atualizar `docs/modulos/clientes.md` e `equipe.md`; `graphify update .`; commit `feat(equipe): pedir e compartilhar clientes da profissional`.
- [ ] **Step 6:** push, PR rascunho para `claude/empresa`, avisar no thread com prints celular/desktop (dona, gerente, profissional).
