# Lacunas, onda 1: exportação completa e monitor externo

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** o dono leva pacotes, carteira e fichas no "Exportar meus dados", e é avisado quando o app cai.

**Architecture:** três CSVs novos em `exportTenantData`, dentro do mesmo `withTenant`; um script shell chamado por um workflow agendado.

**Tech Stack:** Drizzle, Vitest, GitHub Actions, sh + curl.

**Spec:** `docs/superpowers/specs/2026-12-29-lacunas-concorrentes-design.md`

## Global Constraints
- Sem migration, sem dependência nova, sem tela nova.
- Só dados do próprio estabelecimento (`withTenant`); permissão continua `salon.settings`.
- Textos em pt-BR; "estabelecimento", nunca "salão".
- Aviso sem dado pessoal (tópico do ntfy é público).

## Review Focus
- Cliente anonimizado não pode reaparecer em fichas/pacotes com dado antigo.
- Outro estabelecimento não pode vazar em nenhum dos três CSVs.
- Ficha com JSON fora do formato atual não quebra a exportação.
- Observação começando com `=` não vira fórmula no Excel (`toCsv` já trata).
- App fora por poucos segundos (deploy) não gera alarme.

### Task 1: CSVs de pacotes, carteira e fichas
**Files:** Modify `src/features/salon/export-data.ts`, `src/features/salon/ExportDataButton.tsx`; Test `tests/db/export-data.test.ts`.

**Interfaces:** `ExportFiles` ganha `pacotes`, `carteira`, `fichas`, todos `string | null` (null sem linhas). Arquivos `bubbly-<nome>-<dia>.csv`.
- `pacotes`: `cliente;pacote;sessoes;restantes;valor;vendido_em;vale_ate;situacao`. `restantes` = `packageSessionsLeft` (`wallet/rules`). `situacao`: Cancelado, Aguardando pagamento, Vencido, Usado, Ativo (nessa ordem de precedência).
- `carteira`: `quando;cliente;tipo;valor;sessoes;forma;motivo`, todas as linhas de `client_ledger`, tipo em português.
- `fichas`: `quando;cliente;tipo;resumo;dados`. `tipo` Cílios/Coloração; `resumo` = `fichaSummary` quando `parseFicha` aceita, senão vazio; `dados` = JSON cru.

- [ ] Teste falhando: sem pacote/movimento/ficha os três são `null`; com dados em A e B, A traz os seus, `restantes` certo, ficha inválida sai só com `dados`, nada de B.
- [ ] `pnpm vitest run tests/db/export-data.test.ts` → FAIL.
- [ ] Implementar consultas e downloads.
- [ ] Rodar de novo → PASS. Commit.

### Task 2: Monitor externo
**Files:** Create `scripts/monitor.sh`, `.github/workflows/monitor.yml`, `tests/unit/monitor.test.ts`; Modify `docs/CONFIGURACAO.md` (seção 4), `docs/modulos/plataforma.md`.

**Interfaces:** `monitor.sh <url>` com env `TENTATIVAS` (3), `ESPERA` (segundos, 30), `NTFY_TOPIC_URL` (opcional). Sai 0 no primeiro 200; sai 1 depois de todas as falhas e, com `NTFY_TOPIC_URL`, faz POST "O app da Bubbly não está respondendo.".

- [ ] Teste falhando com servidor HTTP local: 200 → sai 0 sem aviso; 503 sempre → sai 1 e um POST; 503 depois 200 → sai 0 sem aviso.
- [ ] `pnpm vitest run tests/unit/monitor.test.ts` → FAIL.
- [ ] Script e workflow (`cron: "*/10 * * * *"` + `workflow_dispatch`, URL `https://app.bubbly.app.br/api/health`, segredo `NTFY_TOPIC_URL`).
- [ ] Rodar de novo → PASS. Docs. Commit.
