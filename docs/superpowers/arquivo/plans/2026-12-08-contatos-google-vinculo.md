# Contatos do Google: vínculo e atualização inteligente — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** manter os nomes e telefones das clientes vindas do Google em dia, atualizando sozinho quando seguro e avisando quando a dona editou no Bubbly.

**Architecture:** regra pura `diffGoogle` (unit) decide atualizações, vínculos e avisos; `syncGoogleContacts` (db) aplica no Postgres; server actions expõem checagem e decisão; componente cliente `GoogleChanges` roda a checagem por trás em Clientes.

**Tech Stack:** Next.js server actions, Drizzle, Postgres (migration SQL), Vitest.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-08-contatos-google-vinculo.md`

## Global Constraints
- Migration `src/db/migrations/0127_client_google_link.sql`, idempotente, só `ADD COLUMN IF NOT EXISTS` + índice único parcial `(tenant_id, google_contact_id) WHERE google_contact_id IS NOT NULL`.
- Textos em pt-BR conforme a prancha: "N contatos mudaram no Google", "Atualizar", "Manter", "Atualizar todas", toast "N nomes atualizados do Google" (singular: "1 nome atualizado do Google").
- Checagem nunca lança para a tela; erro só em `console.error` com contexto.
- Throttle de 10 min por aba em `sessionStorage` chave `bubbly:google-contacts-check`.

## Review Focus
1. Duas clientes do Google com o mesmo telefone → um contato só liga a uma cliente (teste em Task 1).
2. Telefone novo do Google já pertence a outra cliente → nada muda, sem aviso (Task 1 e Task 2).
3. Cliente vinculada cujo nome no Bubbly já é igual ao novo → só grava `google_name`, sem aviso (Task 1).
4. Conta só leitura → nenhuma escrita (Task 3, guard `writableOrReadOnly`).
5. Contato com vários telefones, um deles igual ao da cliente → telefone não muda (Task 1).

---

### Task 1: regra pura `diffGoogle`
**Files:** Create `src/features/contacts/google-sync-rules.ts`; Test `tests/unit/google-sync-rules.test.ts`; Modify `src/features/contacts/google.ts` (exportar `fetchGooglePeople`).

**Interfaces (Produces):**
```ts
export type GPerson = { id: string; name: string; phones: string[] }; // phones já em E.164
export type LocalClient = { id: string; name: string; phone: string | null; googleId: string | null; googleName: string | null; googlePhone: string | null };
export type Patch = { clientId: string; set: { name?: string; phone?: string; googleId?: string; googleName?: string | null; googlePhone?: string } };
export type Warning = { clientId: string; googleId: string; name: { from: string; to: string } | null; phone: { from: string | null; to: string } | null };
export function diffGoogle(clients: LocalClient[], people: GPerson[]): { patches: Patch[]; warnings: Warning[]; autoUpdated: number };
export async function fetchGooglePeople(accessToken: string, fetchImpl?: typeof fetch): Promise<GPerson[]>; // em google.ts, personFields=names,phoneNumbers
```
Tests (assert exact patches/warnings): auto nome; aviso nome editado; Bubbly já igual; telefone auto; telefone em conflito ignorado; legado nome igual liga em silêncio; legado nome diferente liga e avisa; contato apagado; telefone repetido entre clientes liga só a primeira; contato com vários telefones.

### Task 2: migration, schema e `syncGoogleContacts`
**Files:** Create `src/db/migrations/0127_client_google_link.sql`, `src/features/contacts/google-sync.ts`; Modify `src/db/schema.ts` (clients: `googleContactId`, `googleName`, `googlePhone`); Test `tests/db/google-sync.test.ts`.

**Interfaces:** `syncGoogleContacts(tx: Tx, people: GPerson[], write: boolean): Promise<{ warnings: Warning[]; autoUpdated: number }>` — lê clientes não anonimizadas, roda `diffGoogle`, aplica patches se `write`; `applyGoogleChoice(tx, input: { clientId: string; accept: boolean; name?: string; phone?: string })` — accept grava name/phone e `google_*`; manter grava só `google_*`; telefone em conflito é ignorado.
Test db: vínculo gravado, auto update, manter não reaparece, conflito de telefone, isolamento por tenant.

### Task 3: server actions
**Files:** Modify `src/features/contacts/actions.ts`, `src/features/contacts/schema.ts` (`googleChoiceInput` zod, array 1..200).
`checkGoogleContacts(): Promise<ActionResult<{ warnings: Warning[]; autoUpdated: number }>>` — sem token ou sem escopo de contatos → ok vazio; erro → ok vazio + log. `resolveGoogleChanges(raw): Promise<ActionResult<{ done: number }>>` com guard de escrita e `revalidatePath("/clientes")`.

### Task 4: UI `GoogleChanges` em Clientes
**Files:** Create `src/features/contacts/GoogleChanges.tsx`; Modify `src/app/(app)/clientes/page.tsx` (render acima de `DueReturns`, só sem busca e sem filtro); Test `tests/unit/google-changes.test.tsx` (faixa fechada mostra contagem; Manter some com o item; throttle não chama a action duas vezes).
Visual segue a prancha (faixa `--read-bg`, botões Atualizar primário e Manter suave), `router.refresh()` após auto update ou decisão, toast pelo `sonner` já usado no app.

### Task 5: verificação
`pnpm typecheck && pnpm lint && pnpm test` (Postgres local `_test`), atualizar `docs/modulos/google.md` com a checagem.
