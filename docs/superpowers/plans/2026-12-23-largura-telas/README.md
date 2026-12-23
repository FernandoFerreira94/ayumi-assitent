# Largura das telas no monitor largo · Plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Tarefa única em [tarefa-1.md](tarefa-1.md).

**Goal:** em monitor largo as telas ficam centralizadas, sem esticar.

**Architecture:** o limite mora em `pageMainClass` (usado pelo `PageShell` e por todos os `loading.tsx`). Só as colunas por profissional liberam a largura toda, por CSS no `globals.css`.

**Tech Stack:** Next.js 16, Tailwind 4, Vitest.

**Spec:** escolha do Fernando em 23/12: **B, duas larguras centralizadas**. Telas de lista em 1280 px, telas curtas em 720 px como antes, menu lateral onde está.

## Global Constraints

- Celular (520 px) e tablet não mudam.
- Largura toda: Calendário com 3+ profissionais (já é assim) e Agendamentos na visão "Por profissional".
- Folhas e diálogos não mudam. Menu lateral não se mexe.

## Review Focus

- Carregando e pronta têm a mesma largura (o `loading.tsx` usa a mesma função).
- Voltar de "Por profissional" para "Lista" devolve os 1280 px.
- Ajustes: o conteúdo termina no mesmo ponto do sino.
- Calendário com 2 profissionais continua em 932 px; com 1, em 720 px.
- Notebook de 1440 px sem rolagem horizontal em Serviços e Vagas.
