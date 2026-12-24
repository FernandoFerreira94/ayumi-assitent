# Bolha (mascote, IA do WhatsApp do salão e bot da Bubbly)

**Atualizado em 23/12/2026 (chamados pelo WhatsApp).** Só fatos conferidos no código da `main`; o que é só plano vem marcado. Detalhes de leitura de respostas em [whatsapp.md](whatsapp.md), [lembretes.md](lembretes.md) e [avisos-push.md](avisos-push.md).

**Legenda de status:** **No ar** = código na `main`. **Só no Empresa** = apenas em `origin/claude/empresa`. **Planejado** = decisão ou texto de produto, não está no código.

## Atenção: três coisas chamadas "Bolha"

| | 1. IA do WhatsApp do salão | 2. Bolha da Bubbly (bot de vendas e suporte) | 3. Bolha, o mascote |
|---|---|---|---|
| O que é | Leitura das respostas das clientes aos lembretes (confirmar, remarcar, cancelar) | Atende pelo WhatsApp quem chega interessado na Bubbly | Personagem padrão do app (ícone, login, splash, falas do painel) |
| Onde roda | WhatsApp **do salão**, com a voz da dona, pelo número dela | WhatsApp **da própria Bubbly**, um número só | Na tela do app e no push |
| Quem fala com ela | Clientes da dona | Dona de salão ou profissional que ainda não é cliente | Só visual, não conversa |
| Modelo | Haiku, só classifica a intenção | Haiku (`claude-haiku-5-5`), responde com base fixa | Nenhum |
| Código | `features/messaging` (`classify.ts`, `ai-policy.ts`, `inbound.ts`) | `features/bolha`, rota `api/whatsapp/bolha` | `components/brand` (ver [marca-ui.md](marca-ui.md) e [perfil-ajustes.md](perfil-ajustes.md)) |
| Status | **No ar** | **No ar no código**; falta ligar o número (ver Pendente) | **No ar** |

Na tela e nas mensagens às clientes, o texto automático do salão **não se apresenta como Bolha**: sai com a voz da dona, pelo número dela. O nome Bolha aparece como mascote do app e como assistente do número da Bubbly.

---

# Parte A: a IA do WhatsApp do salão

## O que ela faz sozinha x o que pede a dona

### Faz sozinha (No ar)

Só **quando a cliente está respondendo a um lembrete** e a IA tem certeza (confiança ≥ 0,9, `AI_MIN_CONFIDENCE`):

- **Confirmar:** o horário vira confirmado e a cliente recebe o agradecimento ("Prontinho! Seu horário de … está confirmado").
- **Registrar pedido de remarcar ou cancelar:** vira `reschedule_requested`. O horário **continua reservado**, nada é cancelado nem movido. A cliente recebe "Recebi seu pedido…" e, no remarcar, a pergunta do dia/horário de preferência.
- **Ler o dia de preferência** ("pode ser sábado à tarde?"): grava o pedido e avisa a dona; a cliente recebe "Anotado… Vou verificar a agenda e confirmo o novo horário por aqui".

### Fica com a dona (a IA não age, no máximo avisa)

- **Cancelar de verdade, mover o horário, escolher novo horário, cobrar, responder dúvida.** Cancelar e remarcar são sempre decisão da dona, no card "Quer remarcar" em Pendências (até 4 horários livres sugeridos **à dona**; tocar num pergunta "Remarcar e avisar / sem avisar").
- Mensagem sem certeza (< 0,9), fora da janela de 12 h, longa, lista, áudio ou foto: nada vai para a cliente; a dona recebe o aviso "precisa de você" (uma vez por pergunta).
- Quando a dona escreveu para a cliente nas últimas 12 h, a IA nem é chamada.
- Comprovante do sinal (foto/PDF): a IA lê, mas só confirma sozinha se tudo bater (ver [lembretes.md](lembretes.md)); caso contrário, a dona decide pelo alerta ao abrir o app.

### Agenda automática (Planejado, não está no código)

O adicional "Agenda automática" (IA que **agenda, remarca e cancela sozinha** pelo WhatsApp, com franquia de conversas) está só nas decisões de planos (`docs/decisoes/`) e nos roteiros de vídeo. Na `main` não existe: a IA do salão não marca horário novo, não oferece horários à cliente e não cancela sozinha. Só no Empresa existe a coluna `addon_agenda_automatica` (migration 0079), sem lógica por trás. Não há, em lugar nenhum do código, uma tela de "aprovar antes de a IA agir" (planejado, não está no código); hoje o freio é estrutural: a IA só aplica confirmar e registra pedidos.

## Configurações de aprovação e liberação

Para ser direto: **não existe tela de aprovação/liberação** (nem na `main`, nem no Empresa). O que existe de controle da dona:

| Controle | Onde | Status |
|---|---|---|
| Ligar/desligar cada mensagem automática (Agendamento, 1º aviso, 2º aviso, Sinal pendente, Remarcação, Cancelamento, Respostas) | Ajustes > Mensagens (Central de mensagens) | No ar |
| Ligar/desligar as respostas automáticas ("Confirmado", "Reagendar", "Cancelar") | bloco "Quando a cliente responde" dentro do editor do 1º e do 2º aviso | No ar |
| Antes de conectar o WhatsApp, rever as mensagens | aviso `WhatsAppWarning` ("Revisar mensagens" / "Já revisei, conectar") | No ar |
| "Avisar a cliente no WhatsApp" ao cancelar e ao receber sinal (ligado por padrão, com 15 s para Desfazer) | folha de cancelar e folha de pagamento do card | No ar |
| Mandar ou reenviar na mão: "Pedir confirmação", "Cobrar sinal", agendamento | `Mensagens ao cliente` no card do agendamento | No ar |
| Cliente que responde SAIR/PARAR deixa de receber lembretes; VOLTAR desfaz | automático na resposta da cliente | No ar |
| Regras da dona para a IA (texto livre, até 1.000 caracteres, `tenants.ai_rules`) | a action `saveAiSettings`, a coluna e o limite existem, mas **não há campo na tela**: em Ajustes > Mensagens o cartão "Leitura das respostas" (`AiRepliesForm`) é só informativo ("A IA lê a resposta do cliente ao aviso e avisa você") e o código diz que o campo fica oculto até a fase em que a IA também marca e responde | Parcial: sem tela |
| Liga/desliga da IA (`tenants.ai_enabled`) | coluna existe, mas a IA fica **sempre ligada** (a action grava `true`); sem interruptor na tela | Sem tela |
| Autorização por tipo de ação (aprovar antes de agir, liberar remarcar/cancelar sozinha) | não existe | Planejado, não está no código |

## Mensagens editáveis

Todas em **Ajustes > Mensagens** (`/ajustes/mensagens`, `reminders/MessagesCenter.tsx`), com prévia, "Voltar ao texto original" e partes automáticas travadas com cadeado (link de pagamento, opções 1/2/3). Variáveis: `{nome}`, `{servico}`, `{dia}`, `{hora}`, `{valor}`, `{sinal}`, `{estabelecimento}`, `{endereco}`, `{mapa}`.

- **Ao agendar:** Agendamento (diz "agendado", nunca "confirmado").
- **Lembretes:** 1º aviso (padrão 24 h antes), 2º aviso (padrão 3 h antes), Sinal pendente (no lugar do lembrete quando falta o sinal).
- **Mudanças no horário:** Remarcação, Cancelamento ("Ao cancelar").
- **Respostas da cliente:** Confirmado, Reagendar, Cancelar (editadas dentro do 1º e do 2º aviso).
- **Não editáveis:** recibo de sinal recebido, Pix copia e cola, resposta ao SAIR/VOLTAR, "Anotado: …" do dia de preferência.
- Os textos de lembrete terminam com "Pode me confirmar?" e as opções **1 - Confirmado, 2 - Reagendar, 3 - Cancelar**, sempre (é por elas que a resposta é entendida). Quem já confirmou ou tem sinal pendente recebe só o texto, sem opções.

Na Bolha da Bubbly (Parte B), os textos são fixos no código; a dona de salão não edita.

## A dona sempre no controle

- **Só informa e só pergunta uma coisa:** o sistema fala com a cliente para pedir a confirmação do horário; qualquer outra conversa é da dona ("silêncio por padrão", 23/11).
- **Nada some sozinho:** cancelar e remarcar pela cliente viram pedido; o horário segue reservado até a dona decidir.
- **Sino e push:** a dona recebe aviso quando a cliente confirmou, quer cancelar, quer remarcar (com o dia pedido quando houver) ou não respondeu (60 min depois do 2º aviso), e quando o WhatsApp desconecta. Push no celular e linha no sino (`notifications/core.ts`); tocar abre a conversa por cima da tela atual (`?conversa=<id>`).
- **Conversa completa:** a dona abre o histórico, lê o que a cliente escreveu e responde na mão (`ChatSheet`); mensagem enviada mostra os tiques (enviada, entregue, lida).
- **IA se cala quando a dona fala:** se a dona escreveu nas últimas 12 h, a IA não é chamada.
- **Pedido ambíguo vai para a dona:** dois lembretes em aberto sem citação, ou resposta sem certeza, geram aviso em vez de palpite.
- **Lista de "não entendidas":** respostas que não viraram ação são guardadas (90 dias) para a equipe da Bubbly melhorar as regras; nada treina modelo.

### Limites e guardrails (No ar)

- Certeza mínima 0,9 para aplicar; abaixo, só aviso à dona.
- Janela de resposta: até 12 h depois da pergunta, antes do horário; resposta com cara de resposta (até 200 caracteres e 3 linhas). Texto acima de 1.000 caracteres nem vai ao modelo; o que vai é cortado em 500.
- Teto de custo: o modelo lê no máximo 3 mensagens da cliente por pergunta; da 4ª em diante a dona lê.
- Máximo de 3 respostas automáticas por cliente em 24 h (vale para o que a IA decide).
- Dona escreveu nas últimas 12 h: IA quieta. Depois de respondido, só o número troca a resposta, por 2 h.
- Silêncio de 21 h às 6 h: a resposta da noite sai às 6 h (e só se ainda fizer sentido).
- 150 mensagens manuais por dia por salão; SAIR respeitado; 90 dias de guarda das mensagens não entendidas.
- Texto de cliente e telefone nunca vão para o log. Texto da cliente é dado, não ordem.

## Fluxos passo a passo

### 1. Confirmação (lembrete, No ar)

1. O worker manda o 1º aviso (padrão 24 h antes; só até 2 h antes do horário) com "Pode me confirmar?" e as opções 1/2/3.
2. A cliente responde "1" (ou "confirmo", "pode ser", "ok"). Número sozinho vale pela regra, sem IA; texto livre é lido pelo Haiku.
3. Com certeza ≥ 0,9, o horário vira **confirmado** e a cliente recebe o agradecimento. A dona recebe o aviso "confirmou o horário" no sino e no push.
4. Sem resposta, o 2º aviso sai (padrão 3 h antes, nunca de madrugada). Se continuar sem resposta, 60 min depois do 2º aviso a dona recebe "não respondeu".
5. Quem já confirmou recebe só o lembrete, sem pergunta.

### 2. Remarcação (No ar)

1. A cliente responde "2" ou algo como "preciso mudar o horário".
2. O horário vira `reschedule_requested` (continua reservado). A cliente recebe "Recebi seu pedido para remarcar… Tem algum dia ou horário de preferência?".
3. A mensagem seguinte (até 12 h) é lida para achar o dia: primeiro por regra (`date-pref.ts`), depois pela IA. Ela recebe "Anotado: … Vou verificar a agenda e confirmo o novo horário por aqui".
4. A dona recebe push "{nome} quer remarcar para …" que abre Pendências; o card sugere até 4 horários livres.
5. A dona escolhe um horário e decide entre "Remarcar e avisar" ou "sem avisar". O aviso de remarcação (editável) sai pelo WhatsApp.
6. Se a cliente já disse o dia na primeira mensagem, não há resposta automática: a dona combina.

### 3. Cancelamento (No ar)

1. A cliente responde "3" ou "não vou poder ir".
2. O sistema registra **pedido** de cancelar (nunca cancela sozinho) e responde "Recebi seu pedido para cancelar…".
3. A dona recebe "pediu para cancelar" e decide. Ao cancelar no card, pergunta "Avisar a cliente no WhatsApp" (ligado, com 15 s para desfazer); o aviso de cancelamento é editável. Quem pagou sinal e vira crédito recebe a linha do crédito.

### 4. Cliente fala algo que a IA não entende (No ar)

1. Mensagem curta logo depois do lembrete, ou áudio/foto, sem certeza da IA.
2. Nada é enviado à cliente. A dona recebe "precisa de você" uma vez por pergunta e abre a conversa.
3. Se a dona já escreveu, nem aviso nem IA.

---

# Parte B: a Bolha da Bubbly (bot de vendas e suporte)

**Finalidade:** atender pelo WhatsApp quem chega interessado na Bubbly (dona de salão, profissional autônoma): explicar o produto, tirar dúvida de plano, mandar vídeo de demonstração quando pedem e levar ao cadastro. Quando não sabe, chama uma pessoa da equipe. Entrou na main em 07/12/2026 (PR #363, migration `0111`; ajuste de texto em #367).

Spec: `docs/superpowers/arquivo/specs/2026-12-07-bot-whatsapp-bolha-design.md`. Plano: `docs/superpowers/arquivo/plans/2026-12-07-bot-whatsapp-bolha.md`. Configuração: `docs/CONFIGURACAO.md` (seção "WhatsApp da própria Bubbly").

## Conexão e chave da IA de suporte (21/12)

O número da Bolha é conectado e a IA de suporte é ligada em **Admin > Suporte** (cartão "WhatsApp do suporte", ver `docs/modulos/suporte.md`): código de pareamento + QR, situação, desconectar e a chave "IA de suporte". A chave fica no banco (`platform_support_contact.agent_enabled`, migration `0157`) e a rota `api/whatsapp/bolha` a lê a cada mensagem: liga e desliga na hora, sem deploy. A instância é fixa, `bubbly-suporte` (`SUPPORT_INSTANCE`), a mesma das boas-vindas. Seguem valendo `EVOLUTION_URL`/`EVOLUTION_API_KEY`.

## IA de suporte (chave ligada no admin)

Com a chave ligada, o passo 8 de "Como opera" troca o Haiku de vendas pelo agente de `src/features/suporte-ia/`. PARAR, atendimento humano, comandos, mídia e limites vêm antes. Desligada, vale a conversa de vendas abaixo.

- **Chamados** (ver [suporte.md](suporte.md)): o contexto lista até 5 chamados do telefone. `atualizar_chamado` (responder, confirmar, reabrir; uma por mensagem) grava o texto literal da pessoa. O `handoff` leva `title` e `chamado`; título com preço, link, telefone ou `<>` vira o padrão do motivo. `codigo_bloqueado` abre "Confirmar a conta"; `fallback_humano` não abre.
- **"Deu certo":** se a última saída é a resposta que pergunta "Deu certo por aí?" e a mensagem é um sim curto, o código encerra o chamado antes do modelo (mesmo com limite estourado ou IA desligada) e responde "Que bom que deu certo!", sem avisar a equipe. No silêncio do atendimento humano, encerra sem responder.
- **Resposta à equipe:** se a última saída foi o "Pedir informação" de um chamado em Esperando você e o agente não gravou nem passou à equipe, o código grava (`answerWaiting`) e avisa; a resposta do modelo sai. `handoff` sem número, por `nao_sei` ou pelo motivo do chamado (`bug`, se veio do app), entra nele.
- **Quem é:** `identify.ts` descobre pelo telefone se é dona, profissional ou desconhecida (`phoneKey` = DDD + 8 dígitos, então o nono dígito não atrapalha). Dona vence profissional. Com mais de um estúdio, pergunta qual e grava em `bolha_contacts.tenant_id`.
- **Número desconhecido com conta:** vínculo por código de 6 dígitos no e-mail (`email-code.ts`): vale 10 min, 5 tentativas, só o hash é guardado, e a resposta é igual exista ou não o e-mail.
- **Ferramentas (lista fechada, no máximo 3 por mensagem):** `abrir_ficha` (até 2 fichas do guia por tela, em `suporte-ia/guia/`; o índice vai no prompt em cache), `ver_conta`, `ver_pagamentos`, `reenviar_link_app`, `enviar_link_redefinir_senha`, `enviar_link_conectar_whatsapp`, `escolher_estudio`, `iniciar_vinculo_email`, `confirmar_codigo`, `atualizar_chamado`. O estúdio vem sempre do contexto do servidor, nunca do modelo. Profissional não vê plano nem pagamento. Nenhuma lê dados das clientes do salão.
- **Links:** `links.ts` é a lista única de endereços que a IA pode mandar (site, cadastro, app, conectar WhatsApp, termos, privacidade), com ou sem conta. `withLinks` confere a resposta livre: endereço fora da lista vira o do site e promessa de link sem endereço ganha o endereço no fim. Profissional só abre fichas de `quem: "todos"`.
- **Três saídas:** `template` (texto fixo em `templates.ts`), `reply` (até 900 caracteres) ou `handoff` (abre um chamado ou junta num aberto; só `pediu_pessoa`, `complicou` e `reclamacao` calam 30 min). Dinheiro, cancelamento, exclusão, reembolso, bug e reclamação são sempre `handoff`. Falha ou saída inválida vira o template `fallback_humano`.
- **Valores em reais:** só os de `ver_conta`/`ver_pagamentos` naquela mensagem; preço de plano bloqueado com `PLANS_BOLHA.pending`.
- **Registro:** `support_ai_runs` guarda saída, ferramentas, tokens, custo, latência e versão do prompt, sem texto da conversa.
- **Bateria de avaliação:** `pnpm eval:suporte` roda os casos de `tests/eval/suporte-ia-casos.json` no modelo real com dados falsos. Meta: 90% no total e 100% em injeção, dinheiro e cancelamento. Precisa de `ANTHROPIC_API_KEY`; não roda no CI. Caso pode exigir ficha (`espera.fichas`). Rodar ao mudar `RULES`, ferramentas ou fichas.
- **Guia:** uma ficha por função do app (`guia/*.ts`); o teste de cobertura exige ficha ou motivo em `sem-ficha.ts`.

### Avisos ativos

`sendSupportNotice` (`notice.ts`, dependências reais em `notice-db.ts`) manda um template pelo número de suporte, sem IA, e grava com `kind = 'notice'`. Hoje só existe um: `teste_acaba_amanha`, disparado pelo job `account-closure` na véspera do fim do teste, das 9h às 20h.

- Desligado por padrão: precisa de `SUPPORT_NOTICES_ENABLED=true` **no worker**, do número conectado e de `BILLING_ENABLED`.
- Vai ao telefone pessoal da dona ou, sem ele, ao do estúdio. Quem mandou PARAR não recebe.
- Uma vez por estúdio e dia do fim (o id da mensagem é a trava). Falha temporária tenta de novo na hora seguinte; número sem WhatsApp não.
- Até 40 por rodada, com 3 a 8 s entre envios, para o número não parecer disparo.

## O que o bot faz

- A conversa é de quem escreve primeiro. A Bubbly também inicia: o aviso de fim do teste (ver "Avisos ativos", desligado por padrão) e os avisos dos chamados (recebido pelo app, resposta, pergunta, resolvido, encerrado). Tom leve e próximo, frases curtas, no máximo um emoji.
- Fala só da Bubbly, com base fixa (`knowledge.ts`): o que é, funções, planos, grátis até 31/12 e 7 dias de teste a partir de 01/01, como começar, perguntas frequentes e o que o produto **não** faz (nota fiscal, maquininha, mensagem em massa, ligação).
- Manda um dos 3 vídeos (Simples, Agenda automática, Empresa) **só quando a pessoa pede**. Sem URL de vídeo configurada, manda o link do site.
- Quem fala é sempre a **Bubbly** ("eu sou a Bubbly 🫧"), nunca "Bolha" nem "assistente virtual", e sem ensinar `PARAR`. Regras do tom em `voice.ts`, usadas pelas duas IAs; `brandName` troca o nome no envio, por garantia. Perguntou "tudo bem?": responde e pergunta de volta. Só diz que é atendimento automático se perguntarem.
- Não ouve áudio nem vê imagem: pede para escrever.

## Como opera (ordem em `handle.ts`)

1. Rota `api/whatsapp/bolha/route.ts`: instância diferente da do suporte ou token errado = 401; eventos que não são texto de pessoa (entrega, grupo) = 200 ignorado. Tudo que o sistema envia por esse número sai por `support/messaging.ts` (`supportMessaging()`), que põe a marca invisível U+2063 no fim do texto e das legendas. `fromMe` com a marca é eco e é ignorado; `fromMe` sem a marca é o dono escrevendo pelo celular: grava no histórico (`kind person`, mídia inclusive), cria o contato se preciso, cala a IA por 12 h e cada mensagem renova o prazo, sem tirar ninguém do PARAR.
   A mensagem do celular entra no chamado se a pessoa tem um único não resolvido (`ownerSpoke`).
2. Mensagem repetida (mesmo id da Evolution) = nada sai.
3. `PARAR` (não é anunciado nas mensagens) grava opt-out e confirma; com opt-out o bot fica calado até `VOLTAR`.
4. Contato em atendimento humano (`human_until` no futuro): grava a mensagem e **não responde**. Com chamado em Esperando você, ela entra nele (`answerWaiting`) e o aviso é "Resposta no chamado #N"; sem, o dono recebe `esperando`, salvo se a última saída foi dele.
5. Comando sem IA (`commands.ts`): `ATENDENTE`/"falar com pessoa"/6 passam à equipe. Número solto e "mostra" tentam antes o `answerWaiting` (pode ser a resposta); `MENU`, pedido de vídeo e a resposta ao "qual vídeo?" vão direto (sem plano, pergunta qual). Com a IA ligada, só vídeo ou demonstração citados são comando: "a tela não mostra nada" vai ao agente.
6. Mídia = `answerWaiting`; sem chamado, resposta fixa pedindo texto.
7. Limite estourado = `answerWaiting`; sem chamado, menu numerado.
8. IA ligada: o agente. Desligada: `answerWaiting`; sem chamado, Haiku (`reply.ts`) com a base fixa em cache e as últimas 10 mensagens. Falha, timeout (8 s), sem chave ou saída fora do formato = menu numerado.
9. Pausa de 1 a 3 s antes de cada envio (ritmo de gente, para o número não parecer disparo).

`answerWaiting` grava no chamado em Esperando você perguntado por último ou, sem nenhum, reabre o encerrado por falta de resposta há até 7 dias. Fora do silêncio, a pessoa recebe "Anotei no chamado #N e já avisei a equipe".

Menu numerado (reserva, `menu.ts`): 1 O que é a Bubbly, 2 Planos e valores, 3 Teste grátis, 4 Vídeo, 5 Lembretes pelo WhatsApp, 6 Falar com uma pessoa.

## Quem decide: bot, equipe ou a pessoa

Não existe tela de aprovação nem de liberação da dona para a Bolha da Bubbly: o bot é da plataforma, não do salão. O controle é este:

| Situação | Quem decide |
| --- | --- |
| Responder dúvida, mandar menu, mandar vídeo pedido | Bot, sozinho, dentro dos limites abaixo |
| Passar à equipe (`ATENDENTE`, opção 6 ou `handoff`), IA ligada | Abre ou junta um chamado e responde com o número. Só `pediu_pessoa`, `complicou` e `reclamacao` calam, por 30 min (`TEAM_WAIT_MINUTES`). Aviso ao dono "Chamado #N: motivo" ou "Resposta no chamado #N", com link para o chamado. Se o chamado não abre: texto sem número e aviso `supportHumanAlert` |
| O mesmo, IA desligada | Avisa a pessoa, cala 30 min e avisa o dono (`supportHumanAlert`, sem telefone, nome nem texto; abre `/admin/suporte`) |
| Parar de receber | A própria pessoa, com `PARAR`; volta com `VOLTAR` |
| Mensagem durante o atendimento humano | Equipe responde pelo Admin (no chamado) ou pelo celular; o bot só grava e avisa |

- **Assumir/pausar:** pausar o bot para um contato é o `human_until` (30 min ao passar à equipe; 12 h após cada mensagem do dono, `HUMAN_HOURS`). O dono assume escrevendo pelo celular. Resposta, pergunta ou resolução enviada pelo Admin devolve a conversa à Bubbly, salvo se ele escreveu pelo celular depois. Para devolver antes do prazo, o `/admin/suporte` lista "Conversas com você" (`suporte-ia/human-conversations.ts`, telefone visível porque a tela é só do dono) com "Abrir no WhatsApp" e "Devolver para a Bubbly" (`releaseHumanConversation`, registro `support_human_release`). Não há histórico das conversas no Painel.
- **Mensagens editáveis:** os textos ficam no código (`menu.ts`, `knowledge.ts`, `RULES` em `reply.ts`). Mudar texto exige deploy. Não há editor na tela.
- **Controle:** a base é fixa e versionada; o bot de vendas não tem ferramentas nem acesso a dados de salão (vazamento entre salões impossível por construção); o modelo não decide sozinho mandar mídia (checagem determinística de que a pessoa pediu vídeo); texto da pessoa é tratado como dado, nunca como ordem.

## Limites e guardrails

- 30 respostas com IA por telefone por dia (fuso de São Paulo) e teto global `BOLHA_DAILY_AI_CAP` (padrão 2.000). Depois disso, menu numerado. Contagem no Postgres, nunca em memória.
- `max_tokens` 350, texto de saída até 900 caracteres, mensagem da pessoa cortada em 1.000 caracteres antes do modelo, saída JSON validada (`parseBolhaOutput`).
- Enquanto `PLANS_BOLHA.pending` for `true`, nenhum valor em reais sai: a regra do prompt e a rede de segurança `sanitizeOutput` trocam preço por "os valores estão sendo atualizados". Hoje o campo **segue `true`** no código.
- Log sem texto de conversa nem telefone (só `bolha_reply` com `handoff` e `video`, e falhas por código).
- Guarda de 90 dias (`purgeBolha`, chamada por `retention/run.ts`): apaga mensagens antigas e contatos sem mensagem.
- Nunca citar o Fernando como fundador ou referência (regra da marca, vale no prompt).

## Quais módulos lê e escreve

A Bolha da Bubbly **não** lê nem escreve agenda, vagas, clientes, serviços, carteira/Pix ou lembretes; o que sabe deles é texto fixo em `knowledge.ts`. A IA de suporte lê a conta e os pagamentos do estúdio e grava chamados.

Usa de fora: `chamados/whatsapp` e `chamados/texts` (chamados), `messaging/replies.parseUpsert` (ler o webhook), `support/messaging.supportMessaging` (enviar texto e vídeo), `messaging/webhook-url.isValidWebhookToken` (mesmo HMAC por instância dos salões), `admin/notify-owner` (aviso à equipe), `retention/run` (limpeza), `lib/log`.

## Arquivos

- `src/features/bolha/`: `handle.ts` (orquestrador, dependências injetadas), `commands.ts` (PARAR/VOLTAR/ATENDENTE/vídeo/menu), `menu.ts` (textos fixos e menu), `knowledge.ts` (base fixa, `PLANS_BOLHA`, `priceLine`), `reply.ts` (Haiku), `store.ts` (Postgres, `purgeBolha`), `types.ts`.
- `src/app/api/whatsapp/bolha/route.ts` (webhook).
- Migration `src/db/migrations/0111_bolha.sql`.
- Docs: `docs/bolha/roteiros-videos.md`, `docs/CONFIGURACAO.md`.

## Dados

- `bolha_contacts(phone pk, first_seen_at, last_message_at, opted_out_at, human_until, tenant_id, verified_email_at)`; as duas últimas são da `0157`.
- `bolha_messages(id pk, phone, role in|out, kind, text, created_at)`; `kind` de saída: `ai`, `menu`, `fixed`, `video`, `notice`. Entrada usa o id do WhatsApp (evita gravar duas vezes); saída usa `out:<uuid>` e aviso usa `notice:<template>:<estúdio>:<dia>`.
- `support_articles` (sem uso), `support_ai_runs`, `support_email_codes` (migrations `0157`/`0158`): IA de suporte.
- Tabelas da plataforma, sem salão: RLS ligado **sem política** e sem GRANT ao `app_user`; só o servidor (dono do banco) lê e escreve.

## Vídeos do bot (`docs/bolha/roteiros-videos.md`)

Três roteiros de 30 a 45 s, vertical 9:16, MP4 até 16 MB, sem locução, legenda curta, dados de exemplo ("Studio Lume"): 1 Plano Simples, 2 Agenda automática, 3 Plano Empresa. Fechamento "Grátis no lançamento · bubbly.app.br" (frase ainda a confirmar). Os arquivos entram por `BOLHA_VIDEO_SIMPLES_URL`, `BOLHA_VIDEO_AGENDA_URL`, `BOLHA_VIDEO_EMPRESA_URL`.

## Pendente (nada disso está pronto em 07/12)

1. **Instância na Evolution:** conectar o chip dedicado em Admin > Suporte. Enquanto faltar, o bot não atende ninguém.
2. **Preços:** os roteiros já trazem a tabela final, mas `PLANS_BOLHA` continua `pending: true` e sem valores. A decisão citada nos roteiros (`docs/decisoes/precos-finais-2026-12-07.md`) não existe neste repositório.
3. **Vídeos:** subir os 3 arquivos e preencher as envs.
4. **Fora do v1:** áudio transcrito, imagens, criar conta ou cobrar pelo WhatsApp, iniciar conversa, API oficial da Meta.
5. **Planejado:** ver o "Status resumido" abaixo e [plano-empresa.md](plano-empresa.md).

---

## Ligações com outros módulos

- **[whatsapp.md](whatsapp.md):** conexão, envio, webhook, tiques, regras de silêncio e todo o detalhe da leitura de respostas.
- **[lembretes.md](lembretes.md):** 1º e 2º aviso, não respondeu, Central de mensagens, sinal pendente.
- **[avisos-push.md](avisos-push.md):** push e sino para a dona; push aos admins quando alguém pede pessoa na Bolha da Bubbly.
- **[agenda.md](agenda.md):** status do horário, Pendências, card "Quer remarcar".
- **[clientes.md](clientes.md):** conversa e opt-out (SAIR) no cartão da cliente.
- **[carteira.md](carteira.md):** sinal, comprovante lido pela IA, crédito ao cancelar.
- **[admin.md](admin.md):** `/admin/respostas` (respostas não entendidas) e push à equipe quando alguém pede pessoa na Bolha da Bubbly.
- **[marca-ui.md](marca-ui.md):** a Bolha como mascote.
- **[plano-empresa.md](plano-empresa.md):** "Agenda automática" como adicional pago (planejado).

## Status resumido

| Parte | Status |
|---|---|
| IA lê respostas ao lembrete (Haiku), confirma sozinha, registra pedido de remarcar/cancelar | **No ar** |
| Opções 1/2/3 no fim dos lembretes (número lido sem IA) | **No ar** |
| Dia de preferência e horários sugeridos em Pendências | **No ar** |
| Central de mensagens editáveis, sino e push | **No ar** |
| IA lê comprovante do sinal | **No ar** |
| "Haiku lê todas as respostas, sem menu 1/2/3" (#299) | **Substituído**: a decisão de 03/12 manteve o menu 1/2/3 |
| Bolha da Bubbly (bot de vendas): código, migration 0111, testes | **No ar** (PR #363, em produção) |
| Bolha da Bubbly atendendo de verdade | **Pendente**: conectar o chip em Admin > Suporte, valores finais em `PLANS_BOLHA` (hoje `pending: true`), 3 vídeos gravados |
| Agenda automática (IA marca, remarca e cancela sozinha) | **Planejado, não está no código** (só a coluna `addon_agenda_automatica` no Empresa) |
| Tela para a dona escrever regras da IA e escolher o que a IA pode fazer sozinha | **Planejado, não está no código** (a coluna `ai_rules` existe; Ajustes > Mensagens > "Leitura das respostas" é só um cartão informativo) |
| Aviso aos 80% e franquia de mensagens | **Planejado, não está no código** |

**Recebido no mês (15/12):** `loadMascotFacts` soma só os atendimentos de quem não aluga (`ownerMoneyRows`); o dinheiro de quem aluga é dela (D1). Ver `agenda.md`.
