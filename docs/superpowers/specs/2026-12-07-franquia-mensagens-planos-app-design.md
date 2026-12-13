# Franquia de mensagens, pacote extra e planos dentro do app · Design

**Data:** 07/12/2026 · **Status:** para aprovação do Fernando
**Escopo ampliado em 07/12 (12h51):** Empresa (3 faixas) e Agenda automática (IA) entram **disponíveis** já nesta entrega, no site e no app; deixam de ser "em breve".
**Origem:** pedido do Fernando (07/12): "plano de aumento de mensagens caso o usuário estoure o mês, tudo explicado na página de planos e a página de planos dentro do app para ajustar". Decisões de 07/12: pacote pré-pago (A), troca imediata com cobrança proporcional (A), tirar os 2 meses grátis só da Agenda automática no anual (A).
**Base:** `2026-12-04-planos-cobranca-assinante-design.md` (cobrança do Individual, desligada por chave) e a planilha `Projetos/custo-planos-bubbly-margem30.xlsx`.

## 1. Intenção
Hoje o plano não limita nem mede o uso de mensagens. O custo (WhatsApp oficial + IA) cresce com o uso, e a margem mínima de 30% das empresas depende de uma franquia. Este trabalho: (a) mede as mensagens do sistema e avisa o estabelecimento; (b) vende pacote extra quando a franquia acaba; (c) explica franquia e extras na página de planos; (d) deixa o estabelecimento ver e trocar de plano dentro do app.

## 2. Metas
1. Contador mensal de mensagens por estabelecimento, com avisos em 80% e 100% da franquia.
2. Pacote pré-pago de mensagens extras, comprado no app pelo Mercado Pago.
3. Página de planos (site e app) com franquia, avisos e extras explicados em linguagem simples, mesmo texto nos dois lugares.
4. **Empresa e Agenda automática contratáveis** (site e app): faixas 2 a 3, 4 a 6 e 7 a 10 profissionais, e a Agenda automática (IA) como adicional do Individual e de cada faixa, mensal e anual. `available: true` para todos em `plans.json`.
5. Troca de plano no app: Individual → Empresa, adicionar Agenda automática, subir de faixa, mensal ↔ anual. Efeito imediato com cobrança proporcional. Downgrade só no fim do ciclo.
6. Tudo atrás da chave `BILLING_ENABLED` (mesma do design de 04/12). Preços só em `plans.json`.

## 3. Não metas
- Bloqueio de acesso por plano (continua tudo livre; ver 04/12).
- Cobrança automática de excedente na fatura (descartada: risco de susto na fatura).
- Pix recorrente, nota fiscal, compra nas lojas.
- Backfill de mensagens anteriores ao contador.

## 4. Anti-metas
- Cobrar o extra duas vezes ou creditar mensagens sem pagamento confirmado na API do MP.
- Cortar atendimento no meio de uma conversa por falta de franquia sem aviso prévio (ver 5.3).
- Cobrar a troca de plano com valor vindo do navegador.
- Site e app mostrando franquia ou preço diferentes.
- Contar mensagem do celular da dona (`kind = 'phone'`) como mensagem do sistema.

## 5. Como funciona

### 5.1 Franquia
- **70 conversas por profissional por mês**, somadas na empresa (2 a 3 profissionais = 210 compartilhadas). Mantém a decisão do dia 07/12.
- Para medir e vender, a unidade é a **mensagem**: franquia em mensagens = conversas × 8 (hipótese de 8 mensagens por conversa; é estimativa, ajustar quando houver dado real). Individual = 560 mensagens/mês.
- Conta como mensagem do sistema o mesmo critério do PR de contagem do admin (04/12): `direction = 'out'`, `kind <> 'phone'`, `delivery <> 'failed'`; período = mês do calendário em America/Sao_Paulo. Reusa a consulta de `features/admin/usage.ts`, extraída para um módulo comum (uma verdade só).
- `plans.json` ganha `includedMessages` por plano e o pacote (`messagePack`: 1.000 mensagens, R$ 90,00 em centavos).

### 5.2 Pacote extra (pré-pago)
- Tabela nova `message_packs` (por estabelecimento): `pack_size`, `remaining`, `amount_cents`, `mp_payment_id` único, `status` (`pending`, `paid`), `purchased_at`, `expires_at`. Linha só vira `paid` depois de o pagamento ser lido na API do MP (mesmo padrão do webhook de 04/12, rota de billing, valor conferido contra `plans.json`).
- Compra pelo Pix ou cartão da página do Mercado Pago (`/v1/payments` ou checkout), nunca dado de cartão no Bubbly.
- **Consumo:** acabada a franquia do mês, as mensagens saem do saldo do pacote (mais antigo primeiro). Saldo **não expira por mês**; validade de 12 meses (decisão minha, ver 8).
- **Franquia do mês zera no dia 1º**; saldo de pacote não zera.

### 5.3 Avisos e o que acontece sem franquia nem pacote
- Aviso (push + faixa em Ajustes › Plano) aos 80% e aos 100% da franquia, uma vez por mês cada, com botão "Comprar pacote".
- Passou de 100% e sem pacote: **o sistema continua enviando confirmação e lembrete de agendamento** (mensagens que protegem a agenda e a receita do cliente) e **pausa só as respostas da IA** até comprar pacote ou virar o mês. Decisão minha (ver 8) para não prejudicar o salão no meio do dia; custo é limitado porque a IA é o item caro.
- Bloqueio total ficou como não meta.

### 5.4 Planos dentro do app (Ajustes › Plano)
Estende a seção `/ajustes/plano` do design de 04/12 (hoje só Individual; Empresa e Agenda aparecem "em breve"):
- **Estado:** plano atual, intervalo, próxima cobrança, uso do mês (barra de mensagens usadas / franquia), saldo de pacote.
- **Planos:** no celular, cartões com rolagem lateral e encaixe para ver os outros planos (como no site); o plano atual vem centralizado e marcado.
- **Explicação:** os mesmos textos da página de planos do site (franquia, 80%/100%, pacote, o que acontece ao acabar).
- **Ações (sheets):** mudar de plano, adicionar Agenda automática, mudar para anual, comprar pacote, cancelar.
- Empresa e Agenda nascem disponíveis, lendo `plans.json`.

### 5.4b Empresa e Agenda automática (preços de 30% de margem)
| | Base | Agenda automática | Total mensal |
|---|---|---|---|
| Individual | R$ 39,90 | R$ 39,90 | R$ 79,80 |
| Empresa 2 a 3 | R$ 129,90 | R$ 209,90 | R$ 339,80 |
| Empresa 4 a 6 | R$ 239,90 | R$ 419,90 | R$ 659,80 |
| Empresa 7 a 10 | R$ 389,90 | R$ 699,90 | R$ 1.089,80 |

- Licença **por faixa**, não por profissional em uso: cadastrar mais um profissional dentro da faixa é grátis e sem autorização; passou do limite da faixa, sobe de faixa e cobra a diferença (5.5).
- Agenda automática = IA que atende e agenda pelo WhatsApp. Sem ela, o plano só tem lembretes e confirmações; a pausa por franquia (5.3) afeta só a IA.
- Franquia compartilhada na empresa (210 / 420 / 700 conversas) e contador único por estabelecimento.
- Assinatura única por estabelecimento com valor = base + Agenda (uma preapproval só); adicionar ou tirar a Agenda é troca de plano (5.5).
- Anual: base 10 pagos para 12; Agenda 12 pagos (5.6). Totais anuais com Agenda a recalcular.
- Muda o design de 04/12: a não meta "assinatura do Empresa e da Agenda" sai; o modelo de dados de `billing_subscriptions` já comporta `plan_id` e valor, e ganha `has_agenda boolean` e `professionals_limit`.

### 5.5 Troca de plano (imediata, com cobrança proporcional)
- Subida (mais profissionais, Agenda): vale na hora. Valor da diferença = (preço novo − preço atual) × dias restantes do ciclo ÷ dias do ciclo, calculado no servidor a partir de `plans.json`.
- O Mercado Pago tem valor fixo por assinatura: a troca **cancela a preapproval atual e cria outra** com o valor novo. Cobrança proporcional é um pagamento avulso (Pix/cartão) confirmado pela API antes de ativar o plano novo; só então a assinatura nova começa no fim do ciclo atual (mesmo cuidado de "nunca duas cobranças no mesmo período" do 04/12).
- Faixa da empresa passando de 3 para 4 profissionais: o sistema sobe de faixa e cobra a diferença; não bloqueia o cadastro.
- Descida: só no fim do ciclo (agendada, sem cobrança).

### 5.6 Preços do anual
- Base: 10 meses pagos para 12 (continua).
- **Agenda automática no anual: 12 meses pagos, sem desconto** (decisão A de 07/12), para manter a margem perto de 30%.
  Agenda anual = Individual R$ 478,80 · 2 a 3 R$ 2.518,80 · 4 a 6 R$ 5.038,80 · 7 a 10 R$ 8.398,80 (12 × o mensal).
- Os totais anuais (base + Agenda) mudam; a planilha deve ser atualizada e a margem recalculada antes de publicar os valores.

### 5.7 Site
**Celular:** os cartões de plano (Individual, Empresa 2 a 3, 4 a 6, 7 a 10) ficam numa fileira com **rolagem lateral** e encaixe (scroll-snap), com o próximo cartão aparecendo pela borda para indicar que há mais e pontinhos de posição; no computador ficam lado a lado. Mesmo comportamento na tela de planos do app (5.4). Sem biblioteca (CSS `overflow-x` + `scroll-snap`), alvo de toque de 44px e foco visível por teclado.

Seção `#planos`: acrescenta bloco "O que está incluso" (franquia por profissional), "Se acabar" (aviso 80/100, pacote de 1.000 mensagens por R$ 90) e a nota do anual da Agenda. Gerado de `plans.json` pelo script do site, com o teste de consistência que já existe.

## 6. Abordagens consideradas
| | Escolhida? | Ganha | Perde |
|---|---|---|---|
| **A. Pacote pré-pago** | **Sim** | Sem surpresa na fatura, custo coberto antes de gastar | Cliente precisa comprar antes de continuar com IA |
| B. Excedente cobrado na fatura | Não | Simples para o cliente | Susto na fatura, calote, MP com valor fixo por assinatura |
| C. Corte sem cobrança | Não | Zero custo extra | Sem receita, salão sem atendimento |

Troca de plano: **imediata com proporcional (escolhida)** vs. só no próximo ciclo (mais simples, mas o cliente espera para usar o que contratou).

## 7. Divisão em entregas (um PR cada, nessa ordem)
1. **Medir e avisar:** módulo comum de contagem, `includedMessages` em `plans.json`, avisos 80/100, barra de uso em Ajustes › Plano.
2. **Pacote extra:** `message_packs`, compra pelo MP, consumo do saldo, pausa da IA ao acabar, texto no site e no app.
3. **Empresa e Agenda contratáveis:** faixas, adicional, site e app mostrando e vendendo (assinatura de 04/12 estendida), mais admin lendo as novas faixas.
4. **Troca de plano no app:** sheets de troca, cobrança proporcional, cancelar e recriar preapproval, downgrade agendado.

A 2 depende da 1; a 3 e a 4 dependem da cobrança de 04/12 (preapproval); a 4 é a mais arriscada (dinheiro). Sem migration fora de `message_packs` e colunas de agendamento de downgrade.

## 8. Calls minhas (Fernando pode trocar)
- 1 conversa = 8 mensagens (estimativa), franquia em mensagens = conversas × 8.
- Pacote de 1.000 mensagens por R$ 90, validade 12 meses, sem expirar no virar do mês.
- Sem franquia e sem pacote: confirmações e lembretes continuam, só a IA pausa.
- Avisos em 80% e 100%, uma vez por mês cada.

## 9. Verificar antes de construir
- Custo Meta (R$ 0,045/mensagem), IA (R$ 0,03/mensagem), infra R$ 5 e taxas: estimativas; preços de R$ 90 por 1.000 mensagens saíram delas. Conferir com a primeira fatura real.
- Margem do anual da Agenda a 12 meses: ainda não recalculada; atualizar a planilha antes de fixar os valores em `plans.json`.
- A API do MP aceita pagamento avulso proporcional e cancelar/recriar a preapproval sem perder o histórico: conferir na documentação na hora.
- Preços de concorrentes vêm de fontes secundárias; não usar como referência pública sem conferir.

## 10. Segurança e testes
Mesmas regras do design de 04/12 (HMAC, idempotência, recurso relido na API, valor conferido contra `plans.json`, segredo só em variável, logs sem e-mail). Testes novos: contagem ignora `phone` e `failed`; aviso 80/100 uma vez por mês; saldo consumido na ordem e nunca negativo; pacote só credita com pagamento confirmado e valor igual; pausa da IA sem pausar lembrete; cálculo proporcional (inclusive ciclo de 28 e 31 dias); downgrade só no fim do ciclo; RLS de `message_packs`.

## 11. Deixado ao construtor
Nomes de arquivos e componentes, texto exato dos avisos e toasts, ícones, formato do log, intervalo de polling, se a barra de uso reaproveita componente `@webcode`.
