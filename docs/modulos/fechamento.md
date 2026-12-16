# Fechamento e pagamento da equipe (segmento 2B)

**Finalidade:** a dona fecha o período da equipe (semanal, a cada 2 semanas, quinzenal ou mensal), confere e ajusta, registra o pagamento de cada profissional (com comprovante opcional); a profissional recebe aviso, relatório e recibo. Só existe com a comissão ligada (`tenant_features.commission_enabled`). Spec: `docs/superpowers/specs/2026-12-04-gestao-fechamento-design.md` §9; plano: `docs/superpowers/plans/2026-12-06-seg2b-fechamento.md`.

## Arquivos
- `features/payroll/period.ts` (puro): `periodContaining`, `nextOpenPeriod` (começa sempre no dia seguinte ao último fechado, sem buraco nem sobreposição ao trocar de regra), `isClosable` (hoje > fim), `periodLabel`. Datas são `date` com **fim inclusivo**. `rent.ts`: aluguel por fechamento. `compute.ts`: linha do fechamento (`DraftLine`).
- `features/payroll/queries.ts` (dentro de `withTenant`): `draftOpenPeriod`/`previewClosing` (prévia do período em aberto), `listClosings`, escopo `closingScope` (dona vê tudo; profissional só a linha dela; gerente = null).
- `features/payroll/actions.ts`: `addAdjustment`/`removeAdjustment` (ajuste avulso), `closePeriod` (recalcula no servidor; segunda chamada do mesmo período = `ALREADY_CLOSED`), `markPaid` (forma, data, observação e comprovante), `undoPaid` (só no mesmo dia, com motivo). `notify.ts`: avisos push de fechamento e pagamento (falha de aviso nunca desfaz o fechamento). `receipts.ts`/`receipt.ts`/`receipt-image.ts`: comprovante (jpeg/png/webp até 2 MB; o navegador reduz com `<canvas>` a 1600 px). `receipt-view.ts`: dados do recibo. `load.ts`: `loadPayroll` para a Gestão.
- UI (`features/payroll/ui/`): `CloseBar` + `CloseSheet` (barra "Fechar 1 a 15 dez" e folha de conferência), `AdjustmentSheet`, `ClosingCard`/`ClosingSection`/`PastClosings` (fechamentos na Gestão), `PaySheet` (marcar pago/recebido, desfazer), `MyClosings` + `MyClosingSheet` (Meus números da profissional).
- Telas e rotas: Gestão (`app/(app)/gestao`), Meus números, recibo em `app/(print)/fechamentos/[id]/recibo/[professionalId]` (página de impressão, `window.print()`), `app/api/payroll/receipts/[id]` (comprovante). Período em Recursos: `salon/PayrollPeriodRow.tsx`. "Como recebe": folha da profissional na Equipe (`team/payout.ts`).

## Dados (migration 0100, só aditiva)
- `tenant_features.payroll_period/payroll_anchor`; `professionals.payout_method/payout_details`.
- `payroll_closings` (único por salão + início), `payroll_lines` (retrato imutável por profissional), `payroll_adjustments` (manual ou correção; correção de atendimento editado depois cai uma só vez no período seguinte), `payroll_receipts` (comprovante em `bytea`). RLS + FORCE em todas.
- Retenção: comprovante apagado após 5 anos (`retention/run.ts`, `PAYROLL_RECEIPT_YEARS`). LGPD: `payout_details` sai em "Baixar meus dados" da dona e some com o salão.

## Regras
- Dinheiro só para a dona (`payroll.manage`) e para a própria profissional (`payroll.own`); gerente não vê barra, fechamentos, recibo nem "Como recebe" (recibo e comprovante dão 404, sem vazar existência). O servidor nunca aceita `professionalId` do cliente para a profissional.
- A barra "Fechar" só aparece com o período terminado; `closePeriod` aceita `early` na ação, mas a UI não oferece.
- Comissão desligada: sem barra, sem linha "Fechamento da equipe" em Recursos, sem Fechamentos em Meus números.
- **Meus números segue o período de fechamento** (comissão ligada): "atual" é o período em aberto (`nextOpenPeriod`) e "anterior" o último fechado (como na Gestão, rótulos "1 a 15 dez" e "Anterior"; "Sua parte em 1 a 15 dez"). A variação compara "atual" com o último fechado e "anterior" com o fechamento antes dele (sem ele, o mesmo tanto de dias antes). Sem fechamento ainda, "anterior" é o mês passado. Comissão desligada: mês, como no 2A. Datas escolhidas (`?p=AAAA-MM-DD_AAAA-MM-DD`) seguem a conta do mês. Quem monta: `payroll/queries.payrollPeriodsOf` (só lê os 2 últimos fechamentos), `management/load.loadMyPayrollPeriods`, `period.resolvePeriod`/`previousPeriod` (com `PayrollPeriods`).
- No aluguel, o número de Meus números num período de fechamento usa a regra do fechamento (`closingRentOf` → `rentForClosing`: mês ou semana cobrados uma vez, onde terminam), para bater com a linha do fechamento; no mês e em datas escolhidas segue `rentDue` do 2A.
- A **Gestão** em período de fechamento (dona, comissão ligada, "atual"/"anterior") usa a mesma regra de aluguel: `loadManagement(..., { byClosing })` troca o aluguel de cada linha por `closingRentsOf` (`withRent` refaz saldo e direção), então "A pagar à equipe" bate com o fechamento. Mês e datas escolhidas seguem `rentDue`. Impressão e planilha da Gestão ainda usam o mês.
- **Correções (`pendingCorrections`) e vínculo**: decisão v1, mantida: o v1 não guarda histórico de vínculo, então a correção compara o fechamento gravado com o que o vínculo **de hoje** daria; trocar o vínculo depois de fechar gera correção retroativa nos fechamentos dos últimos 90 dias. Custo: vínculos e dias trabalhados são lidos uma vez para a janela toda e cada fechamento só refaz a comissão (1 consulta por fechamento, não 3).
- `?fechamento=<id>` (destino do aviso) abre qualquer fechamento **da própria profissional**, mesmo fora dos 12 da lista (`loadMyNumbers` → `openedClosing` via `getClosing` com o escopo dela; a lista segue com 12). Id de fechamento sem linha dela, id de linha, de outro salão ou inválido: nada abre, sem vazar existência.
- Aluguel: a linha é "a receber" da profissional (direção `receive`); na visão dela os rótulos são **Pago/A pagar** (ela paga o salão).

## Desvios da implementação (Task 8)
- Recibo em `app/(print)` (fora do grupo `(app)`, como a impressão da Gestão): não herda menu nem `AuthGate`/`entryPending`.
- O recibo não traz documento (CNPJ/CPF) do estabelecimento nem a porcentagem do vínculo; mostra vínculo, valores, ajustes, forma e data.

## Testes
- Unit: `payroll-period`, `management-period` (períodos de Meus números), `my-numbers-view`, `payroll-rent`, `payroll-compute`, `payroll-receipt-image`, `payroll-ui`, `my-closings`, `payout`, `management-period`, `features-panel`.
- Banco: `tests/db/migration-0100.test.ts`, `payroll-config`, `payroll-close`, `payroll-close-edges`, `payroll-pay`, `payroll-notify`, `payroll-receipt-page`, `meus-numeros-fechamento`, `management-closing-rent` (aluguel da Gestão pelo fechamento), `payroll-corrections-queries` (custo e resultado das correções) (período de fechamento, aluguel e `?fechamento=` por escopo).
- e2e: `tests/e2e/fechamento.spec.ts` (dona liga comissão, Quinzenal e Pix da Bia, fecha, paga com comprovante; profissional vê Recebido e abre o recibo; gerente não vê nada). Usa um fechamento vazio semeado no passado para o período já estar terminado.
