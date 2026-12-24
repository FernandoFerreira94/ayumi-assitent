# Pedido de remarcação em Liquid Glass · Implementation Plan

**Goal:** mostrar o pedido de remarcação no desenho em vidro aprovado, só para quem tem a chave.

**Architecture:** `RescheduleOptions` continua dono das regras (seleção, envio, aceite). Com `useGlass()`, ele desenha outra vista com as mesmas ações. O cartão muda só enquanto há pedido de remarcação aberto. Nenhuma regra de servidor muda.

**Aprovado por Fernando em 24/12** na prancha `prancha-remarcacao-liquid-glass.html`: Pedido em destaque, Horários em Chips, Grupo de ações.

## Global Constraints

- Depende da base (PR 532): `useGlass`, `GlassLayer`, `@ui-sdk/*`. Só entra na main depois dela.
- Sem a chave, HTML, classes e testes de hoje não mudam, e nada do motor é baixado.
- `glass-date-reel.tsx` é cópia exata do commit `a9436d8` do `webcode-design`. Não editar.
- Em Pendências (vários cartões na tela) vale o mesmo desenho em CSS, sem o motor, para não pesar.

## Tarefas

1. `src/components/ui/Vidro.tsx`: peça de vidro sob demanda, com o visual em CSS até o motor desenhar.
2. `RescheduleOptions.tsx` e `RescheduleGlass.tsx`: marcado e pedido lado a lado, Aceitar, Manter, Chips, "Outro" com dia e roleta, confirmação em folha.
3. `AppointmentCard.tsx`: pagamento abaixo do pedido e ações em um grupo (WhatsApp, Editar, Histórico, Faltou, Cancelar).
4. Testes: `tests/unit/reschedule-glass.test.tsx` e `tests/e2e/vidro-remarcacao.spec.ts`.

## Review Focus

1. Horário pedido ocupado, pedido só com o dia, sem dia e pedido de cancelar: nenhum mostra "Aceitar".
2. Marcar um Chip troca o pedido; desmarcar todos devolve o "Aceitar".
3. Falha ao buscar horários: "Tentar de novo", já que Remarcar não aparece no grupo.
4. Roleta dentro da folha: girar não arrasta nem fecha a folha.
