# Convite por código · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O convite da Equipe passa a valer só para a pessoa certa: link de uso único por 48 h, mais um código de 6 dígitos enviado ao contato cadastrado (WhatsApp, e-mail ou os dois), trava com 5 erros e avisa o gerente quando a pessoa entra.

**Architecture:** A tabela `team_invites` (0075, 0143) ganha contato, canal e o estado do código numa migration nova. Duas funções SECURITY DEFINER novas (`issue_invite_code`, `check_invite_code`) guardam envio e tentativas fora do `withTenant`; `accept_team_invite` passa a exigir o código conferido pela mesma conta. A conferência acontece **depois do login**, na tela "Entrar na equipe de X?" (motivo: só conta logada consegue disparar envio de código, o que corta abuso, e a aceitação continua atômica no banco). Regras puras em `src/features/team/invite.ts`; envio em `src/features/team/invite-code.ts`.

**Tech Stack:** Next.js (server actions), Drizzle/Postgres, Evolution (`sendDirect`), Resend (`sendEmail`), Vitest, Playwright.

**Spec:** prancha aprovada `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prancha-adicionar-colaborador.html` (passos 4 a 9 e a tabela "Como fica a segurança do convite") + opção 1 aprovada pelo Fernando em 20/12/2026 ("ok"). Memória: `bubbly-adicionar-colaborador.md`.

## Global Constraints

- Branch: `claude/convite-codigo`, a partir de `origin/main` (já contém o PR 473).
- Link: uso único, `INVITE_TTL_HOURS = 48`. Reenviar apaga o convite anterior (já é assim em `createInvite`).
- Código: 6 dígitos (`000000`–`999999`), vale `INVITE_CODE_TTL_MIN = 10` minutos, guardado só como hash `sha256(token + ":" + code)`.
- Tentativas: `INVITE_CODE_MAX_ATTEMPTS = 5` códigos errados por convite travam o convite (`locked_at`). Só o gerente destrava, reenviando.
- Envios do código: no máximo `INVITE_CODE_MAX_SENDS = 5` por convite, com `INVITE_CODE_RESEND_SECONDS = 60` entre um e outro.
- Canal do convite: `"whatsapp" | "email" | "both"`. Profissional continua com WhatsApp obrigatório (lembretes da agenda); e-mail é obrigatório só quando o canal é `email` ou `both`.
- Convite sem canal (`channel IS NULL`: convites antigos e o link avulso de `inviteMember`) não pede código. **Fora do escopo:** cards de papel Recepção/Gerente no cadastro completo (vai em plano próprio); `inviteMember` só passa a valer 48 h.
- Aprovação do gerente: não existe. Só aviso "Bia entrou na equipe" no sino e por push.
- Migration nova `src/db/migrations/0154_invite_code.sql` (0152 já está em `claude/boas-vindas` e `claude/bolha-suporte-base`; confira `git ls-tree` das branches `origin/claude/*` antes e use o próximo número livre). Migrations antigas não são editadas. Migration em produção só com OK do Fernando (o deploy aplica ao juntar).
- Textos em pt-BR, sem nome do Fernando. Cor só por token (regras do DS no projeto).
- Execução em Sonnet; nada de mexer em `.claude/liberar-migrations*` (arquivo solto de outra tarefa).

## Review Focus

1. Código errado 5 vezes: a 5ª resposta já é "convite travado" e a contagem **não** volta a zero quando a exceção desfaz a transação (por isso `check_invite_code` não usa RAISE). Teste em Task 2.
2. Pessoa com o link mas logada em outra conta: o código conferido por uma conta não serve para aceitar com outra (`code_verified_by`). Teste em Task 2.
3. Recarregar a tela não manda código de novo: o envio é só pelo botão, e o segundo envio antes de 60 s volta `INVITE_CODE_WAIT`. Testes em Tasks 2 e 5.
4. WhatsApp do salão desconectado com canal `both`: o código sai pelo e-mail e a tela diz para onde foi; com os dois falhando, erro claro e o envio não conta como tentativa. Teste em Task 3.
5. Convite antigo (sem canal) aberto depois do deploy continua entrando sem código, e convite de 7 dias antigo não ganha 48 h retroativas. Teste em Task 2.

---

### Task 1: Regras puras do convite e do código

**Files:**
- Modify: `src/features/team/invite.ts`
- Modify: `src/lib/errors.ts`
- Test: `tests/unit/invite.test.ts`

**Interfaces:**
- Produces:
  - `INVITE_TTL_HOURS = 48`, `INVITE_CODE_TTL_MIN = 10`, `INVITE_CODE_MAX_ATTEMPTS = 5`, `INVITE_CODE_MAX_SENDS = 5`, `INVITE_CODE_RESEND_SECONDS = 60` (remove `INVITE_TTL_DAYS`; troque os usos).
  - `inviteExpiresAt(now: Date): Date` → `now + 48 h`.
  - `type InviteChannel = "whatsapp" | "email" | "both"`.
  - `newInviteCode(): string` (6 dígitos com zeros à esquerda, `crypto.randomInt(0, 1_000_000)`).
  - `isInviteCode(v: string): boolean` (`/^\d{6}$/`).
  - `hashInviteCode(token: string, code: string): string` (sha256 hex de `${token}:${code}`, `node:crypto`).
  - `maskPhone(e164: string): string` → `"+5511987651234"` vira `"(11) •••••-1234"`.
  - `maskEmail(email: string): string` → `"bia.souza@gmail.com"` vira `"b•••@gmail.com"`.
  - `inviteMessage(...)`: os dois textos passam a dizer "O convite vale 48 horas." / "(vale 48 horas)" e o completo ganha a linha `\nNa hora de entrar, a Bubbly manda um código para este contato.`
  - `inviteEmail(p: { link: string; salon: string; name: string; profession: string | null }): Email` (tipo `Email` de `@/lib/email`), assunto `Convite para a equipe do ${salon} no Bubbly`.
  - `inviteCodeMessage(code: string, salon: string): string` → `Seu código para entrar na equipe do *${salon}* no Bubbly: *${code}*\n\nVale 10 minutos. Não passe para ninguém.`
  - `inviteCodeEmail(code: string, salon: string): Email`, assunto `Seu código: ${code}`.
  - `InviteState` ganha `"locked"`; `inviteState(row: { expiresAt: Date; usedAt: Date | null; lockedAt?: Date | null } | null, now)` devolve `"locked"` depois de `"used"` e antes de `"expired"`.
  - Erros novos em `ERROR_MESSAGES` (texto exato):
    - `INVITE_LOCKED: "Esse convite travou depois de 5 códigos errados. Peça um novo convite ao estabelecimento."`
    - `INVITE_CODE_WRONG: "Código errado. Confira a mensagem e tente de novo."`
    - `INVITE_CODE_EXPIRED: "Esse código venceu. Peça um código novo."`
    - `INVITE_CODE_REQUIRED: "Digite o código de 6 dígitos que a Bubbly mandou."`
    - `INVITE_CODE_WAIT: "Aguarde um minuto para pedir outro código."`
    - `INVITE_CODE_LIMIT: "Você já pediu 5 códigos. Peça um novo convite ao estabelecimento."`
    - `INVITE_CODE_SEND_FAILED: "Não conseguimos mandar o código agora. Tente de novo em instantes."`

- [ ] **Step 1: Write the failing tests** em `tests/unit/invite.test.ts` (acrescente; ajuste os que esperam 7 dias):

```ts
it("convite vale 48 horas", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  expect(inviteExpiresAt(now).toISOString()).toBe("2026-12-22T12:00:00.000Z");
});
it("código tem 6 dígitos", () => {
  for (let i = 0; i < 200; i++) expect(newInviteCode()).toMatch(/^\d{6}$/);
  expect(isInviteCode("12345")).toBe(false);
  expect(isInviteCode("12a456")).toBe(false);
});
it("hash do código depende do token", () => {
  expect(hashInviteCode("tokA", "123456")).not.toBe(hashInviteCode("tokB", "123456"));
  expect(hashInviteCode("tokA", "123456")).toBe(hashInviteCode("tokA", "123456"));
});
it("mascara contato", () => {
  expect(maskPhone("+5511987651234")).toBe("(11) •••••-1234");
  expect(maskEmail("bia.souza@gmail.com")).toBe("b•••@gmail.com");
});
it("estado travado", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const exp = new Date("2026-12-21T12:00:00Z");
  expect(inviteState({ expiresAt: exp, usedAt: null, lockedAt: now }, now)).toBe("locked");
});
it("mensagem fala em 48 horas e no código", () => {
  const m = inviteMessage("https://x/convite/t", "Studio Lua", "Bia Souza", { profession: "Manicure", email: "bia@x.com" });
  expect(m).toContain("48 horas");
  expect(m).toContain("código");
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/invite.test.ts` → FAIL (funções não existem).
- [ ] **Step 3: Implement** as interfaces acima em `invite.ts` e os erros em `errors.ts` (`ErrorCode` é derivado das chaves; confira).
- [ ] **Step 4: Run** `npx vitest run tests/unit/invite.test.ts tests/unit/invite-result.test.tsx` → PASS. Rode `npx tsc --noEmit` para achar usos de `INVITE_TTL_DAYS`.
- [ ] **Step 5: Commit** `git commit -m "Convite: regras de 48 h, código de 6 dígitos e máscaras"`

### Task 2: Banco — migration 0154 e funções do código

**Files:**
- Create: `src/db/migrations/0154_invite_code.sql`
- Modify: `src/db/schema.ts` (`teamInvites`)
- Test: `tests/db/team-invites.test.ts`

**Interfaces:**
- Produces (colunas novas em `team_invites`, todas nulas por padrão salvo indicado):
  `phone_e164 text`, `channel text CHECK (channel IN ('whatsapp','email','both'))`, `code_hash text`, `code_expires_at timestamptz`, `code_sent_at timestamptz`, `code_sends int NOT NULL DEFAULT 0`, `code_attempts int NOT NULL DEFAULT 0`, `code_verified_by text`, `locked_at timestamptz`. No Drizzle: `phoneE164`, `channel` (`$type<InviteChannel>()`), `codeHash`, `codeExpiresAt`, `codeSentAt`, `codeSends`, `codeAttempts`, `codeVerifiedBy`, `lockedAt`.
- `team_invite_preview(p_hash)`: DROP + CREATE com as colunas atuais (veja 0143) **mais** `phone_e164 text, channel text`; `state` ganha `'locked'` (ordem: used → locked → expired → valid).
- `issue_invite_code(p_hash text, p_code_hash text) RETURNS TABLE (tenant_id uuid, tenant_name text, phone_e164 text, email text, channel text)`, SECURITY DEFINER, `search_path = public, pg_temp`, REVOKE PUBLIC / GRANT `app_user`. Erros por RAISE: `INVITE_INVALID`, `INVITE_USED`, `INVITE_EXPIRED`, `INVITE_LOCKED`, `INVITE_CODE_WAIT` (último envio < 60 s), `INVITE_CODE_LIMIT` (`code_sends >= 5`). Convite sem canal → `INVITE_INVALID`. No sucesso: `code_hash = p_code_hash`, `code_expires_at = now() + 10 min`, `code_sent_at = now()`, `code_sends + 1`, `code_verified_by = NULL`.
- `check_invite_code(p_hash text, p_code_hash text, p_user text) RETURNS text` — **sem RAISE** (a contagem precisa ficar gravada). Devolve `'ok' | 'wrong' | 'locked' | 'expired_code' | 'no_code' | 'invalid'`. Errado: `code_attempts + 1`; ao chegar em 5, `locked_at = now()` e devolve `'locked'`. Certo e no prazo: `code_verified_by = p_user`, devolve `'ok'`. Convite usado/expirado/inexistente: `'invalid'`.
- `undo_invite_code(p_hash text) RETURNS void`, SECURITY DEFINER: `code_hash = NULL, code_sent_at = NULL, code_sends = greatest(code_sends - 1, 0)` (envio que não saiu por canal nenhum não conta).
- `accept_team_invite(p_hash, p_user)`: CREATE OR REPLACE com o corpo da 0075 e duas regras novas antes do INSERT: `locked_at IS NOT NULL` → `INVITE_LOCKED`; `channel IS NOT NULL AND code_verified_by IS DISTINCT FROM p_user` → `INVITE_CODE_REQUIRED`. O `UPDATE ... SET used_at` do início passa a filtrar também `locked_at IS NULL`.
- Não mexa em `expires_at` dos convites existentes.

- [ ] **Step 1: Write the failing tests** em `tests/db/team-invites.test.ts`, seguindo os helpers já usados no arquivo para criar salão, profissional, usuário e convite (grave `channel`/`phone_e164` direto no insert). Casos:
  - `issue_invite_code` duas vezes seguidas → a segunda lança `INVITE_CODE_WAIT`; com `code_sent_at` recuado 61 s e `code_sends = 5` → `INVITE_CODE_LIMIT`.
  - `check_invite_code` com código errado 4 vezes → `'wrong'` e `code_attempts = 4`; a 5ª → `'locked'`, `locked_at` preenchido; depois disso o certo → `'locked'`.
  - Código certo vencido (`code_expires_at` no passado) → `'expired_code'`.
  - Conferido pela conta A, `accept_team_invite(hash, B)` → `INVITE_CODE_REQUIRED`; `accept_team_invite(hash, A)` → cria o vínculo.
  - Convite com canal sem conferir → `INVITE_CODE_REQUIRED` e `used_at` continua nulo.
  - Convite sem canal (antigo) → aceita sem código.
  - `team_invite_preview` de convite travado → `state = 'locked'`, e devolve `phone_e164`/`channel`.
- [ ] **Step 2: Run** `npx vitest run tests/db/team-invites.test.ts` (banco local: `bubbly-local-db` na porta 5451, `DATABASE_URL` por env; veja a memória `bubbly-teste-local`) → FAIL.
- [ ] **Step 3: Write** a migration e atualize `schema.ts`.
- [ ] **Step 4: Run** `npx vitest run tests/db/team-invites.test.ts tests/db/invite-signup.test.ts tests/db/team-add-full.test.ts` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Convite: código, tentativas e trava no banco (0154)"`

### Task 3: Servidor — pedir e conferir o código

**Files:**
- Create: `src/features/team/invite-code.ts`
- Modify: `src/features/team/invite-server.ts` (preview com `phoneE164`, `channel`, `state` com `"locked"`)
- Modify: `src/features/team/invite-accept.ts` (`INVITE_CODES` ganha `INVITE_LOCKED`, `INVITE_CODE_REQUIRED`)
- Modify: `src/features/team/actions.ts` (`requestInviteCode`, `confirmInvite`, `startInvite` recusa `locked`)
- Test: `tests/db/invite-code.test.ts`

**Interfaces:**
- Consumes: Task 1 (`newInviteCode`, `hashInviteCode`, `inviteCodeMessage`, `inviteCodeEmail`, `maskPhone`, `maskEmail`), Task 2 (funções SQL).
- Produces:
  - `type CodeSendPorts = { whatsapp: (tenantId: string, phoneE164: string, text: string) => Promise<boolean>; email: (mail: Email) => Promise<boolean> }` e `defaultCodePorts` (WhatsApp pela instância do salão, como `sendInviteWhatsapp` mas sem gravar `delivery`; e-mail por `sendEmail`).
  - `issueInviteCode(token: string, ports?: CodeSendPorts): Promise<ActionResult<{ sentTo: string[] }>>` — gera o código, chama `issue_invite_code`, envia pelos canais do convite; `sentTo` são os contatos mascarados que receberam (ex.: `["WhatsApp (11) •••••-1234", "b•••@gmail.com"]`). Nenhum canal saiu → chama `undo_invite_code` (Task 2) e devolve `fail("INVITE_CODE_SEND_FAILED")`. O throttle vem antes do envio, por isso grava primeiro e desfaz na falha.
  - `verifyInviteCode(token: string, code: string, userId: string): Promise<ActionResult>` — mapeia `'wrong'→INVITE_CODE_WRONG`, `'locked'→INVITE_LOCKED`, `'expired_code'→INVITE_CODE_EXPIRED`, `'no_code'→INVITE_CODE_REQUIRED`, `'invalid'→INVITE_INVALID`.
  - Server action `requestInviteCode(token: string): Promise<ActionResult<{ sentTo: string[] }>>` — exige sessão (`requireSession`).
  - `confirmInvite(token: string, code?: string)`: se o preview tem `channel`, exige `isInviteCode(code)` (senão `INVITE_CODE_REQUIRED`), chama `verifyInviteCode` e só então `acceptInvite`. O cookie do convite só sai quando aceita ou quando o erro é final (`INVITE_LOCKED`, `INVITE_USED`, `INVITE_EXPIRED`, `INVITE_INVALID`); com código errado a pessoa tenta de novo.
  - O aviso de entrada é ligado na Task 6.

- [ ] **Step 1: Write the failing tests** em `tests/db/invite-code.test.ts` com portas falsas:
  - canal `both`, WhatsApp falha e e-mail sai → `ok`, `sentTo` só com o e-mail mascarado.
  - os dois falham → `INVITE_CODE_SEND_FAILED`, `code_sends` volta ao valor anterior e um novo pedido imediato não recebe `INVITE_CODE_WAIT`.
  - o texto enviado contém o mesmo código cujo hash ficou no banco (capture pela porta falsa e confira com `verifyInviteCode` → `ok`).
  - `verifyInviteCode` com `"000000"` errado → `INVITE_CODE_WRONG`.
- [ ] **Step 2: Run** `npx vitest run tests/db/invite-code.test.ts` → FAIL.
- [ ] **Step 3: Implement** `invite-code.ts` e as actions.
- [ ] **Step 4: Run** `npx vitest run tests/db/invite-code.test.ts tests/unit/invite-confirm.test.ts tests/db/team-invites.test.ts` → PASS (ajuste `invite-confirm.test.ts` para a assinatura nova).
- [ ] **Step 5: Commit** `git commit -m "Convite: pedir e conferir o código no servidor"`

### Task 4: Criar o convite com canal e mandar por e-mail

**Files:**
- Modify: `src/features/team/core.ts` (`createInvite`)
- Modify: `src/features/team/actions.ts` (`addProfessionalFull`, `resendInvite`, `deliverInvite`, `InviteSendResult`)
- Modify: `src/features/team/NewProfessionalForm.tsx` (passo 4 "Enviar convite": escolha WhatsApp / E-mail / Os dois, prévia da mensagem, "O link vale uma vez e por 48 horas.")
- Modify: `src/features/team/InviteResult.tsx` (mostra para onde saiu; reenviar mantém o canal)
- Test: `tests/db/team-add-full.test.ts`, `tests/unit/invite-result.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`InviteChannel`, `inviteEmail`), Task 2 (colunas).
- Produces:
  - `createInvite(tx, tenantId, createdBy, target, professionalHasLogin, now, contact?: { email?: string | null; phoneE164?: string | null; channel?: InviteChannel | null })` — substitui o parâmetro `email`; grava `email`, `phone_e164`, `channel`. Chamadas de `inviteMember` passam sem `contact` (canal nulo).
  - `AddProfessionalInput` ganha `channel: InviteChannel` (zod `z.enum(["whatsapp","email","both"])`, padrão `"whatsapp"`). `email` ou `both` sem e-mail válido → `fail("VALIDATION", "email")`.
  - `resendInvite(professionalId, phone?, channel?: InviteChannel)` — sem `channel`, reusa o do convite anterior (leia antes de apagar) ou `"whatsapp"`.
  - `InviteSendResult` ganha `channel: InviteChannel` e `email: { status: "sent" | "failed" } | null`; `status` continua sendo o do WhatsApp (`"failed"` também quando o canal é só e-mail e o e-mail falhou).
  - `deliverInvite` manda WhatsApp quando o canal tem WhatsApp e `sendEmail(inviteEmail(...))` quando tem e-mail.

- [ ] **Step 1: Write the failing tests**: em `team-add-full.test.ts`, cadastro com `channel: "both"` grava `channel = 'both'`, `phone_e164` e `email` no convite e `expires_at` ≈ agora + 48 h; `channel: "email"` sem e-mail → `VALIDATION/email`; reenviar sem canal mantém `both`. Em `invite-result.test.tsx`, resultado com e-mail enviado mostra o texto `Convite enviado para b•••@gmail.com`.
- [ ] **Step 2: Run** `npx vitest run tests/db/team-add-full.test.ts tests/unit/invite-result.test.tsx` → FAIL.
- [ ] **Step 3: Implement**. A escolha do canal usa o mesmo controle segmentado que o formulário já usa (procure no próprio `NewProfessionalForm`/DS antes de criar outro).
- [ ] **Step 4: Run** os dois testes → PASS.
- [ ] **Step 5: Commit** `git commit -m "Convite: canal WhatsApp, e-mail ou os dois no cadastro"`

### Task 5: Tela do convite — "Confirma que é você"

**Files:**
- Create: `src/app/convite/[token]/InviteCode.tsx`
- Modify: `src/app/convite/[token]/page.tsx`, `src/app/convite/[token]/InviteConfirm.tsx`
- Test: `tests/unit/invite-code.test.tsx`, `tests/unit/invite-confirm.test.ts`

**Interfaces:**
- Consumes: Task 3 (`requestInviteCode`, `confirmInvite(token, code)`), Task 1 (`maskPhone`, `maskEmail`).
- Produces: `InviteCode({ token, contacts }: { token: string; contacts: string[] })`, onde `contacts` já vem mascarado do servidor (nunca mande o telefone inteiro ao cliente).

Comportamento (passos 6 e 7 da prancha):
- Logado + convite válido com canal: título `Entrar na equipe de {salon}?`, texto `Para confirmar que é você, a Bubbly manda um código de 6 dígitos para {contatos unidos por " e "}.`, botão `Enviar código`. Nada é enviado sem o toque.
- Depois do envio: campo de 6 dígitos (`inputMode="numeric"`, `autoComplete="one-time-code"`, `maxLength={6}`), botão `Entrar na equipe`, link `Mandar outro código` desabilitado com contagem `Mandar outro código em 0:59` até 60 s.
- Erro de código errado mostra `ERROR_MESSAGES.INVITE_CODE_WRONG` e mantém o campo; `INVITE_LOCKED` troca a tela pelo aviso de travado com `InviteLeave label="Continuar"`.
- `page.tsx`: `invite.state === "locked"` vira `problem = ERROR_MESSAGES.INVITE_LOCKED`. Sem canal, segue o `InviteConfirm` de hoje. Sem login, a tela de hoje ganha a linha `Depois de entrar, você confirma com um código enviado para {contatos}.` quando há canal.
- `EmailMismatch` continua valendo antes do código (confira o e-mail antes de mandar código).

- [ ] **Step 1: Write the failing tests** (`invite-code.test.tsx`, Testing Library, actions mockadas como em `invite-mismatch.test.tsx`): não chama `requestInviteCode` ao montar; depois de "Enviar código" aparece o campo e "Mandar outro código" fica desabilitado; código com 5 dígitos não chama `confirmInvite` e mostra `INVITE_CODE_REQUIRED`; resposta `INVITE_CODE_WRONG` mostra a mensagem e mantém o campo.
- [ ] **Step 2: Run** `npx vitest run tests/unit/invite-code.test.tsx` → FAIL.
- [ ] **Step 3: Implement**, com as skills `webcode-interface-craft` e tokens do projeto (sem cor solta, foco visível, toque ≥ 44 px).
- [ ] **Step 4: Run** `npx vitest run tests/unit/invite-code.test.tsx tests/unit/invite-confirm.test.ts tests/unit/invite-mismatch.test.tsx` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Convite: tela do código antes de entrar na equipe"`

### Task 6: Aviso "entrou na equipe" e convite travado na Equipe

**Files:**
- Create: `src/features/team/invite-joined.ts`
- Modify: `src/features/notifications/core.ts` (`joinedAvisos`), `src/components/nav/NotificationBell.tsx`
- Modify: `src/features/team/core.ts` (`listPendingInvites` traz `lockedAt`; travado conta como pendente para aparecer na lista mesmo antes de expirar)
- Modify: a linha do convite pendente na Equipe (`TeamRow.tsx`/`TeamList.tsx`, onde hoje aparece "Aguardando")
- Modify: `src/features/team/actions.ts` (`confirmInvite` chama o aviso)
- Test: `tests/unit/notifications.test.ts`, `tests/db/avisos-profissional.test.ts` (ou um novo `tests/db/invite-joined.test.ts`)

**Interfaces:**
- Produces:
  - `joinedAvisos(rows: { id: string; name: string; usedAt: Date }[], now: Date): Aviso[]` — tom `"success"`, título `${primeiro nome} entrou na equipe`, link `/equipe`; só convites usados nas últimas 72 h.
  - `listRecentJoins(tx: Tx, now: Date): Promise<{ id: string; name: string; usedAt: Date }[]>` em `invite-joined.ts` (lê `team_invites` usados com `professionals.display_name`; gerente/recepção sem profissional usam `"Gerente"`/`"Recepção"`).
  - `notifyInviteJoined(tenantId: string, name: string): Promise<void>` — push para quem tem `team.manage`, no padrão de `src/features/contacts/share-actions.ts` (`sendToAll` + `pushFromEnv`); nunca lança (falha só vai para o log).
  - O sino só carrega `joinedAvisos` para quem pode `team.manage`.
  - Linha da Equipe com convite travado: selo `Convite travado` em tom de alerta e as ações já existentes `Reenviar` e `Cancelar`.

- [ ] **Step 1: Write the failing tests**: `joinedAvisos` ignora convite usado há 73 h e gera `Bia entrou na equipe` para `Bia Souza` usado há 1 h; `listRecentJoins` traz só usados do salão ativo (RLS); `notifyInviteJoined` com push quebrado não lança.
- [ ] **Step 2: Run** os testes → FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** `npx vitest run tests/unit/notifications.test.ts tests/db/invite-joined.test.ts` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Convite: aviso de entrada e convite travado na Equipe"`

### Task 7: Verificação final e PR

**Files:**
- Modify: `tests/e2e/equipe.spec.ts` (fluxo: cadastrar com canal "Os dois", abrir o link logado com outra conta de teste, pedir código, digitar o código capturado do log de e-mail local `[email de teste]`, entrar; e o caso 5 erros → travado)

- [ ] **Step 1:** `npm run typecheck` → sem erros.
- [ ] **Step 2:** `npm run lint` → sem erros.
- [ ] **Step 3:** `npm test` → tudo verde (banco local ligado).
- [ ] **Step 4:** `npx playwright test tests/e2e/equipe.spec.ts --trace off` → verde. Se o e2e depender do Fernando para rodar (como na Ayumi), registre e siga.
- [ ] **Step 5:** Rodar o app local (memória `bubbly-teste-local`) e tirar prints de: passo 4 do cadastro, tela "Enviar código", campo do código, convite travado, aviso no sino. Prints em `prints-convite-codigo/`, fora do commit.
- [ ] **Step 6:** Push de `claude/convite-codigo` e PR em rascunho para `main`, com os prints e a nota "migration 0154 aplica no deploy ao juntar". Juntar só com OK do Fernando.
