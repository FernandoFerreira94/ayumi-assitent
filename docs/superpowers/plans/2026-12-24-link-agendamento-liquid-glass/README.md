# Link de agendamento em Liquid Glass · Plano

**Goal:** levar `/s/<nome>` ao Liquid Glass, ligado só no link da conta com a chave.

**Architecture:** `linkGlass(tenantId)` decide no servidor; `LinkGlassProvider` leva a decisão às peças de `LinkGlass.tsx`, que trocam o visual. O kit entra por `React.lazy`.

**Spec:** [desenho](../../specs/2026-12-24-link-agendamento-liquid-glass-design.md)

**Depende de:** base do vidro (PR 532: `glassEnabled`, motor, lente e camada).

## Global Constraints
- Kit em `src/components/liquid-glass/` copiado do `webcode-design` (`a9436d8`), sem editar.
- Sem a chave, os testes que já existem passam sem mudança.
- Nenhum id de usuário vai ao navegador.

## Tarefas
- [x] 1. Copiar `glass-kit`, `glass-stepper`, `glass-code-input`, `glass-chips`, `glass-sweep`, `glass-wave-model` e `glass-wave-renderer`.
- [x] 2. `linkGlass(tenantId, env): Promise<boolean>` + `tests/db/public-glass.test.ts` (dono com e sem chave, só profissional, `off`, `all`).
- [x] 3. Peças em `LinkGlass.tsx` e `LinkSubmit.tsx` + `tests/unit/link-glass.test.tsx` (sem a chave igual a hoje; teclado do grupo; código completo com o vidro carregando).
- [x] 4. Usar as peças em `BookingFlow`, `ChangeSheets` e `NextAppointment`; estilos `.link-*`.
- [x] 5. `tests/e2e/vidro-link.spec.ts`: fluxo completo, 360 px, sem WebGL2 e movimento reduzido, remarcar, link sem a chave.
- [x] 6. Ficha `docs/modulos/agendamento-online/pagina-publica.md`.

## Review Focus
- Código preenchido pelo celular antes de o vidro carregar: confere mesmo assim.
- Horário "aguardando ok" ou indo pagar: sem onda verde.
- Navegador sem WebGL2: agenda até o fim.
