# WhatsApp oficial pela Gupshup, com saldo único de mensagens, parabéns e Divulgação: desenho

**Data:** 22/12/2026, revisto em 23/12/2026 · **Status:** aprovado pelo Fernando em 23/12/2026 · **Base:** `origin/main` em `fd14d0f4`

Complementa `docs/decisoes/whatsapp-oficial-empresa.md` (D1 revista em 09/12) e `docs/decisoes/precos-finais-2026-12-07.md`. Só o plano Empresa muda. O Individual continua na Evolution.

## 1. Intenção

A Bubbly paga as mensagens e as vende como parte do produto. O salão tem uma conta só, a da Bubbly, sem cadastrar cartão na Meta. O gasto de cada salão nunca passa do que ele comprou.

**Objetivos**
- Enviar e receber pela Gupshup como Solution Partner, com a Bubbly como Tech Provider.
- Plano Empresa com mensagens incluídas e um saldo só. Aviso gasta 1; mensagem de marketing gasta 10.
- Parabéns grátis pelo WhatsApp da dona, com o motivo explicado. Automático só para quem escolher gastar saldo.
- Tela de Divulgação: promoção para as clientes que autorizaram.
- Limite da Bubbly conferido antes de todo envio pago, num lugar só.

**Fora do escopo**
- Individual (o parabéns dele continua automático e sem custo por mensagem, e ele não tem Divulgação), bot Bolha, IA de suporte e convites da equipe (seguem na Evolution).
- Agenda automática e o limite de conversas de IA.
- Compra automática de pacote e cobrança por mensagem excedente.
- Tornar a lista de espera e a oferta de remarcação capazes de sair fora das 24h (hoje usam texto livre).

**O que seria fracasso:** pagar mensagem que o salão não comprou, enviar duas vezes, ou um aviso deixar de sair sem a dona saber.

## 2. Decisões

**Do Fernando**
- Gupshup, com a Bubbly pagando (09/12, reafirmado em 22/12).
- Parabéns pelo celular da dona: o Bubbly avisa e abre o WhatsApp com o texto pronto; ela toca em enviar (23/12).
- A tela explica por que o parabéns não sai sozinho e oferece as mensagens de marketing a quem quiser automático (23/12).
- Divulgação pelo WhatsApp entra no desenho (23/12).
- O pacote separado de promoção (22/12) foi rejeitado em 23/12: 100 por R$ 59,90 parecia ruim ao lado de 500 por R$ 44,90.
- 400 avisos por vaga, somados pela faixa do plano (2 a 3 = 1.200, 4 a 6 = 2.400, 7 a 10 = 4.000). Aviso aos 80%, pausa aos 100%, pacotes de 500 por R$ 44,90 e 1.000 por R$ 84,90 (07/12).

**Propostas, valem com a aprovação deste documento**
- **Um pacote só:** 500 e 1.000, com os preços atuais. Cada mensagem de marketing (Divulgação ou parabéns automático) gasta **10 mensagens** do saldo, seja do plano ou de pacote. É assim que se lê "oferecer o plano de marketing": não há assinatura nova.
- Parabéns automático fica desligado por padrão e gasta 10 sempre, mesmo com a conversa aberta. Regra única, fácil de explicar.
- Empresa segue "Em breve" até as partes 1 a 5 ficarem prontas. O Individual pode ser lançado antes.
- O que vem no plano não acumula. Pacote vale até o fim do mês seguinte ao da compra.
- Pagamento do plano atrasado (`past_due`), só consulta ou conta encerrada: os envios pela Gupshup pausam.
- Tudo que sai pela Gupshup e não é marketing gasta 1 do saldo, inclusive resposta dentro das 24h e conversa manual. As 1.000 mensagens de atendimento grátis da Meta viram folga da Bubbly, não saldo extra.
- Aos 100%, a pausa vale para tudo, inclusive confirmação de agendamento, instruções de pagamento e código do agendamento online. A decisão de 07/12 falava só em avisos automáticos e IA. A ampliação é proposta, porque qualquer exceção sai do bolso da Bubbly.
- Mudar de faixa muda o direito na hora, sem proporcional: vale a faixa atual inteira para o mês. O mês é o civil, mesmo que a cobrança do plano caia em outro dia.

## 3. Custos conferidos

Tabela oficial da Meta em reais, em vigor desde 01/10/2026, lida em 22/12/2026 na [página de preços](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing): **marketing R$ 0,3217; utilidade R$ 0,035; atendimento R$ 0,035**. As primeiras 1.000 mensagens de atendimento por número no mês são grátis. Utilidade é cobrada também com a conversa aberta.

A Gupshup cobra [US$ 0,001 por mensagem](https://www.gupshup.ai/channels/self-serve/whatsapp/pricing), inclusive nas recebidas. Os 6% sobre marketing vêm da nossa decisão de 09/12 e precisam ser confirmados com ela. As contas usam dólar a R$ 6,00, uma suposição com folga.

| Item | Custo estimado | Venda | Sobra antes de imposto e taxa de pagamento |
|---|---|---|---|
| 1 aviso | R$ 0,041 | no plano | |
| 1.200 avisos (faixa 2 a 3) | R$ 49,20 | plano de R$ 129,90 | R$ 80,70 |
| 2.400 avisos (faixa 4 a 6) | R$ 98,40 | plano de R$ 219,90 | R$ 121,50 |
| 4.000 avisos (faixa 7 a 10) | R$ 164,00 | plano de R$ 359,90 | R$ 195,90 |
| Pacote de 500 avisos | R$ 20,50 | R$ 44,90 | R$ 24,40 |
| Pacote de 1.000 avisos | R$ 41,00 | R$ 84,90 | R$ 43,90 |
| 1 mensagem de marketing | R$ 0,347 | 10 do saldo | |

Com peso 10, gastar o saldo em marketing custa menos (R$ 0,035 por mensagem do saldo) que gastar em avisos (R$ 0,041). A tabela acima já é o pior caso, e nenhuma mistura dá prejuízo. Com peso 1, um pacote de 500 só de promoções custaria R$ 173,50 e seria vendido por R$ 44,90.

No plano anual a receita mensal é menor: R$ 108,25, R$ 183,25 e R$ 299,92. Com todos os avisos usados, sobram R$ 59,05, R$ 84,85 e R$ 135,92.

As mensagens recebidas custam cerca de R$ 0,006 cada e não entram na tabela. O preço que a Gupshup cobra em dólar pode diferir da tabela em reais: confirmar antes de vender (§9).

## 4. Como está hoje

- `messagingForTenant` (`features/messaging/provider.ts`) monta a porta de cada salão. O caminho Meta envia direto para `graph.facebook.com`, está desligado por `WHATSAPP_META_ENABLED` e nenhum salão o usa.
- O cadastro pela janela da Meta já aceita um identificador de solução (`META_ES_SOLUTION_ID`).
- O limite mensal só existe na Divulgação (`broadcasts/store.ts`), por profissional ativa. Lembretes, confirmações, aniversários, respostas e conversa manual não conferem nada. `entitlements.ts` tem a regra por vaga, mas ninguém a usa.
- **A Divulgação não tem tela.** O motor existe (`features/broadcasts`: lista, conferência, fila, cancelamento), mas nenhuma página o usa. A autorização da cliente para receber novidades (`setClientPromoConsent`) também não tem botão, então hoje a lista sairia sempre vazia.
- **O parabéns pelo celular já existe em parte.** O chip "Hoje: Ana" no Painel abre a conversa com o texto pronto. No WhatsApp oficial, fora das 24h, `AppHandoff` abre o app do WhatsApp. Não há aviso no sino nem push no dia.
- Ligar o parabéns automático no oficial já pede confirmação, mas mostra custo em reais (`BirthdayOfferCard`).
- A Divulgação envia com `sendText`. No WhatsApp oficial, isso é recusado para toda cliente que não escreveu nas últimas 24h. Sem modelo de marketing, a promoção não chega.
- A conversa manual tem um teto próprio de 150 por dia (`messaging/quota.ts`). Ele continua, somado ao saldo.
- **O código do agendamento online só sai pela Evolution** (`public-booking/otp.ts` exige `whatsappInstance` e usa texto livre). Um salão no WhatsApp oficial hoje não consegue receber agendamento online de cliente nova.
- `toWaTenant` trata todo provedor que não seja `meta` como `evolution`, e o `CHECK` da migration 0131 só aceita esses dois.
- `BILLING_ENFORCE` é citado em `entitlements.ts`, mas não existe no código.
- `billing_message_packs` existe, sem compra ligada. Os tipos aceitos são só `msgs_500` e `msgs_1000`.

## 5. Abordagens consideradas

1. **Gupshup como terceiro provedor, atrás da mesma porta (escolhida).** `whatsapp_provider = 'gupshup'` ao lado de `evolution` e `meta`. Quem envia não muda. Mantém o caminho Meta como alternativa. Custo: dois adaptadores oficiais para manter.
2. **Trocar o endereço dentro do adaptador Meta.** Menos arquivos, mas token, modelos, mídia, assinatura e ids são diferentes. O arquivo viraria uma série de condições.
3. **Apagar o caminho Meta e reescrever.** Um caminho só, mas perde a alternativa pronta antes de a Gupshup ser testada com um salão real.

O Fernando escolheu o fornecedor e a forma de vender. A abordagem técnica é escolha de quem constrói.

## 6. Como fica para a dona

**Ajustes > WhatsApp**, com um saldo só, sempre em quantidade, nunca em custo:

```
Mensagens de dezembro
940 de 1.200 usadas   [=======---]
Lembrete, confirmação e resposta gastam 1.
Divulgação e parabéns automático gastam 10.
[Comprar mensagens]
```

- **80%:** push e faixa no app: "Você já usou 80% das mensagens deste mês."
- **100%:** push e faixa fixa: "Suas mensagens pararam. Compre um pacote para voltar a enviar." Pausa tudo o que o Bubbly envia: lembretes, confirmações, respostas automáticas e conversa manual pelo Bubbly. O recebimento continua, e a dona pode responder pelo app do WhatsApp no celular.
- Depois da compra ou da virada do mês, os envios voltam. Aviso cujo momento já passou não sai atrasado.

**Parabéns (padrão, grátis)**

No dia, às 9h, a dona recebe um push e um aviso no sino: "Hoje é aniversário da Ana. Toque para mandar parabéns." Com várias, um aviso só: "Hoje: Ana, Bia e mais 2". O toque abre a lista de aniversários do Painel.

```
Ana Souza                       [Parabéns]
Desconto de 15% autorizado por você

Por que não sai sozinho?
O WhatsApp trata parabéns como propaganda e cobra
mais caro no envio automático. Pelo seu celular é
grátis: o texto já vai pronto, é só tocar em enviar.
[Quero que saia sozinho]
```

- "Parabéns" abre direto o WhatsApp da dona com o texto pronto, já com o presente se a oferta estiver ligada. Não gasta saldo.
- O Bubbly não sabe se ela tocou em enviar. A linha passa a mostrar "Aberto às 9h12", nunca "Enviado".
- Se o número do salão não estiver no celular dela, a mensagem sai do número que estiver no aparelho. A tela não promete o contrário.
- A explicação aparece na lista de aniversários e em Ajustes > Mensagens > Aniversário, só no WhatsApp oficial.

**Parabéns automático (opcional)**

"Quero que saia sozinho" abre a confirmação:

```
Mandar parabéns automático?
Cada parabéns gasta 10 mensagens do seu saldo.
Em janeiro você tem 8 aniversariantes: 80 mensagens.
Saldo de agora: 260.
[Ligar automático]
[Comprar mensagens]
[Continuar enviando pelo celular]
```

- Substitui a confirmação atual em reais.
- Se faltar saldo no dia, ou o modelo ainda não estiver aprovado, o parabéns não sai sozinho e o aviso das 9h volta, para ela mandar pelo celular. Ninguém fica sem parabéns em silêncio.

**Divulgação** (só Empresa, só a dona), em Mensagens > Divulgação:

```
Nova divulgação
[ Oi, {nome}! Esta semana a escova está com 20%... ]
32 clientes autorizaram receber novidades  [Ver lista]
Gasta 320 mensagens. Você tem 700; sobram 380 para
lembretes e confirmações até o fim do mês.
[Enviar para 32 clientes]
```

- Mostra a prévia da mensagem com o rodapé "Para não receber mais novidades, responda SAIR."
- Sem saldo para todas, não cria e oferece o pacote. Se o que sobra não cobre os lembretes já marcados até o fim do mês, avisa antes de confirmar, sem impedir.
- Ao confirmar, "Em análise pelo WhatsApp". Aprovada, sai aos poucos no horário comercial (segunda a sábado, 9h às 18h). Recusada, mostra o motivo e não gasta saldo.
- Uma por vez. Ela pode cancelar o que ainda não saiu. O histórico mostra enviadas, falhas e canceladas.
- **Quem recebe:** só quem autorizou. A ficha da cliente ganha a chave "Autorizou receber novidades", e o link de completar cadastro ganha a mesma pergunta, desmarcada. Sem ninguém autorizado, a tela explica como pedir.

- **Compra:** pagamento único pelo Mercado Pago (Pix ou cartão), só pela dona. O saldo entra quando o pagamento é confirmado.

Todas as telas passam por prancha HTML aprovada antes do código, feita com o design system.

## 7. Desenho técnico

### 7.1 Limite (não depende da Gupshup)

- Um saldo por salão, em mensagens. Mês civil de Brasília. O peso (`notice` = 1, `marketing` = 10) vive num lugar só, em `billing`, e as telas leem de lá.
- Tabela `wa_usage`: uma linha por tentativa de envio, com `tenant_id`, `kind` (`notice`, `marketing`), `units` (1 ou 10, gravado no envio para uma mudança de peso não reescrever o passado), `status` (`reserved`, `sent`, `released`), `external_id`, `created_at`. RLS por salão. Índice por salão e data.
- **Antes de enviar:** numa transação curta própria, trava a linha do salão, soma `units` de `reserved` e `sent` do mês, compara com o direito e grava a reserva. A chamada externa ocorre fora dessa transação.
- **Depois:** sucesso vira `sent`. Recusa certa ou credencial inválida vira `released`. Tempo esgotado ou erro 5xx continua contando, porque a mensagem pode ter saído. Falha recebida depois pelo webhook (`failed`) devolve o saldo.
- **Reserva sem resposta** (o processo caiu) continua contando até o fim do mês. É o lado seguro: a mensagem pode ter saído. Cada nova tentativa é outra linha, porque pode ser outra cobrança. Evitar envio repetido continua sendo papel das filas atuais.
- A conferência envolve a porta em `messagingForTenant`, para todo provedor pago pela Bubbly (hoje só `gupshup`; no `meta` direto quem paga é o salão). Quem envia não precisa lembrar dela.
- **Peso de cada envio:** `sendNotice` usa a categoria do modelo em `templates.ts` (só `aniversario` é marketing, mesmo com a conversa aberta). A Divulgação usa um método próprio da porta, sempre `marketing`. `sendText` e foto usam `notice`.
- **Plano atrasado, só consulta ou encerrado:** conferido no mesmo lugar, com motivo próprio no erro. O envio não ocorre e a dona vê a faixa com o motivo. Nas filas vale a mesma regra do saldo: sai depois se ainda fizer sentido, senão é descartado.
- O limite liga junto com `WHATSAPP_GUPSHUP_ENABLED`. O comentário sobre `BILLING_ENFORCE` sai.
- Erro novo `MessagingQuotaError`, com código de tela próprio. Lembretes e filas não o tratam como falha temporária: não repetem em laço.
- **Direito do mês** = `entitlementsFor(plano).msgFranchise` + pacotes válidos.
- **Ordem de consumo:** primeiro o do plano, depois o pacote que vence antes. O que um pacote cobriu em um mês não volta no seguinte. Regra pura em `billing/packs.ts`, com teste da virada de mês.
- Nos salões da Gupshup, `broadcasts` passa a conferir `clientes × 10` contra o saldo único. Nos outros provedores a regra por profissional ativa continua. A Divulgação já é só do Empresa.
- Os alertas de 80% e 100% e o aviso de aniversário do dia têm marca por salão e período (mês ou dia), para não repetir.
- Conta de teste (`billing_test`) usa o plano simulado pelo admin, com o mesmo limite. Cortesia também tem limite.

### 7.2 Pacotes

- `plans.json` e os ids `msgs_500` e `msgs_1000` ficam como estão. Não há tipo novo de pacote nem migration para isso.
- Compra segue as regras atuais de `billing`: o valor nunca vem do navegador, webhook idempotente, saldo só com `approved`. Reembolso zera o que resta daquele pacote. O uso por pacote é calculado pela ordem de consumo, sem coluna nova.
- `packValidUntil` passa a ser o fim do mês civil seguinte ao pagamento. É mudança proposital: hoje a função e o comentário da migration 0123 dizem fim do ciclo de cobrança seguinte. Nenhum pacote foi vendido, então não há dado a converter.

### 7.3 Provedor Gupshup

- `tenants.whatsapp_provider` aceita `gupshup`: a migration troca o `CHECK`, e `toWaTenant`, `isWhatsAppConnected`, `waConnectedSql` e `adminForTenant` ganham o caso. Provedor desconhecido deixa de cair na Evolution. Tabela `whatsapp_gupshup_accounts`, uma por salão: `app_id` único, `waba_id`, `phone_number_id` único, `display_phone`, `verified_name`, `quality`, segredo do webhook cifrado, datas de conexão, sincronização e desconexão. Entra na limpeza de encerramento.
- Chave `WHATSAPP_GUPSHUP_ENABLED`, desligada por padrão.
- **Envio:** `POST partner.gupshup.io/partner/app/{appId}/v3/message`, formato igual ao da Meta. Foto sobe antes em `/media`. Mesma tradução de erros da porta.
- **Credencial:** o token geral da Gupshup é criado à mão no painel e vale no máximo 60 dias. Dele o servidor gera um token por salão, válido por até 24h, guardado cifrado e renovado antes de vencer. O admin recebe alerta 14, 7 e 2 dias antes do vencimento do token geral.
- **Conexão:** a janela da Meta com o identificador da solução continua. Depois, o servidor cria o app na Gupshup, vincula o número e assina os eventos v3. A forma de vincular não está clara na documentação (§9). Se a Gupshup exigir o link de cadastro dela, só este passo muda.
- **Recebimento:** rota `/api/whatsapp/gupshup/webhook`. A documentação não descreve assinatura. Cada salão tem um segredo aleatório, enviado pela Gupshup em cabeçalho e comparado em tempo constante antes de ler o corpo. O `app_id` do evento precisa ser do salão dono do segredo. Reaproveita os tradutores `parseMetaWebhook` e `parseMetaEvents`.
- **Ids:** o envio devolve o id da Gupshup, e os eventos trazem também o da Meta. Guardar os dois, para o visto de entrega, a resposta citada e a repetição funcionarem.
- **Comprovante:** baixar a mídia pelo endereço que vem no evento, só de hosts da Gupshup e com o limite de 8 MB. A rota de download por id aceita 5 pedidos por hora e serve só de reserva.
- **Código do agendamento online:** passa a usar a porta do salão, com um modelo da categoria autenticação. Gasta 1 do saldo. Sem saldo, a página de agendamento mostra que o código não pode ser enviado agora e oferece falar com o salão.
- **Modelos:** o mesmo catálogo `templates.ts`, enviado no formato da Gupshup. O estado fica em `whatsapp_meta_templates`, que já é por salão e chave.

### 7.4 Parabéns pelo celular

- No WhatsApp oficial, "Parabéns" abre `handoffUrl` direto, sem passar pela conversa. No Individual, nada muda.
- `birthday_sends` registra `opened` (a migration amplia o `CHECK` de status), com data, sem travar um novo toque. O automático não envia para quem já tem `opened` no ano, para a cliente não receber duas vezes.
- O aviso do dia sai na mesma fila das 9h, uma vez por salão, e só lista quem tem telefone, não pediu SAIR e não foi anonimizada. Se o automático enviou a todas, não há aviso.
- Não depende da Gupshup.

### 7.5 Divulgação como modelo

- Cada promoção vira um modelo `MARKETING` do salão, com o nome da cliente como variável e o rodapé "responda SAIR". O texto não começa nem termina com variável.
- `broadcasts` ganha os estados `in_review` e `rejected`, o nome do modelo e o motivo da recusa.
- Reaproveita `features/broadcasts`. A tela é nova, e as ações de autorização ganham os botões da ficha e do link de cadastro.
- O saldo é conferido ao criar, conferido de novo quando a Meta aprova e reservado a cada envio, 10 por cliente. Se acabar no meio, o restante espera e a dona é avisada.
- Autorização da cliente, SAIR e horário comercial continuam como hoje.

## 8. Ordem de entrega

Cada parte tem plano e PR próprios. Nada fica visível ao salão enquanto a chave estiver desligada.

1. **Limite e saldo único**, com testes de peso, concorrência e virada de mês.
2. **Provedor Gupshup** com números de teste, depois das respostas da Gupshup.
3. **Telas:** saldo, compra de pacotes e parabéns pelo celular com a explicação, após a prancha aprovada.
4. **Marketing:** Divulgação com autorização da cliente e parabéns automático, após a prancha aprovada.
5. **Teste real** com um salão nosso: conectar, lembrar, responder, agendar online com código, promover, estourar o limite e desconectar. Só então vender.

Migration em produção, ativação da chave e merge dependem de OK do Fernando.

## 9. A confirmar com a Gupshup antes da parte 2

1. A Bubbly pode enviar direto para a Meta quando só a Gupshup tem permissão de mensagens? O desenho supõe que não.
2. Como ligar a um app da Gupshup o número cadastrado pela nossa janela da Meta?
3. A coexistência com o app do celular está liberada para nós? A página ainda a chama de beta fechado.
4. Qual é o preço final por mensagem no Brasil, em que moeda, e os 6% sobre marketing valem?
5. O que acontece quando a carteira zera, e existe limite de gasto por salão?
6. Existe assinatura dos eventos ou faixa fixa de IPs?
7. Há número ou ambiente de teste sem custo?
8. Dá para ler o saldo da carteira por API? Se não der, o alerta de saldo mínimo usa uma estimativa a partir de `wa_usage`.

Falta também ler na tabela da Meta a tarifa da categoria autenticação, usada no código do agendamento.

A parte 1 pode começar sem essas respostas, porque o limite não depende do fornecedor. A prancha das telas também pode começar já. As partes 2, 3 e 4 esperam. Se a resposta 2 ou 3 for não, o desenho volta para revisão.

## 10. Riscos

- **Carteira vazia para todos os salões de uma vez.** Alerta ao admin por saldo mínimo, conferido pelo worker.
- **Token geral vencido para todos.** Alertas acima e passo a passo de troca na documentação.
- **Aprovação da Meta** (vídeos e acesso avançado) pode demorar. A parte 1 não depende dela.
- **Promoção recusada ou demorada.** A tela avisa antes que o envio não é imediato.
- **Divulgação consome o saldo dos lembretes.** O saldo é único; a tela mostra o que sobra antes de confirmar.
- **Clientes marcam a divulgação como spam** e a nota do número cai. Só quem autorizou recebe, com SAIR em toda mensagem.
- **Câmbio e reajuste.** Os preços dos pacotes ficam em `plans.json` e são revistos a cada nova tabela da Meta.

## 11. Fica a critério de quem constrói

Nomes de arquivos, divisão das migrations, formato dos testes e detalhes internos, desde que respeitem as regras acima e os padrões do projeto.
