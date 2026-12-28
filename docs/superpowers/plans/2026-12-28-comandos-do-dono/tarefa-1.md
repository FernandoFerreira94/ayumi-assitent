# Tarefa 1: banco e número do dono

**Files:**
- Create: `src/db/migrations/0179_owner_commands.sql`, `src/features/comandos-dono/owner.ts`, `src/features/comandos-dono/admin-actions.ts`, `src/features/comandos-dono/ui/OwnerPhoneForm.tsx`
- Modify: `src/db/schema.ts` (só se as tabelas da plataforma vizinhas estiverem lá), `src/features/admin/audit.ts`, `src/app/admin/suporte/page.tsx`
- Test: `tests/unit/comandos-dono-owner.test.ts`, `tests/unit/comandos-dono-form.test.tsx`, `tests/db/comandos-dono.test.ts`

**Interfaces, Produces:**
- `sameOwnerPhone(phoneDigits: string, savedE164: string): boolean`
- `getOwner(): Promise<{ phone: string; userId: string } | null>` (nunca lança; erro = `null`)
- `saveOwnerPhone(input: { phone: string }): Promise<ActionResult<{ noticeSent: boolean }>>`, `disableOwnerCommands(): Promise<ActionResult>`

**Migration** (RLS e policies no padrão da `0157`: `ENABLE` + `FORCE`, `tenant_isolation` para `app_user` onde há `tenant_id`, `server_owner`; sem GRANT; rollback no cabeçalho):
- `platform_support_contact`: `owner_phone_e164 text` com o mesmo CHECK de `phone_e164`, `owner_user_id text`; CHECK de que os dois são nulos ou preenchidos juntos.
- `platform_leads`: `id uuid pk`, `name text not null` (1 a 80), `phone_e164 text`, `email text`, `note text` (até 300), `tenant_id uuid references tenants on delete cascade`, `grant_days int check (1..90)`, `granted_at`, `grant_applied_at`, `welcomed_at`, `created_at`, `updated_at`. CHECK telefone ou e-mail. Índices únicos parciais em `phone_e164` e `lower(email)`.
- `owner_wa_requests`: `id uuid pk`, `message_id text unique not null`, `phone text not null`, `payload jsonb not null`, `status text` em `draft|pending|done|canceled|expired`, `result jsonb`, `expires_at timestamptz not null`, `created_at`, `decided_at`. Índice único parcial `(phone) where status in ('draft','pending')`.

- [ ] **1. Testes que falham**
```ts
expect(sameOwnerPhone("5511988887777", "+5511988887777")).toBe(true);
expect(sameOwnerPhone("551188887777", "+5511988887777")).toBe(true);  // WhatsApp sem o nono dígito
expect(sameOwnerPhone("11988887777", "+5511988887777")).toBe(false);  // sem 55 = outro país
expect(sameOwnerPhone("5511988887776", "+5511988887777")).toBe(false);
```
Banco: `getOwner` devolve `null` sem número, com número de quem não está em `ADMIN_USER_IDS` e depois de desligar; devolve o par depois de salvar. `app_user` não lê nenhuma das tabelas.
Formulário: salvar com número inválido mostra "Confira o número com DDD."; com `noticeSent: false` mostra "Número salvo, mas o aviso não chegou a sair. Confira a conexão do WhatsApp."
- [ ] **2.** `pnpm vitest run tests/unit/comandos-dono-owner.test.ts tests/unit/comandos-dono-form.test.tsx tests/db/comandos-dono.test.ts`: FAIL.
- [ ] **3. Implementar.** `sameOwnerPhone` exige `55` no início e 12 ou 13 dígitos, depois compara `phoneKey`. `getOwner` confere `isPlatformAdmin(owner_user_id)`. As actions usam `requireAdmin`, validam com `parseSupportPhone`, recusam o próprio número do suporte (`VALIDATION`, `phone`) e gravam `owner_phone_changed` ("Trocou o número que dá comandos") e `owner_commands_off` ("Desligou os comandos pelo WhatsApp"), sem telefone. `disable` anula as duas colunas e cancela o pedido aberto. Depois de salvar, `supportMessaging()` manda: "Oi! Eu sou a Bubbly 🫧 Este número agora pode me dar comandos: salvar contato, liberar dias grátis e mandar boas-vindas."
- [ ] **4. Tela:** bloco "Comandos pelo meu WhatsApp" (`AdminBlock`), no molde do `SupportPhoneForm`, com "Salvar" e, se ligado, "Desligar". Ajuda: "Só este número pode me dar comandos. Dias grátis e mensagens sempre pedem o seu sim."
- [ ] **5.** Mesmo comando: PASS. Commit `feat(suporte): número do dono para comandos`.
