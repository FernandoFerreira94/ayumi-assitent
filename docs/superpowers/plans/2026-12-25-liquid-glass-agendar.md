# Liquid Glass no Agendar: plano

> Executar com superpowers:executing-plans, na própria sessão, sem segundo revisor (regra do projeto).

**Goal:** levar as pranchas aprovadas ao Agendar, só com a chave.
**Architecture:** `NewAppointmentSheet` guarda um botão único no rodapé, que sobrevive à troca entre formulário e Bolha; `book()` devolve o resultado e quem chama decide quando mostrá-lo (direto ou atrás da onda).
**Spec:** docs/superpowers/specs/2026-12-25-liquid-glass-agendar-design.md

- [ ] 1. `ui/ondaVerde.ts`: `sweepTo` sai de `LinkGlass`.
- [ ] 2. `appointments/AgendarGlass.tsx` (`start(fd)` por ref) + `NewAppointmentSheet`, `BookingSteps` (`onFooter`, `ownSubmit`), `BookingOverlay` (`glass`). Teste: `agendar-vidro.test.tsx` (salvou, ocupado, volta ao formulário, sem chave).
- [ ] 3. `Contador` no total do serviço e do resumo.
- [ ] 4. `DateField` com cartão de vidro.
- [ ] 5. `ui/RoletaHora.tsx` em `RescheduleGlass` e `ClientFixedCard`; `horario()` espera parar.
- [ ] 6. `ReservedAsk` em folha solta.
- [ ] 7. `vidro-agendar.spec.ts`, fotos, fichas, suíte, PR.
