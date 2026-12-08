# Serviços (catálogo)

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** é a lista do que a profissional oferece, com valor, duração, cor e quando a cliente costuma voltar. É daqui que saem o preço e o tempo de cada agendamento. Dá para pausar um serviço sem perder o histórico e, se usa produto no atendimento, cadastrar a receita dele.


**Finalidade:** catálogo do estúdio: nome, valor, duração, categoria, cor do bloco no calendário, ordem arrastada, pausar/duplicar.

## Arquivos
- `features/services/actions.ts`: `saveService`, `duplicateService`, `setServiceActive`, `reorderServices`.
- `features/services/core.ts`: `listServices`, `listBookable`, `upcomingByService`, `insertService`, `updateService`...
- `features/services/catalog.ts`: regras puras e cores (`--svc-<cor>`, `-soft`, `-ink` em `globals.css`).
- UI: `ServicesCatalog.tsx`, `ServiceForm.tsx`. Tela: `app/(app)/servicos`.

## Dados
- `services` (valor em centavos, duração de 15 em 15 min, cor, ordem, ativo, excluído, `return_days` = retorno aproximado em dias, null = sem retorno), `service_categories`.

## Receita de produtos (07/12)
- Em Editar serviço, `consumption/ui/RecipeSection` guarda a receita (`service_products`: quais produtos e quantidades o serviço costuma gastar). Só o dono (`memberships.role = 'owner'`) edita; é sugestão, nunca baixa estoque sozinha: a baixa acontece ao concluir com produtos usados (ver [produtos.md](produtos.md)).
- `services/NewServiceSheet` abre a folha de novo serviço por cima de outras telas (Vagas, Planos, Agendar); sem serviço cadastrado, `/planos` mostra só o aviso com esse botão (26/11).

## Ligações
- **Usado por:** consumption (receita), wallet/Planos (pacotes e promoções escolhem serviço), appointments (preço/duração/rótulo; `listBookable`), hours (duração para vagas), finance (pizza por serviço), cards da agenda (cor do serviço).

## Cuidados
- Mesma ordem em toda tela (a ordem arrastada). Pausado some do agendar mas continua nos antigos.
- Mudar preço não altera agendamentos já feitos (valor guardado no agendamento), a não ser que a dona escolha "Também nos marcados" (ver abaixo).
- Limite de valor < R$ 100.000 (`lib/money.ts` casa com o schema).
- Retorno sugerido (16/11, migration `0042_client_return`): chips Sem retorno/7/15/21/30/45/60 dias/Outro (1–365) no `ServiceForm`; a lista mostra "volta em ~N dias". Regra pura em `features/returns/rules.ts` (`returnDue` = menor retorno entre os serviços do atendimento). Plano completo (pergunta ao concluir, histórico, Para chamar): `docs/superpowers/plans/2026-11-16-retorno-cliente.md`.
- Testes: `tests/e2e/servicos.spec.ts`, `tests/unit/returns.test.ts`.

## Desktop (18/11)
- `/servicos` com `PageShell wide` (loading também). No `lg` a lista vira tabela com cabeçalho: duração, preço, feitos no mês e receita do mês; no `xl` também retorno e marcados. Números do topo ganham "atendimentos no mês" e "receita do mês". Celular igual.
- Dados: `core.doneInRange` (concluídos do mês, partes por id do serviço) + `stats.salesByService` (divide o valor como a pizza do Financeiro). Teste: `tests/unit/service-sales.test.ts`.

## Preço novo nos horários marcados (onda 1, Task 12)
- `saveService` (edição com preço diferente) devolve `ok({ reprice })` com `repricePreview`: horários futuros e ativos do serviço que podem ganhar o valor novo (`eligible`) e quantos ficam como estão (`kept`). Com algum elegível, `ServiceForm` abre `RepriceSheet` antes de fechar: "Só nos novos" fecha; "Também nos marcados" lista (nome, dia, hora), chave "Avisar esses clientes pelo WhatsApp" (desligada) e Confirmar.
- Regra pura `repriceEligible` (`services/reprice.ts`): futuro, ativo, nada pago, sem pacote, promoção, presente, desconto nem sinal pedido.
- `applyServicePrice(serviceId, ids, notify)`: dentro de `lockTenant`, só os `ids` que ainda passam na regra (um horário que ganhou sinal no meio-tempo não muda); atualiza `appointment_services.price_cents` e refaz `appointments.price_cents` = serviços + `extra_cents`. Com `notify`, avisa quem tem telefone e não pediu SAIR e grava em `messages`. Não mexe no Google.
- Testes: `tests/unit/reprice.test.ts`, `tests/db/reprice.test.ts`.
