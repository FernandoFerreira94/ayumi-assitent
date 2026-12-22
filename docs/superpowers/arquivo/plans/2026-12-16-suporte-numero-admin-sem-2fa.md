# Número de suporte no /admin e entrada só com o login: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o dono troca o WhatsApp do suporte em `/admin/suporte`, sem deploy, e entra no `/admin` só com o login, sem código do app autenticador.

**Architecture:** uma tabela de linha única (`platform_support_contact`) guarda o número, lida e escrita só pelo servidor como dono do banco. Se a linha ou a tabela não existir, vale o número padrão do código. O `requireAdmin` passa a exigir só sessão e `ADMIN_USER_IDS`; saem as telas e actions do código.

**Tech Stack:** Next.js 16, React 19, Drizzle/Postgres, Better Auth, zod, Vitest, Playwright.

**Spec:** desenho aprovado pelo Fernando na thread em 16/12/2026 (opção 1, campo no banco; "pode mudar tudo para 12992184940"; "e ok"). Não há arquivo de spec separado; as decisões estão todas abaixo.

## Global Constraints

- Número novo: `12992184940` = `+5512992184940` = `(12) 99218-4940`. O antigo, `5512997041551`, sai do app e do site.
- O site (`site/public`) é estático: o número fica no HTML e **não** acompanha o campo do /admin.
- `/admin` continua fechado: sem login = 404 pelo `proxy.ts`; logado fora de `ADMIN_USER_IDS` = `notFound()`.
- O plugin `twoFactor` do Better Auth, o passo "Código de acesso" do `LoginForm` e as colunas/tabelas do 2FA **ficam**. Assim, entrar com e-mail e senha na conta do dono ainda pede o código; entrar com o Google não pede nada.
- Nenhuma migration destrutiva: `admin_step_up` e `"twoFactor"` ficam no banco, sem uso novo.
- Migration só é criada depois de o Fernando liberar, e só roda em banco `_test`. Produção é com OK dele.
- Textos em pt-BR; erro só pelo catálogo `src/lib/errors.ts`; nunca registrar o telefone em log nem no `target` do `admin_audit_log`.
- Campo com fonte de 16px ou mais e toque de 44px ou mais. Toda ação mostra carregando, erro e sucesso.
- Sem dependência nova.
- Execução em sequência, na mesma sessão, **sem revisor separado** (regra do Fernando de 13/12): a conferência é a própria checagem da Task 4 (tipos, lint, testes).

## Review Focus

1. Código no ar antes da migration: a tela de suporte do salão abre com o número padrão, sem erro (Task 1).
2. Número colado como `+55 12 99218-4940` ou `5512992184940`: salva certo, sem a máscara cortar dígitos (Tasks 1 e 2).
3. Número impossível (`(00) 99218-4940`, 11 dígitos sem o 9, campo vazio): recusa e mantém o atual (Tasks 1 e 2).
4. Logado que não é admin chamando a action de salvar direto: 404 e nada gravado (Task 2).
5. Dono que nunca ativou o 2FA, ou cujo código venceu, abre o `/admin` e exporta o CSV direto (Task 3).

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/db/migrations/0147_platform_support_contact.sql` (novo) | tabela de linha única |
| `src/features/support/contact-rules.ts` (novo) | padrão, validação e link, puro |
| `src/features/support/contact.ts` (novo) | lê e grava no banco |
| `src/features/support/ui/SupportPhoneForm.tsx` (novo) | campo no /admin |
| `src/features/support/admin-actions.ts` | action `saveSupportPhone` |
| `src/app/admin/suporte/page.tsx`, `src/app/(app)/ajustes/suporte/page.tsx` | mostram o campo e usam o número |
| `site/public/index.html`, `site/public/barbearia.html` | número novo |
| `src/features/admin/guard.ts` | só login + `ADMIN_USER_IDS` |
| `src/features/admin/step-up.ts` → `src/features/admin/sessions.ts` | sobra só "Aparelhos conectados" |

## Preparação

- [ ] Criar a pasta de trabalho a partir da main atual: `git fetch origin main` e `git worktree add ../ayumi-suporte-admin -b claude/suporte-numero-admin origin/main`. A pasta `ayumi-assitent` está em outra branch, com arquivos sem commit: não mexer nela.
- [ ] Na pasta nova, `pnpm install`.
- [ ] Pedir ao Fernando a liberação das migrations e esperar. O arquivo de liberação é dele: não criar, nem contornar a trava.
- [ ] Conferir o próximo número livre de migration na main e nas branches abertas. Em 16/12 o maior era 0146 (usado duas vezes), então é **0147**; se alguém pegou, usar o seguinte e trocar o nome em todo o plano.

---

### Task 1: Número guardado no banco e usado pela tela do salão e pelo site

**Files:**
- Create: `src/db/migrations/0147_platform_support_contact.sql`, `src/features/support/contact-rules.ts`, `src/features/support/contact.ts`
- Modify: `src/app/(app)/ajustes/suporte/page.tsx:14`, `site/public/index.html:326`, `site/public/barbearia.html:316`
- Test: `tests/unit/support-contact.test.ts`, `tests/db/support-contact.test.ts`

**Interfaces:**
- Consumes: `toE164` de `@/lib/phone`; `getDb` de `@/db/client`; `log`, `errCode` de `@/lib/log`.
- Produces:
  - `contact-rules.ts`: `DEFAULT_SUPPORT_PHONE: "+5512992184940"`; `parseSupportPhone(raw: string): string | null` (E.164 ou null); `supportWhatsappUrl(e164: string, text: string): string`
  - `contact.ts`: `getSupportPhone(): Promise<string>` (nunca lança); `setSupportPhone(e164: string, userId: string): Promise<void>`

- [ ] **Step 1: Teste unitário que falha**

```ts
import { describe, expect, it } from "vitest";
import { DEFAULT_SUPPORT_PHONE, parseSupportPhone, supportWhatsappUrl } from "@/features/support/contact-rules";

describe("número do suporte", () => {
  it("padrão é o número novo", () => expect(DEFAULT_SUPPORT_PHONE).toBe("+5512992184940"));
  it.each(["12992184940", "(12) 99218-4940", "+55 12 99218-4940", "5512992184940"])("aceita %s", (v) =>
    expect(parseSupportPhone(v)).toBe("+5512992184940"));
  it("aceita fixo (WhatsApp Business)", () => expect(parseSupportPhone("(12) 3456-7890")).toBe("+551234567890"));
  it.each(["", "99218-4940", "(00) 99218-4940", "(12) 89218-4940", "(12) 9218-4940", "+1 415 555 2671", "abc"])(
    "recusa %j", (v) => expect(parseSupportPhone(v)).toBeNull());
  it("monta o link com o texto codificado", () =>
    expect(supportWhatsappUrl("+5512992184940", "Olá! Preciso")).toBe("https://wa.me/5512992184940?text=Ol%C3%A1!%20Preciso"));
});
```

- [ ] **Step 2: Rodar e ver falhar.** `pnpm vitest run tests/unit/support-contact.test.ts` → FAIL, módulo não existe.
- [ ] **Step 3: Implementar `contact-rules.ts`.** `parseSupportPhone` = `toE164` e depois `/^\+55[1-9]{2}(9\d{8}|[2-5]\d{7})$/` (DDD sem zero; celular com 9 ou fixo).
- [ ] **Step 4: Rodar e ver passar.** Mesmo comando → PASS.
- [ ] **Step 5: Escrever a migration**

```sql
-- 0147 · WhatsApp do suporte, editado em /admin/suporte. Linha única.
-- Sem GRANT para app_user: só o servidor lê e escreve. Sem linha = número padrão do código.
CREATE TABLE platform_support_contact (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  phone_e164 text NOT NULL CHECK (phone_e164 ~ '^\+55[0-9]{10,11}$'),
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

Não vai para `src/db/schema.ts`: as tabelas de plataforma (`platform_notices`, `admin_audit_log`) também não estão lá e são lidas por SQL.

- [ ] **Step 6: Teste de banco que falha** em `tests/db/support-contact.test.ts`, no molde de `tests/db/admin-access.test.ts` (`assertTestDatabase`, `describe.skip` sem `DATABASE_URL`), apagando a linha antes de cada caso:
  - `"sem linha, devolve o número padrão"`: `getSupportPhone()` → `"+5512992184940"`
  - `"grava e troca mantendo uma linha só"`: grava `+5511987654321` e depois `+5512992184940`; a leitura devolve o último, `count(*)` = 1 e `updated_by` é quem gravou
  - `"tabela ausente (código no ar antes da migration) devolve o padrão"`: `alter table platform_support_contact rename to platform_support_contact_x`, confere o padrão e desfaz em `finally`
  - `"app_user não lê"`: `set local role app_user` + select → rejeita com `/permission denied/`
- [ ] **Step 7: Aplicar a migration no banco `_test` e ver falhar.** Conferir antes que `DATABASE_URL` aponta para um banco terminado em `_test` (o `.env.local` aponta para produção). `pnpm vitest run tests/db/support-contact.test.ts` → FAIL, `contact.ts` não existe.
- [ ] **Step 8: Implementar `contact.ts`** (`server-only`). `getSupportPhone` captura qualquer erro, registra `log("warn", "support_phone_read_failed", errCode(e))` e devolve o padrão. `setSupportPhone` é `insert ... on conflict (id) do update` e deixa o erro subir.
- [ ] **Step 9: Rodar e ver passar.** Mesmo comando → PASS.
- [ ] **Step 10: Ligar a tela e o site.** Em `ajustes/suporte/page.tsx`, apagar a constante `WHATSAPP` e usar `supportWhatsappUrl(await getSupportPhone(), "Olá! Preciso de ajuda com o Bubbly.")`, lido em paralelo com o `withTenant`. Nos dois HTML, trocar só `5512997041551` por `5512992184940`.
- [ ] **Step 11: Conferir que o antigo saiu.** `git grep -n 5512997041551 -- src site` → nenhum resultado. O número em `tests/unit/pix-brcode.test.ts` é só exemplo de chave Pix e fica.
- [ ] **Step 12: Commit.** `feat: WhatsApp do suporte guardado no banco, com o número novo`

---

### Task 2: Campo do número em /admin/suporte

**Files:**
- Create: `src/features/support/ui/SupportPhoneForm.tsx`
- Modify: `src/features/support/admin-actions.ts`, `src/features/admin/audit.ts`, `src/app/admin/suporte/page.tsx`
- Test: `tests/db/support-contact.test.ts`, `tests/unit/support-phone-form.test.tsx`, `tests/e2e/admin.spec.ts`

**Interfaces:**
- Consumes: `parseSupportPhone`, `getSupportPhone`, `setSupportPhone` (Task 1); `requireAdmin`; `maskPhone`, `phoneLabel`.
- Produces: `saveSupportPhone(input: { phone: string }): Promise<ActionResult>`; `SupportPhoneForm({ current }: { current: string })` (`current` em E.164); ação de registro `"support_phone_changed"`, rótulo `"Trocou o WhatsApp do suporte"`.

- [ ] **Step 1: Testes da action que falham**, em `tests/db/support-contact.test.ts`, com os mocks de sessão e navegação de `tests/db/admin-guard.test.ts` e `next/cache` simulado. Até a Task 3, o admin do teste precisa de `twoFactorEnabled: true` e de uma linha em `admin_step_up`:
  - `"quem não é admin recebe 404 e nada é gravado"`: rejeita com `NOT_FOUND`; tabela vazia
  - `"número inválido é recusado e o atual fica"`: com `+5512992184940` gravado, `{ phone: "(00) 99218-4940" }` → `{ ok: false, code: "VALIDATION", field: "phone" }`; leitura inalterada
  - `"número válido grava e registra sem o telefone"`: `{ phone: "(11) 98765-4321" }` → `ok: true`; leitura `+5511987654321`; uma linha `support_phone_changed` com `target` nulo
- [ ] **Step 2: Rodar e ver falhar.** `pnpm vitest run tests/db/support-contact.test.ts` → FAIL, `saveSupportPhone` não existe.
- [ ] **Step 3: Implementar a action** no padrão de `createPlatformNotice`: `requireAdmin` → zod (`phone`: string de até 40) → `parseSupportPhone` → `setSupportPhone` → `logAdminAccess` → `revalidatePath("/admin/suporte")` e `revalidatePath("/ajustes/suporte")`. Falha do banco: `log("error", "support_phone_save_failed", errCode(e))` e `fail("UNKNOWN")`. Acrescentar a ação e o rótulo em `audit.ts`.
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Teste do formulário que falha**, em `tests/unit/support-phone-form.test.tsx`, com a action simulada:
  - começa com `(12) 99218-4940` para `current="+5512992184940"`, e o botão Salvar desligado
  - colar `+55 11 98765-4321` mostra `(11) 98765-4321`
  - resposta com `field: "phone"` mostra `role="alert"` com "Confira o número com DDD." e o campo fica `aria-invalid`
- [ ] **Step 6: Implementar `SupportPhoneForm`.** Usar primeiro as skills `webcode-design-language`, `webcode-ui-patterns` e `webcode-components`. Visual leve, como o `NoticeComposer` (`FIELD`, `btn-tint`, `useTransition`, `notify`):
  - rótulo "WhatsApp do suporte"; ajuda "É o número que os estabelecimentos veem em Ajuda e suporte. No site, a troca é feita à parte."
  - `type="tel"`, `inputMode="tel"`. A `maskPhone` corta em 11 dígitos, então no `onChange` usar `parseSupportPhone(v)` primeiro e mostrar `phoneLabel(e164)`; se vier null, `maskPhone(v)`
  - botão "Salvar" / "Salvando…", desligado enquanto o número for igual ao atual
  - sucesso: `notify.success("Número salvo", "Já vale para todos os estabelecimentos.")`; erro de rede: `notify.error("NETWORK")`
- [ ] **Step 7: Pôr na página**, em um cartão `rounded-2xl bg-surface p-4` **abaixo** da lista de conversas (responder vem primeiro), com `key={current}` para atualizar depois de salvar.
- [ ] **Step 8: Rodar e ver passar.** `pnpm vitest run tests/unit/support-phone-form.test.tsx` → PASS.
- [ ] **Step 9: e2e**, no teste "suporte: o salão escreve…" de `admin.spec.ts`: o dono troca para `(11) 98765-4321` e vê "Número salvo"; o salão recarrega `/ajustes/suporte` e o link "WhatsApp do suporte" tem `href` com `wa.me/5511987654321`. Apagar a linha da tabela no fim. O `AxeBuilder` que já roda em `/admin/suporte` cobre o cartão.
- [ ] **Step 10: Commit.** `feat(admin): campo para trocar o WhatsApp do suporte`

---

### Task 3: Entrar no /admin sem o código do autenticador

**Files:**
- Modify: `src/features/admin/guard.ts`, `src/features/admin/actions.ts`, `src/app/admin/seguranca/page.tsx`, `src/features/admin/ui/AdminShell.tsx`, `src/features/retention/run.ts`, `src/lib/errors.ts`
- Rename: `src/features/admin/step-up.ts` → `src/features/admin/sessions.ts`
- Delete: `src/app/admin/verificar/`, `src/app/admin/ativar-2fa/`, `src/features/admin/step-up-rules.ts`, `src/features/admin/ui/{CodeForm,TwoFactorSetup,BackupCodes,RegenerateCodes}.tsx`, `tests/unit/admin-step-up.test.ts`
- Comentários que citam o código: `src/app/entrar/route.ts`, `src/components/nav/nav-items.ts:199`, `src/features/admin/alerts-text.ts:2`, `src/app/admin/pagamentos/export/route.ts`, `tests/unit/admin-landing.test.ts`
- Test: `tests/db/{admin-guard,admin-access,admin-courtesy,admin-test-plan,support-contact}.test.ts`, `tests/e2e/admin.spec.ts`
- Docs: `docs/modulos/{README,admin,suporte,plataforma}.md`

**Interfaces:**
- Produces: `requireAdmin(): Promise<{ userId: string; sessionId: string }>`, sem parâmetro; `sessions.ts` com `countOtherSessions` e `deleteOtherSessions`, assinaturas iguais.

- [ ] **Step 1: Trocar os testes do guard**, em `admin-guard.test.ts`. Saem os casos de código, trava, paralelo e códigos de recuperação, e os mocks de `@/lib/auth`. Ficam "desconectar outros aparelhos", o registro em 2 min e o uso, sem `admin_step_up`. Entram:

```ts
it("quem não está em ADMIN_USER_IDS recebe 404, mesmo com 2FA ligado", async () => {
  state.session = { user: { id: "outra", twoFactorEnabled: true }, session: { id: SID } };
  await expect(guard.requireAdmin()).rejects.toThrow("NOT_FOUND");
  await expect(actions.endOtherSessions()).rejects.toThrow("NOT_FOUND");
});
it("sem login vai para o login", async () => {
  state.session = null;
  await expect(guard.requireAdmin()).rejects.toThrow("REDIRECT:/login");
});
it.each([true, false])("admin logado entra direto (2FA ligado: %s)", async (twoFactorEnabled) => {
  state.session = { user: { id: ADMIN, twoFactorEnabled }, session: { id: SID } };
  await expect(guard.requireAdmin()).resolves.toEqual({ userId: ADMIN, sessionId: SID });
});
it("ADMIN_USER_IDS vazio não libera ninguém", async () => {
  vi.stubEnv("ADMIN_USER_IDS", "");
  await expect(guard.requireAdmin()).rejects.toThrow("NOT_FOUND");
  vi.unstubAllEnvs();
});
```

- [ ] **Step 2: Rodar e ver falhar.** `pnpm vitest run tests/db/admin-guard.test.ts` → FAIL com `REDIRECT:/admin/ativar-2fa` e `REDIRECT:/admin/verificar`.
- [ ] **Step 3: Simplificar o `guard.ts`.** `requireAdmin` = `cache` de: sessão → `isPlatformAdmin` ou `notFound()` → ids. Apagar `requireAdminWithoutTwoFactor`.
- [ ] **Step 4: Retirar o resto.**
  - `actions.ts` fica só com `endOtherSessions`; apagar os arquivos da lista e `AdminGateShell`.
  - `errors.ts`: tirar os três `ADMIN_STEP_UP_*` e `ADMIN_PASSWORD_REQUIRED`.
  - `retention/run.ts`: tirar a limpeza de `admin_step_up` e `adminStepUp` do retorno. As linhas antigas somem com a sessão (cascade).
  - `audit.ts`: **manter** as ações e rótulos antigos (`step_up_*`, `2fa_enabled`, `backup_codes_regenerated`); o registro guarda 12 meses e ainda os mostra.
  - `seguranca/page.tsx`: sai o cartão "2FA"; subtítulo "Aparelhos conectados e quem entrou no painel".
  - Manter a dependência `qrcode`: o QR do WhatsApp usa.
- [ ] **Step 5: Ajustar os outros testes de banco.** `admin-courtesy`: apagar "sem step-up o painel manda verificar…". `admin-courtesy`, `admin-test-plan` e `support-contact`: tirar as linhas de `admin_step_up`. `admin-access`: tirar a parte de verificação da retenção, mas manter `"app_user não lê nada do painel nem do 2FA"` e os dois testes de cascade, porque as tabelas continuam.
- [ ] **Step 6: Rodar e ver passar.** `pnpm vitest run tests/db tests/unit` → PASS.
- [ ] **Step 7: e2e.** `loginAsAdmin(context)` perde as opções. "depois do login": `/entrar` termina em `/admin` com "Visão geral" visível. Apagar "admin sem 2FA cai na ativação", "…vai para verificar; código errado…" e "sem código confirmado, o CSV não sai". No lugar do último, `"quem não é admin não baixa o CSV"`: status diferente de 200 e corpo sem `Estabelecimento;Plano`. Em Segurança, sai o trecho "Gerar novos códigos". `/admin/verificar` e `/admin/ativar-2fa` continuam na lista de 404 e, para o admin, também dão "Não encontramos isto".
- [ ] **Step 8: Procurar sobras.** `git grep -nE "stepUp|step-up|requireAdminWithoutTwoFactor|ADMIN_STEP_UP|admin/verificar|ativar-2fa" -- src tests` → só a lista de 404 do e2e.
- [ ] **Step 9: Atualizar as fichas.** `admin.md`: porta única, arquivos, seção 2FA (o que ficou e por quê), retenção e a nota de segurança: "desde 16/12 o /admin depende só da conta Google do dono; proteja essa conta com a verificação em duas etapas do Google". `suporte.md`: tabela, campo e número padrão. `README.md` e `plataforma.md`: linhas que citam 2FA/step-up.
- [ ] **Step 10: Commit.** `feat(admin): entrar no painel só com o login, sem código do autenticador`

---

### Task 4: Conferência e entrega

- [ ] **Step 1:** `pnpm typecheck && pnpm lint && pnpm test` → tudo verde.
- [ ] **Step 2:** `pnpm test:e2e tests/e2e/admin.spec.ts` com banco `_test` → verde.
- [ ] **Step 3:** abrir `/admin/suporte`, `/admin/seguranca` e `/ajustes/suporte` em 393 px e 1280 px, conferir com `webcode-design-review` e guardar os prints.
- [ ] **Step 4:** `graphify update .`
- [ ] **Step 5:** push e PR **rascunho** para a main, com os prints e uma linha sobre a segurança: "O /admin deixa de pedir o código do autenticador; quem entra na conta Google do dono entra no painel."
- [ ] **Step 6:** com o CI verde, pedir ao Fernando o OK do merge e da migration em produção. A ordem não quebra nada: antes da migration o app já mostra o número novo (padrão do código), e só o botão Salvar do /admin dá erro.
- [ ] **Step 7:** com a migration em produção, conferir que `/ajustes/suporte` abre o WhatsApp no (12) 99218-4940 e que as duas páginas do site também.
