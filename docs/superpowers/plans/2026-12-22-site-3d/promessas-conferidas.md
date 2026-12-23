# Promessas das páginas novas, conferidas com o app

Conferido em 22/12/2026 contra `origin/main` (039f73de). Regra: migrations entram em produção no deploy de cada merge na main, então "está na main" vale como "está no ar", com uma exceção anotada no fim (Mercado Pago). Caminhos são de `src/` salvo indicação; "ficha" é `docs/modulos/`.

Resultado: OK = vale como está; REESCRITO = texto trocado; RETIRADO = frase tirada. Nenhuma página foi retirada de `PAGINAS`.

## Pontos de atenção da lista do plano

| Texto | Conferência | Resultado |
|---|---|---|
| link, código no WhatsApp e lista de espera | Migrations `0130_public_booking.sql` e `0132_public_booking_v2.sql` estão em `origin/main` (a ficha de 10/12 dizia "ainda não em produção"; entraram depois). Código: `features/public-booking/otp-rules.ts:4` (código vale 10 min), `identity.ts:9` (celular lembrado 180 dias), `book.ts:310` (lista de espera por dias e turnos), `public.ts:28` (`waitlistOn`) | OK. `/agendamento-online` fica |
| sinal por Mercado Pago ou chave Pix ao agendar | PR 480 "Pedir sinal" mergeado em 21/12 (`gh pr view 480`: MERGED). `features/messaging/ClientMessagesSheet.tsx:84` ("Pedir sinal") e `:278` (linha da chave Pix); `wallet/rules.ts:120` (`suggestedDeposit`), `schema.ts:151` (`depositPct`) | OK |
| "Ao concluir com os produtos usados, o estoque baixa" | `features/consumption/conclude.ts:16` (`concludeWithProducts`), ficha produtos "Consumo no atendimento"; receita do serviço em `consumption/actions.ts:109` | OK; frase mantida e acrescentado "o que passou do mínimo aparece para repor" (`products/ui/ProductsPage.tsx:255`, "Precisa repor") |
| "Das 21h às 6h, nada é enviado" | `features/reminders/quiet.ts:5` (21 e 6, fuso de Brasília, fixo, não editável); usado em `reminders/core.ts:133` (1º aviso), `nudge.ts:135` (2º) e respostas automáticas (`messaging/inbound.ts`). A mensagem ao agendar e a manual da dona NÃO respeitam o silêncio | REESCRITO: "Lembretes e respostas automáticas esperam até as 6h" (lembretes) e "os lembretes não saem: ficam para as 6h" (estética). "Nenhuma mensagem automática sai de madrugada" era falso |
| pacote por link, horário fixo, crédito, devolução | `payments/package-link.ts:62` (`openPackageCharge`), `fixed-slots/run.ts:105` (robô mantém 4 semanas marcadas), `worker/index.ts:13`, `wallet/rules.ts:217` (`cancelOutcome`), `wallet/core.ts:371` (`refundCredit`), `wallet/session-use.ts:33` | OK. "Marca as sessões que cabem" virou "mantém as próximas semanas marcadas" |
| resumo de domingo e clima | Clima: `owner-notices/core.ts:228-229` (bom dia com previsão, depende da localização cadastrada). Domingo: é o **roteiro da semana** (push à profissional, `owner-notices/core.ts:303`), não resumo financeiro | Clima OK. "Resumo da semana: todo domingo" REESCRITO para "Meta do mês" (`finance/goal.ts:14`, `schema.ts:119`), que é do Financeiro |

## Demais frases

| Frase (página) | Onde comprova | Resultado |
|---|---|---|
| "avisa quem está na hora da manutenção/de voltar" (unhas, cílios, barbearia, descrições) | O app **mostra** a lista "Para chamar" (`clients/core.ts:259`, `returns/DueReturns.tsx:21`) e abre convite pronto que a dona edita e envia; "nada sai sozinho" (`DueReturns.tsx:30`). `services.return_days` em `schema.ts:389` | REESCRITO para "mostra quem chamar". "Já sugere o horário": `returns/rules.ts:50` (`pickReturnDays`), `ReturnPrompt.tsx:21` |
| Tags "Hoje" nos retornos | `DueReturns.tsx` escreve "vence hoje" | REESCRITO para "Vence hoje" |
| "A vaga já virou texto" + mensagem "Abriu horário hoje às 15:00! Quer encaixar?" (unhas) | Existe o texto para divulgar (ficha vagas, `ShareSheet`/`share-text.ts`), mas não com essa frase | REESCRITO: "já está pronta para divulgar", sem a mensagem inventada |
| "A Fê vai atrasar... Vai atrasar, você foi avisado" (cabelo, barbearia) | `messaging/ai-policy.ts:64-67`: atraso não é intenção própria; vira aviso "precisa de você na conversa" (`inbound.ts:73`) | REESCRITO: tag "Atraso: a conversa fica com você" e status "Precisa de você" |
| "Peça o sinal pelo seu Mercado Pago ou pela sua chave Pix" | ficha carteira/sinal, `payments/payout.ts` (MP escolhido + conta ativa, senão chave Pix) | OK, com a ressalva do fim |
| "Fibra só entra na agenda com sinal" (unhas) | Nenhum serviço obriga sinal pela tela: `services.deposit_required` ainda não tem tela (ficha agendamento-online, pendências) | REESCRITO: "Peça o sinal antes da fibra" |
| "A falta deixa de sair do seu bolso" (cabelo) | `schema.ts:157` (`no_show_keeps_deposit`, padrão ligado, configurável) | REESCRITO: "pode ficar com você, pela regra que você escolher" |
| "Recebido hoje, com as despesas separadas" (cabelo) e "Recebidos, despesas e o que falta... do lado da agenda" (barbearia) | Agenda mostra recebido x falta do dia (`appointments/DayHero.tsx`); despesas ficam em `/financeiro` | REESCRITO nos dois |
| "O top coat avisa antes de acabar" (unhas) | Não há push de estoque baixo; há selo e "Precisa repor" na tela (`ProductsPage.tsx:255`) | REESCRITO: "não acaba de surpresa" |
| Vários serviços no mesmo horário somam duração e valor (cabelo) | `appointment_services`; `waitlist` soma duração; ficha agenda | OK |
| Receita do serviço, só a dona edita (cabelo) | `consumption/actions.ts:109`, ficha produtos | OK |
| Pacote: "cada visita desconta uma sessão", cliente sabe quantas faltam (cabelo, estética) | `wallet/session-use.ts` (`sessionMessageLine` no WhatsApp, ligado por padrão) | OK |
| "Cancelou? Vira crédito ou devolução, conforme a sua regra"; extrato que não se apaga | `wallet/rules.ts:217`, migration `0049` (gatilho `client_ledger_no_change`), ficha carteira/cancelamento-credito | OK |
| "Compromisso do Google bloqueou a agenda" (estética) | ficha vagas: eventos do Google e iCloud entram como `blocks` | OK |
| "Pediu para trocar de dia, você decide" | `inbound.ts`: pedido de remarcar vira `reschedule_requested`, nunca remarca sozinho | OK |
| Código de 4 dígitos no exemplo do agendamento | Código real tem 6 dígitos (`otp-rules.ts`, privacidade.html) | REESCRITO para 6 dígitos |
| "Se quiser, o sinal é pago ali mesmo" (agendamento) | `public-booking/pay-rules.ts:13`: só com Mercado Pago ativo; "Espera meu ok" manda a cobrança para a aprovação | REESCRITO: "Com o Mercado Pago conectado, o sinal pode ser pago ali mesmo" |
| "Só aparece o que você quiser mostrar" | `services.public_visible` (`schema.ts:391`) | OK |
| "Direto ou depois do seu ok" | `public_needs_ok`, `book.ts:205,238` | OK |
| "Pausas, bloqueios e compromissos do Google saem da lista"; 7, 14 ou 30 dias; repetir em um toque | `loadFreeSlots`, `public.ts` (`windowDays`), `home.ts:23` (`loadClientHome`, "Repetir") | OK |
| "Gíria, emoji ou frase inteira; confirma sozinho quando tem certeza" (lembretes) | `ai-policy.ts:7` (certeza mínima 0,9), "na dúvida a conversa fica para a dona" | OK |
| "Dois avisos... com o texto que você escolher; antecedência" | `schema.ts:69,135` (`reminderHours` 24, `secondReminderHours` 3), Central de mensagens; 1º aviso só até 2 h antes (`reminders/core.ts:46`) | OK |
| "SAIR funciona" | `messaging/replies.ts:107` (`parseOptOut`) | OK |
| "Quem não respondeu aparece: lista curta para chamar com um toque" | Aviso à dona 60 min depois do 2º aviso (`reminders/no-reply.ts:93`, sino); não é lista com toque | REESCRITO: "Você recebe um aviso e vê quem ainda não confirmou" |
| "Cancelar e remarcar sempre passam por você" | `ai-policy.ts:62-66` | OK |
| "Venda o pacote por link; a pessoa paga e as sessões entram" | `package-link.ts:62`; só com Mercado Pago | REESCRITO: "paga pelo Mercado Pago" |
| "O dinheiro vai para você: cai na sua conta do Mercado Pago" | O sinal pode cair na chave Pix; o Bubbly não segura o dinheiro (ficha plataforma) | REESCRITO: "Mercado Pago ou chave Pix. O Bubbly não guarda o dinheiro" |
| Despesas fixas "entram todo mês sozinhas" (financeiro) | `finance/recurring.ts:97` (`launchMonth`), "Repetir todo mês" | OK; texto reescrito para citar o botão |
| "O que mais rende: lado a lado, por valor" | É gráfico por serviço (`finance/ServicePie.tsx`) | REESCRITO: "O gráfico mostra quanto cada serviço rendeu no mês" |
| Compra vira despesa; olhinho esconde valores | `products/core.ts:183` (`asExpense`), `appointments/DayHero.tsx:191` | OK |
| Equipes: agenda por profissional com cor, serviços e horário | ficha equipe, migration `0137_service_professionals`, `team/ProfessionalSheet.tsx` | OK |
| Equipes: "cada profissional vê só o que é seu" | `team/access.ts:59-65`: profissional vê só a própria agenda e números; recepção/gerente têm mais | REESCRITO: "só a própria agenda"; "quem gerencia cuida da agenda de todos" |
| Equipes: comissão, parceria ou aluguel no período | `team/terms.ts:15,72` (`bond`, `shareOf`), ficha fechamento (semanal, quinzenal, mensal) | OK |
| Equipes: produção, ocupação, onde sobra horário | `management/core.ts:73,90` (`occupancy`, `freeSlotsTip`), `management/load.ts:203` | OK |
| Equipes "Em breve", plano não está à venda | `billing/plans.json`: todos os `empresa_*` com `available: false`; teste em `tests/unit/site-paginas.test.ts` | OK; WhatsApp no lugar de "Testar grátis", inclusive no fecho |
| Início, texto que acende: "manda o lembrete, lê a resposta, mostra a vaga que abriu e o dinheiro do mês" | Lembrete e leitura da resposta: `reminders/core.ts`, `messaging/inbound.ts`. Vaga: horários livres e texto para divulgar (ficha vagas, `hours/share-text.ts`). Dinheiro do mês: `finance` (resumo do mês, `finance/goal.ts`) | OK, frase da prancha mantida (tarefa 7) |

## Ressalva que o código não responde

`MP_ENABLED` (sinal, link de pagamento e pacote por link pelo Mercado Pago) é variável de ambiente: o repositório não mostra se está ligada em produção, e eu não consultei produção. As páginas citam o Mercado Pago sempre junto da chave Pix quando se trata de sinal, e `plans.json`/`index.html`/`barbearia.html` já prometem "Sinal e pagamento pelo seu Mercado Pago". Pagar pelo link do agendamento e vender pacote por link só funcionam com o Mercado Pago ligado: o Fernando precisa confirmar `MP_ENABLED` antes do merge. Se estiver desligado, retirar o "pacote por link" e o "sinal pago ali mesmo" (`conteudo.mjs`, cartões de pacote e passo 4 do agendamento).
