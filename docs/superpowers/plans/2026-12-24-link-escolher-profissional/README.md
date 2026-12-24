# Link de agendamento: escolher o profissional · Plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** o cliente escolhe o profissional (ou "Sem preferência") no link público.
**Architecture:** `public-booking/offers.ts` reúne quem faz o serviço, por quanto, e quem fica com cada horário; página, horários e gravação leem dali.
**Tech Stack:** Next.js, Drizzle, Vitest, Playwright.
**Spec:** `docs/superpowers/specs/2026-12-24-link-escolher-profissional-design.md`

## Global Constraints
- Estabelecimento de uma pessoa: resposta e tela idênticas às de hoje. Sem migration.
- Resposta pública nunca traz cliente nem id de agendamento. Textos neutros.

## Review Focus
- Duas pessoas pegam o mesmo horário com profissionais diferentes: as duas conseguem.
- Profissional desativado ou que deixou de fazer o serviço com a página aberta: recusa, nunca cai em outra agenda.
- Tempo diferente por profissional: o horário só aparece se couber no dele.
- Id de profissional de outro estabelecimento: recusa.
- Profissional sem vaga: a tela deixa escolher outro, não prende o cliente.

- [x] **Tarefa 1, servidor:** `offers.ts` (`loadPublicTeam(tx)`, `prosFor(service, team)`, `loadAnySlots(tx, …)`), `loadPublicPage` (`services[].pros`), `loadPublicSlots(slug, serviceId, from, now, professionalId?)` (`who` no "sem preferência"), `bookPublic({ professionalId? })`, `home.next.professional`. Teste: `tests/db/public-team.test.ts`, com um caso por linha do Review Focus.
- [x] **Tarefa 2, tela:** cartão "Com quem?" em `BookingFlow.tsx`; preço, tempo e sinal do escolhido. Teste: `tests/e2e/agendamento-online.spec.ts`.
- [x] **Tarefa 3:** fichas, guia do suporte, typecheck, lint, testes, PR.
