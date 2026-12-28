# Vender produtos com cobrança por QR: plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** vender produto avulso ou junto do atendimento, com QR que confirma sozinho e estoque baixado uma vez só.

**Architecture:** `features/sales` guarda a venda; uma única função (`settleSale`) baixa estoque e dinheiro. O Mercado Pago entra pela cobrança que já existe (`payments_online`, tipo `sale`). O dinheiro do produto fica na venda; o do serviço, no `client_ledger`.

**Tech Stack:** Next.js 16, React 19, Drizzle, Postgres RLS, pg-boss, Mercado Pago Orders, `qrcode` (já instalado). Sem dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-28-venda-produtos-qr-design.md`. **Prancha e fonte das telas:** `/mnt/project-files/produtos-venda-qr/`.

**Aprovado em 28/12.** Execução: um Sonnet, sem segundo revisor.

| # | Arquivo | Entrega |
|---|---|---|
| 1 | [Tabelas e regras](tarefa-1.md) | migration, schema e contas puras |
| 2 | [Registrar, baixar e cancelar](tarefa-2.md) | venda manual completa no servidor |
| 3 | [QR do Mercado Pago](tarefa-3.md) | cobrança, webhook, worker, estorno |
| 4 | [Dinheiro nas outras telas](tarefa-4.md) | Financeiro, Pagamentos, Meu caixa, histórico |
| 5 | [Telas de venda](tarefa-5.md) | Vender, Conferir, QR, aba Vendas, atalhos |
| 6 | [Fechar e provar](tarefa-6.md) | fichas, checagem final, Pix real |

Um PR só, um commit por tarefa.

## Global Constraints
- Migration `0177` (0176 está no PR 588; reconferir a main antes). Só adições, idempotente, com rollback no topo, no padrão da `0092`.
- Banco de teste: `bash scripts/test-db-nuvem.sh`. Nunca `.env.local`.
- Dinheiro em centavos, inteiro. Preço, custo e total vêm do servidor.
- Ordem das travas: `lockTenant`, venda, atendimento, `payments_online`. Nunca chamar o Mercado Pago depois de `lockTenant`.
- Estoque e dinheiro só mudam em `settleSale`, `cancelSale`, `refundSale` e `returnSaleStock`.
- QR do Mercado Pago só com `mpEnabled()` e `MP_SALE_QR === "true"`.
- Log sem telefone, e-mail, token, QR ou corpo do provedor.
- Textos "o cliente", "Estabelecimento", "Financeiro", "Despesa"; sem travessão. Ícones só de `Icon.tsx`.
- Merge só com confirmação do responsável, porque tem migration.

## Review Focus
1. **Dois QR Codes para o mesmo restante** (dois aparelhos, ou "Só serviço" tocado duas vezes): o segundo reabre o primeiro (tarefa 2).
2. **Dois avisos ao mesmo tempo** (webhook e tela): uma baixa só (tarefa 3).
3. **QR pago depois de cancelado ou vencido:** o dinheiro aparece em "Conferir", nunca some (tarefa 3).
4. **Preço ou restante mudou entre o resumo e o toque:** recusa e mostra o valor novo (tarefa 2).
5. **Atendimento pago em dinheiro com o QR aberto:** o excedente vira crédito e o atendimento não fica pago em dobro (tarefa 3).
