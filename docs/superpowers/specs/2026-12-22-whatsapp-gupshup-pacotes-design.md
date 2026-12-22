# WhatsApp oficial pela Gupshup, com avisos e promoções vendidos separados: desenho

**Data:** 22/12/2026 · **Status:** aguardando aprovação · **Base:** `origin/main` em `fd14d0f4`

Complementa `docs/decisoes/whatsapp-oficial-empresa.md` (D1 revista em 09/12) e `docs/decisoes/precos-finais-2026-12-07.md`. Só o plano Empresa muda. O Individual continua na Evolution.

## 1. Intenção

A Bubbly paga as mensagens e as vende como parte do produto. O salão tem uma conta só, a da Bubbly, sem cadastrar cartão na Meta. O gasto de cada salão nunca passa do que ele comprou.

**Objetivos**
- Enviar e receber pela Gupshup como Solution Partner, com a Bubbly como Tech Provider.
- Plano Empresa com avisos incluídos. Promoções e aniversários só com pacote próprio.
- Limite da Bubbly conferido antes de todo envio pago, num lugar só.

**Fora do escopo**
- Individual, bot Bolha, IA de suporte e convites da equipe (seguem na Evolution).
- Agenda automática e o limite de conversas de IA.
- Compra automática de pacote e cobrança por mensagem excedente.
- Tornar a lista de espera e a oferta de remarcação capazes de sair fora das 24h (hoje usam texto livre).

**O que seria fracasso:** pagar mensagem que o salão não comprou, enviar duas vezes, ou um aviso deixar de sair sem a dona saber.

## 2. Decisões

**Do Fernando**
- Gupshup, com a Bubbly pagando (09/12, reafirmado em 22/12).
- Promoção vendida em pacote separado dos avisos (22/12).
- 400 avisos por vaga, somados pela faixa do plano (2 a 3 = 1.200, 4 a 6 = 2.400, 7 a 10 = 4.000). Aviso aos 80%, pausa aos 100%, pacotes de 500 por R$ 44,90 e 1.000 por R$ 84,90 (07/12).

**Propostas, valem com a aprovação deste documento**
- Pacotes de promoção: **100 por R$ 59,90** e **300 por R$ 169,90**.
- Aniversário automático gasta o saldo de promoções, porque a Meta o cobra como marketing.
- O que vem no plano não acumula. Pacote vale até o fim do mês seguinte ao da compra.
- Pagamento do plano atrasado (`past_due`), só consulta ou conta encerrada: os envios pela Gupshup pausam.
- Tudo que sai pela Gupshup e não é promoção gasta o saldo de avisos, inclusive resposta dentro das 24h e conversa manual. As 1.000 mensagens de atendimento grátis da Meta viram folga da Bubbly, não saldo extra.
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
| 1 promoção | R$ 0,347 | | |
| Pacote de 100 promoções | R$ 34,70 | R$ 59,90 | R$ 25,20 |
| Pacote de 300 promoções | R$ 104,10 | R$ 169,90 | R$ 65,80 |

No plano anual a receita mensal é menor: R$ 108,25, R$ 183,25 e R$ 299,92. Com todos os avisos usados, sobram R$ 59,05, R$ 84,85 e R$ 135,92.

As mensagens recebidas custam cerca de R$ 0,006 cada e não entram na tabela. O preço que a Gupshup cobra em dólar pode diferir da tabela em reais: confirmar antes de vender (§9).

## 4. Como está hoje

- `messagingForTenant` (`features/messaging/provider.ts`) monta a porta de cada salão. O caminho Meta envia direto para `graph.facebook.com`, está desligado por `WHATSAPP_META_ENABLED` e nenhum salão o usa.
- O cadastro pela janela da Meta já aceita um identificador de solução (`META_ES_SOLUTION_ID`).
- O limite mensal só existe na Divulgação (`broadcasts/store.ts`), por profissional ativa. Lembretes, confirmações, aniversários, respostas e conversa manual não conferem nada. `entitlements.ts` tem a regra por vaga, mas ninguém a usa.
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

**Ajustes > WhatsApp**, com dois saldos sempre em quantidade, nunca em custo:

```
Mensagens de dezembro
Avisos        940 de 1.200     [=======---]
Promoções     62 restantes
              [Comprar pacote]
```

- **80% dos avisos:** push e faixa no app: "Você já usou 80% dos avisos deste mês."
- **100%:** push e faixa fixa: "Seus avisos pararam. Compre um pacote para voltar a enviar." Pausa tudo o que o Bubbly envia: lembretes, confirmações, respostas automáticas e conversa manual pelo Bubbly. O recebimento continua, e a dona pode responder pelo app do WhatsApp no celular.
- Depois da compra ou da virada do mês, os envios voltam. Aviso cujo momento já passou não sai atrasado.
- **Promoção:** a dona escreve, vê quantas clientes recebem e quanto resta. Sem saldo para todas, não cria e oferece o pacote. Ao confirmar, aparece "Em análise pela Meta". Aprovada, sai aos poucos no horário comercial. Recusada, mostra o motivo e não gasta saldo.
- **Aniversário:** ligar a chave exige saldo de promoções. Se o saldo acabar, o parabéns não sai e a dona é avisada uma vez no mês.
- **Compra:** pagamento único pelo Mercado Pago (Pix ou cartão), só pela dona. O saldo entra quando o pagamento é confirmado.

Todas as telas passam por prancha HTML aprovada antes do código, feita com o design system.

## 7. Desenho técnico

### 7.1 Limite (não depende da Gupshup)

- Dois saldos por salão: `notice` e `promo`. Mês civil de Brasília.
- Tabela `wa_usage`: uma linha por tentativa de envio, com `tenant_id`, `bucket`, `status` (`reserved`, `sent`, `released`), `external_id`, `created_at`. RLS por salão. Índice por salão, saldo e data.
- **Antes de enviar:** numa transação curta própria, trava a linha do salão, soma `reserved` e `sent` do mês, compara com o direito e grava a reserva. A chamada externa ocorre fora dessa transação.
- **Depois:** sucesso vira `sent`. Recusa certa ou credencial inválida vira `released`. Tempo esgotado ou erro 5xx continua contando, porque a mensagem pode ter saído. Falha recebida depois pelo webhook (`failed`) devolve o saldo.
- **Reserva sem resposta** (o processo caiu) continua contando até o fim do mês. É o lado seguro: a mensagem pode ter saído. Cada nova tentativa é outra linha, porque pode ser outra cobrança. Evitar envio repetido continua sendo papel das filas atuais.
- A conferência envolve a porta em `messagingForTenant`, para todo provedor pago pela Bubbly (hoje só `gupshup`; no `meta` direto quem paga é o salão). Quem envia não precisa lembrar dela.
- **Saldo de cada envio:** `sendNotice` usa a categoria do modelo em `templates.ts` (só `aniversario` é marketing, mesmo com a conversa aberta). A Divulgação usa um método próprio da porta, sempre `promo`. `sendText` e foto usam `notice`.
- **Plano atrasado, só consulta ou encerrado:** conferido no mesmo lugar, com motivo próprio no erro. O envio não ocorre e a dona vê a faixa com o motivo. Nas filas vale a mesma regra do saldo: sai depois se ainda fizer sentido, senão é descartado.
- O limite liga junto com `WHATSAPP_GUPSHUP_ENABLED`. O comentário sobre `BILLING_ENFORCE` sai.
- Erro novo `MessagingQuotaError`, com código de tela próprio. Lembretes e filas não o tratam como falha temporária: não repetem em laço.
- **Direito de avisos** = `entitlementsFor(plano).msgFranchise` + pacotes de aviso válidos. **Direito de promoções** = pacotes de promoção válidos.
- **Ordem de consumo:** primeiro o do plano, depois o pacote que vence antes. O que um pacote cobriu em um mês não volta no seguinte. Regra pura em `billing/packs.ts`, com teste da virada de mês.
- Nos salões da Gupshup, `broadcasts` passa a ler o saldo `promo`. Nos outros provedores a regra por profissional ativa continua. A Divulgação já é só do Empresa.
- Os alertas de 80%, 100% e aniversário sem saldo têm marca por salão e mês, para não repetir.
- Conta de teste (`billing_test`) usa o plano simulado pelo admin, com o mesmo limite. Cortesia também tem limite.

### 7.2 Pacotes

- `plans.json` ganha `kind: "notice" | "promo"` em cada pacote e os dois de promoção.
- Migration nova: `billing_message_packs.kind` e os ids `promo_100` e `promo_300` no `CHECK`.
- O id do pacote passa a vir do `plans.json`; hoje `packs.ts` o deriva da quantidade, o que não distingue os dois tipos.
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
- **Código do agendamento online:** passa a usar a porta do salão, com um modelo da categoria autenticação. Gasta o saldo de avisos. Sem saldo, a página de agendamento mostra que o código não pode ser enviado agora e oferece falar com o salão.
- **Modelos:** o mesmo catálogo `templates.ts`, enviado no formato da Gupshup. O estado fica em `whatsapp_meta_templates`, que já é por salão e chave.

### 7.4 Promoção como modelo

- Cada promoção vira um modelo `MARKETING` do salão, com o nome da cliente como variável e o rodapé "responda SAIR". O texto não começa nem termina com variável.
- `broadcasts` ganha os estados `in_review` e `rejected`, o nome do modelo e o motivo da recusa.
- O saldo é conferido ao criar e reservado a cada envio. Se acabar no meio, o restante espera e a dona é avisada.
- Autorização da cliente, SAIR e horário comercial continuam como hoje.

## 8. Ordem de entrega

Cada parte tem plano e PR próprios. Nada fica visível ao salão enquanto a chave estiver desligada.

1. **Limite e saldos**, com testes de concorrência e virada de mês.
2. **Provedor Gupshup** com números de teste, depois das respostas da Gupshup.
3. **Telas e compra de pacotes**, após a prancha aprovada.
4. **Promoção e aniversário** como modelos de marketing.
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

A parte 1 pode começar sem essas respostas, porque o limite não depende do fornecedor. As partes 2, 3 e 4 esperam. Se a resposta 2 ou 3 for não, o desenho volta para revisão.

## 10. Riscos

- **Carteira vazia para todos os salões de uma vez.** Alerta ao admin por saldo mínimo, conferido pelo worker.
- **Token geral vencido para todos.** Alertas acima e passo a passo de troca na documentação.
- **Aprovação da Meta** (vídeos e acesso avançado) pode demorar. A parte 1 não depende dela.
- **Promoção recusada ou demorada.** A tela avisa antes que o envio não é imediato.
- **Câmbio e reajuste.** Os preços dos pacotes ficam em `plans.json` e são revistos a cada nova tabela da Meta.

## 11. Fica a critério de quem constrói

Nomes de arquivos, divisão das migrations, formato dos testes e detalhes internos, desde que respeitem as regras acima e os padrões do projeto.
