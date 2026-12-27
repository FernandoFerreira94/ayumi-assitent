# Liquid Glass nas telas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (execução nativa, sem subagentes).

**Goal:** quatro ajustes visuais com as peças de vidro que já existem.

**Architecture:** reaproveitar `.ao-meio`, `bloco-chave`, `Tubo` e `TabsLens`. Nenhuma regra muda.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, Vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-27-liquid-glass-telas-design.md

## Global Constraints
- Sem a chave do vidro (`useGlass() === false`) só o item 1 muda.
- Ids `#ajuste-*`, nomes de abas e de chaves ("Parabéns automático") mantidos.
- `.env.local` é produção; teste de banco só em `_test`.

## Review Focus
- Mercado Pago revogado: a linha mostra "A conexão caiu" e "Reconectar".
- Sem chave Pix: a linha "Meu Pix" mostra "Cadastrar".
- Status longo em Ajustes (bloco estreito, 320 px): não estoura a largura.
- Aba do Financeiro tocada: marca na hora, antes da página chegar.
- Profissional com ocupação 0%: tubo vazio, sem líquido.

### Task 1: Abas com a gota de verdade
**Files:** `src/features/finance/FinanceTabs.tsx`, `src/features/payments/ui/PaymentsTabs.tsx` (`SalonTeamSwitch`), test `tests/unit/liquid-tabs.test.tsx`
- [ ] Teste: com vidro, `getByRole("tab", { name: "Equipe" })` existe e `aria-selected` segue `active`; sem vidro, segue como link.
- [ ] Com vidro: `role="tablist"` no trilho interno (o `nav` mantém o nome), `role="tab"` + `aria-selected` nos links; estado otimista no clique.

### Task 2: "Como receber o sinal"
**Files:** criar `src/features/payments/ui/MeioLinha.tsx` (mover de `PayWays.tsx`); modificar `PayWays.tsx`, `DepositModeCard.tsx`, `src/app/(app)/pagamentos/page.tsx` se precisar passar a chave mascarada; test `tests/unit/deposit-mode-card.test.tsx`
**Produces:** `MeioLinha({icon,tint,nome,linha,emUso,caiu?,acao,ocupado,onAcao,onAbrir,seta?,botao?})`
- [ ] Teste: sem conta → botão "Conectar" na linha Mercado Pago; `mode="pix_key"` com chave → selo "Em uso" em "Meu Pix"; revogado → "Reconectar"; sem chave → "Cadastrar".
- [ ] Trocar os rádios pelas duas linhas; tirar o botão grande "Conectar" (a linha já conecta). Mantém guia, "Aceitar cartão" e "Desconectar".

### Task 3: Blocos lado a lado
**Files:** `src/features/settings/SettingsList.tsx`, `ConnectionsAccordion.tsx`, `src/features/clients/BirthdayOfferCard.tsx`, `src/features/wallet/PackageNudgeCard.tsx`, `src/features/salon/AiRepliesForm.tsx`, `src/app/(app)/ajustes/mensagens/page.tsx`, `src/app/globals.css`
- [ ] Ajustes com vidro: grupo vira `grid grid-cols-2 gap-2`, cada linha um `bloco-chave` com `GlassFill kind="clear" parado`; conexão aberta ocupa a linha toda (`col-span-full`).
- [ ] Mensagens com vidro: Aniversário e Saldo do pacote como blocos lado a lado que abrem folha com o conteúdo de hoje; Leitura das respostas como bloco informativo.
- [ ] Rodar `tests/unit/messages-official.test.tsx` e e2e `ajustes`, `whatsapp-oficial`.

### Task 4: Barras da Equipe
**Files:** `src/features/team/TeamRow.tsx` (`Occupancy`), `src/features/finance/team/ui/TeamList.tsx`, `src/components/ui/Tubo.tsx`, `globals.css`
- [ ] `Tubo` ganha `fino?: boolean` (classe `meta-tubo fino`, líquido 8 px); as duas barras usam `Tubo` decorativo (`aria-hidden`).

### Task 5: Conferir e abrir o PR
- [ ] `pnpm typecheck && pnpm lint && pnpm test`; prints com vidro em 390 e 1280; fichas dos módulos; `graphify update .`; PR rascunho.
