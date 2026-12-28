# Mascotes que reagem: plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 34 mascotes com rosto próprio que mudam de expressão conforme a hora, a ação, o toque e o dia.

**Architecture:** `Receitas.tsx` desenha o rosto a partir de uma receita por mascote e de uma tabela de expressões; `Mascot.tsx` usa `rosto()` (6 já aprovados), depois a receita, depois o rosto comum. `humor.ts` (puro) decide a expressão; o Painel e os avisos só informam o que aconteceu.

**Tech Stack:** Next.js 16, React 19, Vitest, Playwright. Sem dependência nova e sem migration.

**Spec:** `docs/superpowers/specs/2026-12-28-mascotes-que-reagem-design.md`. **Fonte aprovada:** `/mnt/project-files/mascotes-expressoes/fonte/` (`brand/*`, `humor.ts`, `pagina.css`, `falas.ts`); prancha ao lado, em `prancha-mascotes-reagem.html`.

## Tarefas

| # | Arquivo | Entrega |
|---|---|---|
| 1 | [Rostos, 8 novos e expressões](tarefa-1.md) | desenho no app, atrás da chave |
| 2 | [Painel que reage](tarefa-2.md) | hora, dia, toque e dinheiro |
| 3 | [Reações nas ações](tarefa-3.md) | busca, pagamento e cancelamento |

Um PR só, um commit por tarefa.

## Global Constraints

- Só a conta WebCode vê (`useGlassPreview()`); para as outras nada muda, nem os 8 novos no seletor. Quem já tiver um dos novos salvo é desenhado certo em qualquer conta.
- Prioridade: ação > toque (volta em 3,2 s) > madrugada (23h às 5h) > dia > hora.
- Desenhos entram como na fonte, sem redesenhar. `rosto()` aprovado dos 6 não muda.
- Erro, cobrança, assinatura e aviso: expressões atuais, sem objeto.
- Objeto só a partir de 40 px. "Reduzir movimento": troca a expressão sem animar.
- Bolha segue no login, ícone e site. Acessório de data continua valendo.
- Falas não mudam nesta entrega: as da prancha são amostra. `falas.ts` não entra no app.
- Hora pelo fuso do estúdio (`formatTime`), nunca `getHours()`.

## Review Focus

- App aberto na virada das 23h: o mascote dorme sem recarregar (tarefa 2).
- Trocar o dia na agenda não conta como dinheiro que entrou (tarefa 2).
- Quem não vê valores (`receivedCents` nulo) nunca vê a reação de dinheiro (tarefa 2).
- Dia sem atendimento e sem horário livre (fechado) não vira "agenda cheia" (tarefa 2).
- Conta fora da prévia que recebe humor novo vê a expressão atual equivalente, não um rosto vazio (tarefa 1).
