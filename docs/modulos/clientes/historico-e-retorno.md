# Clientes · Histórico e retorno

Parte da ficha [Clientes](../clientes.md).

## Retorno e histórico no cartão
- `clients/core.clientSummary` traz `history` (últimas `HISTORY` = 5 visitas concluídas + 1 para o intervalo) e `ret` (retorno da visita mais recente, se tem `return_due_on` e não tem "Não precisa"). `actions.loadClientCard` monta o texto com `returns/rules.visitHistory` ("após N dias", "1ª visita", média "volta a cada ~N dias") e só mostra o retorno se a cliente não tem próximo horário.
- "Ver horários" fecha o cartão e abre `returns/ReturnPrompt` (sem o "Atendimento concluído"/Desfazer). O cartão agora rola (`max-h` + `overflow-y-auto`).

## Para chamar
- Topo de `/clientes` (só sem busca): `clients/core.listDueReturns` = última visita concluída de cada cliente com `return_due_on` de hoje−30 a hoje+7, sem "Não precisa", sem horário futuro e sem anonimizada; mais atrasada primeiro (até 50). `returns/DueReturns.tsx` mostra 4 e "Ver todas".
- Balão abre a `ChatSheet` com `initialText` (convite pronto, a dona edita e envia: nada sai sozinho). "Horários" abre o `ReturnPrompt`.

## Desktop

- `/clientes` com `PageShell wide`. A partir de 1024 px (`ClientsDesk`, `useIsDesk`): tocar no nome **escolhe** a cliente e a ficha fica aberta ao lado (`ClientPanel`, mesmo miolo da folha: `ClientCardContent` + `useClientCard` exportados de `ClientRow.tsx`); sem ninguém escolhida, o lado mostra o resumo (total, sumidas, novas, para chamar). Abaixo de 1024 px nada muda (folha como antes).
- Filtros `?f=sumidas|fieis|novas` (`clients/filters.ts`, puro e testado): sumidas = 60+ dias sem vir e sem horário marcado; mais fiéis = top 20 por visitas; novas = cadastro nos últimos 30 dias. Números por cliente em `core.clientStats` (um `group by` em `appointments`); a linha mostra "N visitas · última há X dias" só no desktop.
- Aniversariantes ficou de fora aqui; entrou na onda 1 (ver [aniversário](aniversario.md), 07/12).
- 19/11 (carteira PR 3): a ficha mostra "Crédito no salão" com extrato e Devolver (`wallet/ClientWallet.tsx`; `loadClientCard` traz `wallet`). Ver [carteira.md](../carteira.md).
- 19/11 (carteira PR 4): a ficha mostra "Pacotes" (sessões que restam, validade) e Vender pacote. Ver [carteira.md](../carteira.md).

## Histórico completo

- **Falta/cancelamento (03/12):** o card mostra o resultado no próprio item: "Você ficou com o sinal: R$ X", "R$ Y virou crédito" e "Perdeu a sessão do pacote"/"A sessão voltou". Vem da soma do extrato por atendimento (`history.ts`, `retainedCents`, `creditInCents`, `sessionBack`); sem linha solta no Tudo.
- Botão **Histórico** na ficha (ao lado de Conversar; celular, tablet e desktop) abre `clients/HistorySheet.tsx` por cima (folha aninhada no celular, painel à direita no desktop), com fundo opaco para leitura longa.
- **Resumo no topo** (`history.clientHistorySummary`): atendimentos concluídos, faltas e gasto em números grandes; "Comparece em N%" (`attendanceRate` = concluídos ÷ concluídos + faltas), última visita, cancelamentos, cliente desde, próximo horário, plano ativo (sessões que restam, via `clientPackageList`) e crédito (`walletBalance`).
- **Linha do tempo** (`history.clientHistoryPage`), mais novo primeiro, agrupada por mês, 20 por vez (cursor `instante|id`, botão "Ver mais antigos" + carregamento ao rolar). Junta três fontes sem duplicar regra: atendimentos (todos os status, com pago via `paidCentsSql`, plano/promoção/desconto/observação), vendas de pacote (`client_packages`) e dinheiro do extrato (`client_ledger`, sem as anulações e o movimento anulado).
- **Filtros:** Tudo (atendimentos + pacotes + dinheiro avulso, isto é, sem atendimento e sem pacote) · Atendimentos · Planos (vendas + atendimentos que usaram pacote) · Pagamentos (todo dinheiro, inclusive sinal e venda de pacote) · Faltas (`no_show`).
- Regras puras e textos em `clients/history-rules.ts` (status, cor, "Sinal R$ X · falta R$ Y", nome do movimento: Sinal/Pagamento/Pagou o pacote X/Virou crédito…). Ação `actions.loadClientHistory(id, filtro, cursor)`: resumo só na 1ª página; cliente de outro salão = `NOT_FOUND` (RLS).
- Atendimento com nota do link mostra o selo "Nota do cliente: 4 de 5" (`stars`; ver [página pública](../agendamento-online/pagina-publica.md)).
- Sem migration. "Remarcou" não tem registro próprio no banco (só o status "Pediu para remarcar"); se quiser no histórico, precisa de log de eventos.
- Testes: `tests/unit/client-history.test.ts`, `tests/db/client-history.test.ts` (filtros, paginação sem pular, anulação, isolamento), `tests/e2e/historico.spec.ts`.

### Lista de espera na ficha
- A linha "Lista de espera" da ficha (`clientWaitlist`) só mostra entrada `waiting`; ao agendar pelo aviso do sino (`waitlistEntryId`) a entrada vira `booked` e a linha some. Detalhe do fluxo em agenda.md ("Agendar pela lista de espera"). Índices `waitlist_entries_client` e `waitlist_entries_one_waiting` (migration 0125) agora também no `schema.ts`.
- Entrar na lista pela ficha (09/12): sem entrada valendo, a mesma linha mostra "Colocar na lista" e abre o `WaitlistSheet` com os serviços à venda (`listBookable`) para escolher; o da última visita concluída (`clientSummary.lastServiceId`) já vem marcado se ainda estiver à venda (`initialServiceIds` em `waitlist/rules.ts`). Cliente nova começa sem serviço. Sem banco novo. Pelo Agendar continua igual (serviço fixo, só em dia lotado).
