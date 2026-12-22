# Desenho: salão Empresa, gestão da equipe e agendamento online

> 02/12/2026. Decidido com o Fernando na thread "Refinar plano de salão Empresa e agendamento online".
> Origem: `Projetos\bubbly-auditoria\ideia-salao-empresa-agendamento-online.md` (PC) e o plano de 15/11 `docs/superpowers/plans/2026-11-15-pagamentos-planos-empresa.md` (branch `claude/pagamentos-planos`).
> Prancha: `Projetos\bubbly-auditoria\prancha-gestao.html` (aguardando aprovação).
> Marcado **[call]** = decisão minha dentro do que foi combinado; o Fernando pode corrigir.

## 1. Por que

O Bubbly deixa de ser "a agenda da manicure" e vira a agenda de qualquer salão (unha, sobrancelha, cílios, barbearia), da autônoma ao salão com equipe. Três motores de receita e retenção:
1. **Plano Empresa** com equipe, papéis e gestão (o que Trinks, Fresha e Gendo cobram caro).
2. **Link público de agendamento** com cadastro da cliente pelo telefone e sinal pago online: aquisição 24h e menos falta.
3. **Plano adicional "Agenda automática"**: a IA agenda sozinha pelo WhatsApp, só para quem quer.

Sucesso: um salão com 3 a 5 profissionais roda o dia inteiro no Bubbly, a dona vê quanto cada uma rendeu e quanto deve pagar, e a cliente marca sozinha pelo link sem a dona responder mensagem.

## 2. Objetivos, fora de escopo e anti-objetivos

**Objetivos**
- Várias profissionais por salão, cada uma com agenda, serviços, horários e vínculo próprio.
- Papéis com acesso restrito (dona, gerente, profissional). Plano Individual não muda.
- Página Gestão: visão geral com gráficos, equipe e relatórios exportáveis (PDF e planilha).
- Comissão automática conforme o vínculo de cada profissional.
- Link público `bubbly.app.br/<slug>` com serviço → profissional → horário, cadastro da cliente por telefone e sinal online (Pix, crédito, débito) confirmado automaticamente.
- Pré-reserva de 15 min: com sinal obrigatório, só vira agendamento depois do pagamento confirmado.
- Avisar a profissional (push no app + WhatsApp pelo número do salão) quando uma cliente agenda pelo link ou pelo WhatsApp do salão.
- Dono controla tudo: cada recurso liga e desliga.
- Depois do núcleo: lista de espera, NPS com convite para o Google, ficha de anamnese, campanha de aniversário.

**Fora de escopo agora:** NFS-e, vale-presente, marketplace/app do cliente, multiunidade, estoque, divisão automática do pagamento entre salão e profissional, cobrança da assinatura do Bubbly (Bloco B, já adiada).

**Anti-objetivos (falha mesmo funcionando)**
- Duas clientes com o mesmo horário da mesma profissional (a trava tem que ser no banco).
- Agendamento "confirmado" sem o sinal pago, quando o sinal é obrigatório.
- Profissional vendo caixa do salão, colegas ou clientes que não atendeu.
- Bot conversando fora de contexto: a IA só classifica, o sistema age com texto fixo.
- O Bubbly guardando dinheiro de salão ou de cliente.
- Cartão da cliente salvo no Bubbly.

## 3. Restrições

- Next.js + Postgres com RLS por `tenant_id` (Railway), worker pg-boss, Evolution/Baileys, Better Auth. Migrations SQL versionadas em `src/db/migrations/`, a próxima livre é **0073**. Migration só com ok do Fernando, testada em banco `_test` descartável.
- `.env.local` aponta para produção: testes de banco só com `tests/db-guard.ts`.
- UI: Lavanda Digital, Quicksand, tema claro, vidro, roxo #6D4AFF, skills `webcode-*`. Ações sempre em folha/diálogo, nunca página nova. Prancha aprovada antes de cada UI nova (HTML local, não artifact).
- Mensagens: o sistema só informa; a única conversa é pedir confirmação. Rodar Haiku 5.5 só quando a regra não entende (como hoje em `messaging/inbound.ts`). Jev descartado em 02/12.
- Cadastro público aberto e sem cobrança (01/12): migrations rodam direto em produção no deploy da main.

## 4. Abordagens consideradas

**Segmento 0 (base de equipe)**
- *Escolhida:* branch nova a partir da main, portando os commits A1–A7 da `claude/pagamentos-planos` um a um, com migrations renumeradas (0036→0073, 0037→0074, 0038→0075, 0047→0076). Depois fechar o PR #175 e apagar a branch antiga.
- *Descartada:* mergear a main na branch antiga (48 arquivos em conflito, migrations com números já usados, risco de regressão silenciosa).

**Quem recebe o dinheiro (D1)**
- *Escolhida:* Mercado Pago **do salão** via OAuth (e, por escolha do dono, da profissional, ver §6.3). O Bubbly só cria a cobrança e lê o webhook.
- *Descartadas:* conta da plataforma com split (o Bubbly passaria a guardar e repassar dinheiro); Pix manual (não confirma sozinho).

**WhatsApp (D2):** um número dedicado por salão (o que já existe com a Evolution). Profissionais não conectam o número delas.

**Planos (D3):** link público e sinal online em todos os planos; equipe, papéis, gestão e IA de encaminhamento no Empresa.

**IA agenda sozinha (D4):** plano adicional para Individual e Empresa, ligado por salão. Sem o plano, a IA só classifica e o sistema responde com o link fixo.

**IA das mensagens:** Haiku 5.5, só classifica (avaliação de 02/12: claude.ai/artifact/FXFJFadbWMXnD6egfh76S7). Regra primeiro, IA só no que a regra não entende.

## 5. Papéis e acesso

| | Dona | Gerente | Profissional |
|---|---|---|---|
| Agenda | todas | todas | só a dela |
| Clientes | todas | todas | só as que atendeu **[call]** |
| Caixa, Financeiro, Carteira do salão | sim | não | não |
| Gestão (visão geral, relatórios) | sim | só Equipe, sem dinheiro | não; vê "Meus números" |
| Equipe (convidar, vínculo, comissão) | sim | convidar e horários, sem comissão **[call]** | não |
| Ajustes do salão, WhatsApp, Mercado Pago, Recursos | sim | não | não |

- Base: a branch antiga já tem `memberships.role in ('owner','admin','professional')`, `professionals`, permissões nas actions (A3) e telas por papel (A6). `admin` vira "Gerente" na UI.
- A trava vale no servidor (actions e consultas com filtro por `professional_id`), não só na tela. **[call]** RLS continua por salão; o recorte por profissional fica na camada de dados, com teste por papel.
- Cliente atendida por duas profissionais aparece para as duas; cada uma vê só o próprio histórico com ela.
- A 0036 da branch apaga o vínculo extra de quem tem dois salões. Antes de portar, contar em produção (consulta só de leitura) quantos usuários têm mais de um vínculo.

## 6. Equipe, vínculo e comissão

### 6.1 Vínculo por profissional (escolha do dono, os três convivem no mesmo salão)
1. **Funcionária:** salário fixo (só informativo no relatório) + comissão opcional em %.
2. **Parceira** (Lei do Salão-Parceiro, 13.352/2016): o salão fica com X% de cada serviço e ela com o resto.
3. **Aluguel de espaço:** valor fixo por dia, semana ou mês; os serviços são dela.

### 6.2 Cálculo
- Base: **valor recebido** do atendimento (desconto, promoção e sessão de pacote reduzem). **[call]**
- Padrão em % por profissional; exceção por serviço fica para depois.
- Falta com sinal retido: sinal entra na base da profissional. **[call]**
- Comissão automática é um recurso que o dono liga ou desliga.

### 6.3 Onde o dinheiro cai (escolha do dono, por profissional)
- **Conta do salão** (padrão): relatório mostra "a pagar à profissional".
- **Conta da profissional:** ela conecta o próprio Mercado Pago; o relatório mostra "a receber da profissional" (parte do salão ou aluguel).
- **Divisão automática** (R$ 50 → R$ 40 + R$ 10) fica fora agora: no Mercado Pago a taxa do split vai para o dono do app (Bubbly), o que contraria "o Bubbly não guarda dinheiro". Estudar depois com o Mercado Pago.

## 7. Página Gestão (prancha `prancha-gestao.html`)

- Abas **Visão geral / Equipe / Relatórios**, só para dona (gerente vê Equipe).
- Visão geral: faturado (grande, roxo), ocupação, ticket médio, sinais pagos x pendentes x vencidos, faltas e cancelamentos, clientes novas x que voltaram, por profissional, por serviço, ocupação por dia e turno. Filtro de período e profissional.
- Relatórios: comissões, atendimentos, sinais, faltas; filtro de período e profissional; exportar PDF e planilha (CSV).
- Profissional: aba "Meus números" (comissão, atendimentos, ocupação, próximas clientes).
- Números calculados por consulta agregada no Postgres, sem tabela de resumo no v1. **[call]** Revisar desempenho com 12 meses de dados.

## 8. Recursos do salão (dono liga/desliga)

Tela em Ajustes > Recursos: comissão automática, link público, sinal (nenhum / opcional / obrigatório, valor fixo ou %, exceção por serviço), aprovar agendamento do link antes de valer, lista de espera, NPS/avaliação, campanha de aniversário, lembrete de retorno, ficha de anamnese, IA no WhatsApp, Agenda automática (plano adicional), o que a profissional vê. Guardado em colunas do `tenants` ou tabela `tenant_features` **[call: tabela, para não inflar `tenants`]**.

## 9. Link público e cadastro da cliente

### 9.1 Fluxo
1. `bubbly.app.br/<slug>`: a página vive no app (`app.bubbly.app.br/s/<slug>`) e o site redireciona o endereço curto; slugs reservados para as páginas do site. **[call]** mostra salão, serviços e profissionais (inclusive de aluguel).
2. Serviço(s) → profissional ou "qualquer uma" → dia e horário livres da profissional.
3. Telefone → código no WhatsApp (pelo número do salão) → na 1ª vez só o nome; nas próximas, "Oi, Ana!" com dados e histórico naquele salão. Cookie de aparelho lembrado por 90 dias. **[call]**
4. Sem sinal: agendamento nasce confirmado (ou "aguardando a dona", se ligado). Com sinal: §10.
5. A profissional recebe push e WhatsApp; a cliente recebe a confirmação no WhatsApp.

### 9.2 Identidade da cliente
- A cliente é `clients` daquele salão, achada pelo telefone (normalizado E.164). **[call]** Sem conta global entre salões no v1: mais simples e respeita LGPD (cada salão é controlador dos seus dados).
- Cartão salvo é opcional e fica no Mercado Pago do salão (Customers & Cards). O Bubbly guarda só `mp_customer_id` e "Visa final 4242". Vale só no salão onde foi salvo.

### 9.3 Proteções
- Link público só liga com o WhatsApp do salão conectado (código, confirmação e aviso saem por ele). **[call]**
- Limite por IP e por telefone no envio de código e na criação de pré-reserva.
- Página nunca mostra nome de outras clientes.
- Privacidade do site cita agendamento público e Mercado Pago.

## 10. Pré-reserva e sinal online

- Pré-reserva = agendamento com status novo `held` + `hold_expires_at` (15 min, ajustável) e `payment_id`. **[call]** Uma tabela só, porque `EXCLUDE` não cobre duas tabelas.
- Trava no banco: `EXCLUDE USING gist` por profissional + intervalo sobre agendamentos ativos e `held` vivos. Agenda, caixa e lembretes ignoram `held`.
- Com sinal obrigatório, "aprovar antes de valer" fica desligado: o pagamento é a confirmação. **[call]**
- Devolver sinal pago online: estorno pela API do Mercado Pago quando a política mandar devolver; crédito e retenção seguem a Carteira. **[call]**
- Pré-requisito externo: aplicação do Bubbly no Mercado Pago (CNPJ da WebCode, redirect do OAuth, credenciais de teste). Passo do Fernando; bloqueia o segmento 5.
- Pagamento: Checkout do Mercado Pago (Bricks) com Pix, crédito e débito, criado com o token OAuth da conta que recebe (§6.3).
- Webhook com verificação `x-signature` e idempotência (`payments_online.external_id` único). Pago → hold vira agendamento + sinal no extrato (`client_ledger`) + avisos.
- Job no worker a cada minuto expira holds vencidos.
- Pagamento que chega depois do prazo: se o horário está livre, confirma; se não, vira crédito da cliente e a dona é avisada.
- Cancelamento segue a política já aprovada da Carteira (19/11).
- Tokens OAuth cifrados como os do Google; desconectar revoga.

## 11. WhatsApp e IA

### 11.1 Respostas da cliente sem menu numerado (decidido 02/12, vale para todos os salões)
- Os avisos deixam de mostrar "1 - Confirmado / 2 - Reagendar / 3 - Cancelar". A pergunta fica natural ("Pode me confirmar?").
- **O Haiku lê toda resposta** ao aviso e classifica em confirmar, reagendar, cancelar ou outra coisa. A regra de palavras fica só como reserva quando a IA falhar ou estourar o limite do salão. Números enviados por quem recebeu aviso antigo continuam valendo.
- **Reagendar** (sem o plano Agenda automática): o sistema pergunta se ela tem um dia ou horário de preferência; a resposta dela vai para a profissional, que verifica e responde. O sistema não oferece horários sozinho.
- Cancelar e confirmar seguem as regras de hoje (alerta à dona, crédito/sinal pela Carteira). Fora disso, silêncio e aviso à dona, como hoje.
- Textos editáveis na Central de mensagens continuam; os modelos de resposta ganham a pergunta de preferência de data.

### 11.2 Salão Empresa
- Um número por salão. Profissional recebe aviso de agendamento pelo número do salão no WhatsApp dela (opt-in da profissional, ligado por padrão **[call]**).
- Haiku classifica em 10 intenções (avaliação de 02/12). Sem plano Agenda automática: "agendar" e "remarcar" pedidos fora de um aviso respondem com o link fixo do salão. Preço e endereço ficam com a equipe (vira aviso). Conversa pessoal nunca recebe resposta.
- Com Agenda automática: a IA propõe horários livres e confirma, sempre por texto montado pelo sistema. Plano e eval à parte.

## 11b. Planos e liberação

- Tudo é construído agora e fica **liberado de graça para teste** enquanto não há cobrança.
- Campo de plano no salão (`individual` / `empresa` + adicional `agenda_automatica`) criado já, mas **sem trava** até a cobrança começar. Quando a cobrança começar, os recursos do Empresa e o adicional só funcionam com o plano ativo.
- O salão vira Empresa sozinho ao cadastrar a 2ª profissional; a Agenda automática é ligada à mão no /admin até a cobrança.
- Site: planos Empresa e Agenda automática aparecem com selo "em desenvolvimento".
- **Uma pessoa, um salão** por enquanto. A migration não apaga vínculos: antes de portar, consulta só de leitura em produção; se houver alguém com dois vínculos, o Fernando decide caso a caso. Vários salões por login só se surgir necessidade.
- **Pagamento na conta da profissional:** o dinheiro é dela. Sinal, crédito e devolução daquele atendimento ficam com ela (lançamentos com `professional_id`); ela ganha "Meu caixa" só com isso; o salão vê o que ela deve (parte ou aluguel).

## 12. Depois do núcleo

- **Lista de espera:** cliente entra pelo link quando não há horário; ao cancelar, o sistema avisa a primeira da fila com link (prazo curto).
- **NPS:** no 10º atendimento (ajustável) pergunta "de 0 a 10" pelo WhatsApp. O convite para avaliar no Google vai para **todas** que responderem (o Google proíbe pedir só para quem deu nota alta); nota baixa avisa a dona.
- **Anamnese:** ficha de saúde por cliente (alergias etc.), com consentimento explícito (dado sensível na LGPD); só dona e a profissional que atende veem.
- **Campanha de aniversário e lembrete de retorno** (retorno já existe): com limite diário e SAIR.

## 13. Segmentos (um PR cada)

0a. Respostas sem 1/2/3 com Haiku e pergunta de data ao reagendar (§11.1). Independe do Empresa; pode ir primeiro.
0. Base de equipe portada da branch antiga (migrations 0073–0076), furo "fora do expediente em Todas", e2e `equipe.spec.ts`. Fechar o #175 e apagar a branch antiga.
1. Papéis com acesso restrito (Gerente, recorte por profissional) + vínculo e comissão + Recursos do salão.
2. Página Gestão (visão geral, relatórios, exportar) + Meus números.
3. Tipo de negócio e textos neutros (alinhar com a thread de mascotes/1º acesso).
4. Link público sem pagamento: slug, página, cadastro por telefone com código, trava de sobreposição, aviso à profissional.
5. Mercado Pago OAuth + pré-reserva + sinal online + webhook + expiração (+ conta da profissional, §6.3).
6. IA do WhatsApp com as 10 intenções e link fixo.
7. Lista de espera, NPS + Google, anamnese, aniversário.
8. Plano adicional Agenda automática (desenho próprio).

## 14. O que fica para quem constrói

Nomes de tabelas e colunas, formato dos gráficos (SVG próprio ou biblioteca leve), layout do PDF, ordem interna dos commits, textos de microcopy dentro do tom do Bubbly.
