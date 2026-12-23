# Cadastro de profissional Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Os seis ajustes em "Adicionar pessoa".
**Architecture:** Regra de data opcional em `team/profile.ts`; o resto é tela. Sem migration.
**Tech Stack:** Next.js, React, Vitest, Testing Library.
**Spec:** docs/superpowers/specs/2026-12-23-cadastro-profissional-design.md

## Global Constraints
- Textos e exemplos exatamente como no desenho. Cores só por token. Toque mínimo 44px. Campo com fonte >= 16px.

## Review Focus
- Data pela metade ("12/04") não pode virar "sem data" calada: erro no campo.
- Abrir o "?" não pode enviar o formulário.
- O rótulo do campo continua ligado ao input mesmo com o "?" ao lado.
- Profissional sem data passa pelo primeiro acesso sem travar.
- WhatsApp escolhido e não escolhido continuam diferentes.

Tarefas: [tarefa-1.md](tarefa-1.md) (data opcional), [tarefa-2.md](tarefa-2.md) (tela).
