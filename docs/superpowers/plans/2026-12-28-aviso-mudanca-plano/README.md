# Aviso de mudança de plano Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ao entrar depois de uma troca de plano, a responsável vê o plano novo e o que ganhou ou perdeu.
**Architecture:** os pontos de troca gravam `tenants.plan_before`; o layout do app compara com o plano atual por função pura e monta o diálogo; "Entendi" limpa a coluna.
**Tech Stack:** Next 16, Drizzle/Postgres, `<dialog>` com o vidro de `features/launch/DialogGlass`.
**Spec:** `docs/superpowers/specs/2026-12-28-aviso-mudanca-plano-design.md`

## Global Constraints
- Migration `0180` (a 0179 está no PR 599), só aditiva, com `GRANT UPDATE (plan_before) ON tenants TO app_user`.
- Textos sem preço, sem link de pagamento, sem "Mercado Pago"; termos neutros.
- Merge só com ok do Fernando (tem migration).

## Review Focus
- Plano muda de novo com o diálogo aberto: "Entendi" não apaga o aviso novo (tarefa 2).
- Admin troca duas vezes e volta: nada aparece (tarefa 1).
- Aviso repetido do Mercado Pago depois do "Entendi": não volta (tarefa 2).
- Gerente ou profissional abre antes da dona: não vê e não consome (tarefa 2 e 3).
- Falha de rede no "Entendi": fecha, mostra erro com tentar de novo (tarefa 3).

## Tarefas
1. [Regra pura](tarefa-1.md) 2. [Banco e troca](tarefa-2.md) 3. [Diálogo e layout](tarefa-3.md)
