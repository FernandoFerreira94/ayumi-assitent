# WhatsApp oficial (Meta Cloud API) no plano Empresa: design

**Data:** 08/12/2026 · **Status:** 📝 desenho para aprovação (sem código) · **Base:** `origin/main` em `6b169114`

## 1. O que foi decidido antes deste documento

- **Individual** continua na Evolution, sem mudança.
- **Empresa** envia e recebe pela **Meta Cloud API**, com o número único do salão.
- **Abordagem 1 (aprovada):** o provedor é escolhido **por salão** (uma coluna no salão), não deduzido do plano. Assim, quando o Individual for para a Meta, basta trocar o valor da coluna.
- Não há migração: nenhum salão Empresa existe em produção. Empresa já nasce na Meta.
- Empresa só é **vendido** depois de a Bubbly ser aprovada como **Tech Provider** da Meta. Construir e testar não depende disso (a Meta dá um número de teste no app em modo desenvolvimento).
- Descartadas: provedor deduzido do plano (acopla cobrança ao WhatsApp) e Meta via parceiro tipo 360dialog/Twilio (taxa por mensagem e mais um fornecedor).

## 2. Como está hoje (origin/main)

- `src/features/messaging/port.ts` já tem a porta `MessagingPort` (`sendText`, `sendVideo?`) e os erros `Offline / Rejected / Transient`. Só existe a implementação Evolution (`evolution.ts`).
- **Montam a porta com `messagingForInstance(instance)`:** `appointments/actions`, `booking-send`, `appointment-messages`, `pay-instructions`, `payments/notify`, `payments/scheduled-link`, `charge-actions`, `services/actions`, `deposit-proofs/actions`, `messaging/actions` (conversa manual), o webhook (`portFor`) e o worker (`runReminders`, `runBirthdays`, `runPackageNudges` recebem `portFor(instance)`). O Bolha também usa, mas fica na Evolution.
- **Usam `adminFromEnv()`:** `whatsapp/actions`, `shell/status`, `salon/actions`, `salon/whatsapp-phone`, `billing/closure-run`, worker (resumo diário e `repointWebhooks`); `whatsapp/webhook` e `admin/alerts` recebem o admin por parâmetro.
- **`whatsapp_instance` é usado como "tem WhatsApp":** `reminders/run`, `clients/birthday-run`, `wallet/package-nudge` pulam o salão sem instância; `inbound` e `delivery` acham o salão por ela; `shell/status`, `admin/alerts`, `admin/usage`, `perfil` e `primeiro-acesso` leem a coluna.
- O worker só roda lembretes, aniversário e pacotes se `EVOLUTION_URL`/`EVOLUTION_API_KEY` existirem.
- Encerramento (`billing/purge`, `salon/delete-account`) apaga a instância da Evolution.
- O salão guarda só `tenants.whatsapp_instance` (0007). O webhook (`/api/whatsapp/webhook`) autentica por token da instância e entrega para `handleInbound` e `applyDeliveries`.
- Comprovante de sinal baixa a mídia pela Evolution (`deposit-proofs/media.ts`).
- O salão pode **reescrever os textos** dos avisos (`reminder_template`, `booking_template`, `cancel_template` etc.).
- Já existe cifra de token no banco (`features/google/token-crypto.ts`, chave do Better Auth).
- O bot da Bubbly (Bolha, `/api/whatsapp/bolha`) é da própria Bubbly e **fica na Evolution**: fora deste escopo.

## 3. O que muda para quem usa (Empresa)

1. **Conectar:** em vez do código de pareamento, a dona clica em "Conectar WhatsApp oficial" e passa pelo **Embedded Signup** da Meta (janela do Facebook): escolhe ou cria a conta comercial, confirma o número do salão por SMS/ligação. Ao voltar, o Bubbly mostra "Conectado" com o número.
2. **Avisos automáticos** (lembrete, confirmação, remarcação, cancelamento, cobrança) saem como **modelos aprovados pela Meta** quando a cliente não falou com o salão nas últimas 24h. Dentro das 24h, sai o texto normal.
3. **Conversa manual:** se a janela de 24h estiver fechada, a tela avisa "A cliente não fala com você há mais de 24h. Envie um convite para conversar" e manda um modelo curto; quando ela responde, a conversa abre.
4. **Textos personalizados:** ver decisão D2.

## 4. Desenho técnico

### 4.1 Dados (uma migration nova, próximo número livre)

- `tenants.whatsapp_provider text not null default 'evolution' check (whatsapp_provider in ('evolution','meta'))`.
- Tabela `whatsapp_meta_accounts` (1 por salão):
  `tenant_id uuid pk fk`, `waba_id text`, `phone_number_id text unique not null`, `display_phone text`, `access_token text not null` (**cifrado** com o mesmo helper do Google), `quality text`, `connected_at timestamptz`, `templates_synced_at timestamptz`.
  `register_pin text` (**cifrado**; PIN de 6 dígitos da verificação em duas etapas, gerado pelo Bubbly e exigido pelo `/register`).
  RLS igual às outras tabelas com `tenant_id`; índice já vem pela pk/unique. Entra na limpeza do encerramento (não vai para `KEEP_TABLES`).
- Consentimento da cliente: `clients.wa_optin_at timestamptz` (por cliente, não por agendamento), gravado quando ela agenda online ou quando a dona marca que a cliente aceitou.
- **"WhatsApp conectado"** passa a ser uma função só: `provider='meta'` com linha em `whatsapp_meta_accounts`, ou `provider='evolution'` com `whatsapp_instance`. Todos os `where instance is not null` e leituras da coluna listados no §2 passam a usar essa função.
- Janela de 24h: calculada da última mensagem **recebida** da cliente na tabela `messages` (já existe). Sem coluna nova; índice se a consulta pedir (medir).

### 4.2 Envio: uma função no lugar das ~12 chamadas

- Nova `messagingForTenant(t)` em `features/messaging/provider.ts` decide pelo `whatsapp_provider` e devolve a porta certa (ou `null` se o salão não conectou). Os pontos do §2 trocam `messagingForInstance` por ela, e os callbacks `portFor(instance)` (worker e webhook) viram `portFor(tenant)`. Refatoração pura, commit separado, sem mudar comportamento.
- `messagingForInstance` e `adminFromEnv` continuam exportadas para o Bolha, com teste de que o Bolha não passa pelo provedor por salão.
- O guard do worker deixa de exigir a Evolution: roda se houver **algum** provedor configurado, e cada salão sem porta é pulado.
- A porta ganha **um** método: `sendNotice(to, notice)`, onde `notice = { kind: TemplateKey, vars: {...}, text: string }`.
  - **Evolution:** ignora `kind`/`vars` e manda `text` (comportamento de hoje).
  - **Meta:** se a janela da cliente estiver aberta, manda `text`; se não, manda o modelo `kind` com `vars`. A decisão fica **dentro** do adaptador Meta: quem chama não sabe de janela.
  - **Todo envio iniciado pelo salão** passa a chamar `sendNotice`: lembretes e 2º aviso (`reminders/nudge`), agendamento, remarcação, cancelamento e sinal (`send`, `reschedule-send`, `cancel-send`, `deposit-send`, `booking-send`), cobrança e link vencido (`pay-instructions`, `scheduled-link`, `charge-actions`, `payments/unpaid-warning`, `payments/notify`), aniversário (`birthday-run`) e pacote (`package-nudge`). O plano lista cada `sendText` e a chave correspondente. `sendText` fica só para respostas dentro do webhook (janela aberta por definição) e para a conversa manual.
  - Corrida de borda: se a Meta devolver **131047** (janela fechou entre a decisão e o envio), o adaptador reenvia uma vez como modelo.
- `sendText` na Meta com janela fechada lança `MessagingRejectedError("window_closed")`: a conversa manual mostra o convite (§3, item 3).
- Adaptador `features/messaging/meta.ts`: `POST graph.facebook.com/{versão}/{phone_number_id}/messages`, `fetch` injetável, mesmo timeout e mesma tradução de erros (401/190 = Offline; 131026/400 de número = Rejected; 5xx/429 = Transient). Devolve o `wamid` como `id`. Na Meta não há "eco" do que a API envia: a situação chega só pelos `statuses` do webhook.

### 4.3 Conexão e estado

- A interface `WhatsAppAdmin` vira **por provedor**: `adminForTenant(t)`. Para a Meta: `state` = status do número na Graph API (`CONNECTED` → `open`), `number` = `display_phone`, `logout`/`remove` = desinscrever o app da WABA e apagar a linha (o número continua da dona).
- Fluxo do Embedded Signup: botão com o SDK JS da Meta (`config_id`) → código → server action troca o código pelo token do usuário de sistema do negócio → registra o número (`/{phone_number_id}/register`) → inscreve o app na WABA (`/{waba_id}/subscribed_apps`) → cria os modelos do Bubbly na WABA do salão → grava `whatsapp_meta_accounts` e `whatsapp_provider='meta'`.
- `shell/status`, `admin/alerts`, `closure-run`, `salon/whatsapp-phone` passam a usar `adminForTenant`.

### 4.4 Recebimento

- Rota nova `/api/whatsapp/meta/webhook`: `GET` responde o desafio (`hub.verify_token`); `POST` lê o **corpo cru** (`req.text()`), **valida `X-Hub-Signature-256`** com o segredo do app e só então faz o `JSON.parse`. Um webhook só, para todos os salões (campo `messages` inscrito em cada WABA); o salão é achado pelo `phone_number_id`.
- A chave de salão muda: `InboundText`, `DeliveryUpdate`, `fetchMedia` e `portFor` deixam de receber `instance` e passam a receber o `tenantId` (a rota da Evolution traduz instância → tenant uma vez na entrada). `inbound` e `delivery` param de procurar o salão por `whatsapp_instance`.
- Tradutor Meta → tipos atuais: `messages[]` vira `InboundText` (`context.id` vira `quotedId`); `statuses[]` (sent/delivered/read/failed) vira `DeliveryUpdate` pelo `wamid`; clique em botão (`type: button`/`interactive`) vira o texto equivalente ("1", "2", "3"), para `parseIntent`, `SAIR` e a classificação seguirem iguais.
- Mídia do comprovante: `fetchMedia` vira por provedor; na Meta é `GET /{media_id}` e depois baixa a URL com o token (mesmo limite de 8 MB).
- Mensagem que a dona digita no celular: só chega ao Bubbly com coexistência (ver D4). Sem ela, a conversa no Bubbly mostra só o que passou pela API.
- Responde 200 rápido; 500 só em falha real (a Meta reenvia; o `wamid` impede gravar duas vezes).

### 4.5 Modelos (criados pelo Bubbly na WABA de cada salão)

Categoria **utility**, `pt_BR`, variáveis numeradas:

| Chave | Usado por | Variáveis |
|---|---|---|
| `lembrete` | 1º e 2º aviso | nome, data, hora, serviço, salão |
| `agendamento_confirmado` | ao agendar | nome, data, hora, serviço |
| `remarcacao` | dona remarcou | nome, data nova, hora nova |
| `cancelamento` | dona cancelou | nome, data, hora |
| `cobranca` | link/Pix do sinal ou cobrança | nome, valor, link |
| `link_vencido` | link do sinal venceu | nome, data, hora |
| `pacote` | pacote acabando / sessões sobrando | nome, serviço, sessões |
| `pagamento_recebido` | pagamento confirmado | nome, valor |
| `convite_conversa` | conversa manual com janela fechada | nome, salão |
| `aniversario` | aniversário (**marketing**, ver D3) | nome |

Botões de resposta rápida (Confirmar / Remarcar / Cancelar) no `lembrete`, para o "1, 2, 3" de hoje continuar funcionando. Status de aprovação **e categoria final** de cada modelo guardados (a Meta pode reclassificar utility como marketing, o que muda custo); modelo não aprovado ou reclassificado = alerta no admin, e o aviso não sai.

### 4.5b Encerramento e desconexão

`billing/purge` e `salon/delete-account` ganham o passo Meta: desinscrever o app da WABA, descartar o token e apagar `whatsapp_meta_accounts`. O número e a conta da Meta continuam da dona.

### 4.6 Limites e consentimento

- Os limites de hoje continuam (silêncio 21h–6h, 3 automáticas por cliente em 24h, SAIR).
- A Meta exige opt-in da cliente para mensagem iniciada pelo salão: registrar o consentimento no agendamento (online e pela dona) antes do 1º modelo. Detalhe no plano.

### 4.7 Configuração (variáveis, só no servidor)

`META_APP_ID`, `META_APP_SECRET`, `META_ES_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`, `META_GRAPH_VERSION`, e a flag `WHATSAPP_META_ENABLED` (desligada: o botão "WhatsApp oficial" não aparece).

## 5. Decisões (aprovadas em 08/12; D1 revista em 09/12)

- **D1 revista (09/12):** a **Bubbly paga** a Meta e controla o gasto; a franquia de mensagens do Empresa volta a valer. Caminho escolhido (09/12): **solução multi-parceiro com a Gupshup como Solution Partner**, que empresta a linha de crédito; a Bubbly segue como Tech Provider no Embedded Signup e paga a Gupshup (tarifa da Meta + US$ 0,001/msg + 6% no marketing, sem mensalidade). 360dialog descartada para o salão (€49+/mês por número). Preços indicativos no Brasil por mensagem entregue, de fontes de terceiros e ainda a confirmar na tabela oficial da Meta: utilidade ~R$ 0,035, marketing ~R$ 0,32, conversa de atendimento (dentro das 24h) sem custo.
- **D2 = (a):** fora das 24h vai o modelo padrão aprovado; dentro da janela vai o texto do salão. A tela de Mensagens avisa isso no Empresa.
- **D3 = desligado:** aniversário vem desligado no Empresa, com o custo mostrado ao ligar.
- **D4 = (a):** coexistência. A dona continua usando o app WhatsApp Business no celular.

Abaixo, o texto original de cada decisão, para consulta.


**D1. Quem paga a Meta pelas mensagens.** Como **Tech Provider**, a Meta cobra **direto do salão**: a dona cadastra um cartão na conta do WhatsApp dela, e sem cartão os modelos não saem. Pagar por ela (linha de crédito) só como **Solution Partner** ou numa solução em conjunto com um. Isso bate de frente com a franquia "400 msgs/profissional, extra R$ 0,05" da tabela de preços, que supõe a Bubbly pagando.
- **Recomendo (a):** salão paga a Meta direto; o preço do Empresa deixa de prometer franquia de mensagens. Mais simples, zero risco de prejuízo, fica pronto com o Tech Provider. Perde: mais um passo no cadastro (cartão no Facebook) e uma conta a mais para a dona.
- (b) Solução multi-parceiro com um Solution Partner que empresta a linha de crédito: a Bubbly paga e cobra a franquia. Ganha: experiência de um boleto só. Perde: depende de parceiro e de acordo comercial, e a Bubbly carrega o risco de inadimplência.
- (c) Começar em (a) e virar Solution Partner depois. Ganha: lança logo e mantém a porta aberta. Perde: migração de cobrança dos salões no futuro.

**D2. Textos personalizados no Empresa.** Modelo da Meta é texto fixo aprovado; o texto livre do salão não cabe fora das 24h.
- **Recomendo (a):** fora da janela vai o modelo padrão do Bubbly; dentro da janela vai o texto do salão. A tela de Mensagens avisa isso no Empresa. Perde: a personalização vale só parte do tempo.
- (b) Cada texto salvo vira um modelo enviado para aprovação na WABA do salão. Ganha: personalização total. Perde: espera de aprovação, recusa possível, muito mais código.
- (c) Esconder a personalização no Empresa. Ganha: simples e previsível. Perde: recurso a menos que o Individual.

**D3. Aniversário (modelo de marketing, ~R$ 0,32 cada).** Recomendo vir **desligado** no Empresa, com o custo mostrado ao ligar. Alternativas: ligado por padrão (custo surpresa) ou fora do Empresa.

**D4. O número do salão já usa o app WhatsApp Business no celular?** Um número registrado na Cloud API sai do app, a menos que se use a **coexistência** do Embedded Signup.
- **Recomendo (a):** oferecer coexistência. A dona continua usando o app no celular, e o que ela digita lá chega ao Bubbly. Perde: mais casos para testar, e alguns recursos do app ficam limitados.
- (b) Exigir um número novo, só para o Bubbly. Ganha: o fluxo fica mais simples. Perde: o salão troca de número com as clientes.
- (c) Migrar o número inteiro para a API, sem o app. Ganha: um canal só. Perde: a dona deixa de usar o app no celular.

## 6. Ordem de entrega (vira o plano no writing-plans)

1. Refatoração: `messagingForTenant` / `adminForTenant`, `portFor(tenant)`, função "WhatsApp conectado" e guard do worker, ainda só Evolution. Sem mudança de comportamento.
2. Migration + adaptador Meta (`sendText`, `sendNotice`, erros) com testes de `fetch` falso.
3. Webhook Meta (assinatura, tradução, mídia) com testes.
4. Embedded Signup + criação dos modelos + tela de conexão (prancha HTML antes).
5. Conversa manual com janela fechada + avisos na tela de Mensagens (prancha HTML antes).
6. Teste ponta a ponta local com o número de teste da Meta.

Regras de sempre: nada do Empresa vai para a main antes de validar tudo local; migration em produção só com OK.

## 7. Riscos

- Aprovação de Tech Provider demora ou é negada: Empresa fica pronto e não é vendido.
- Modelo recusado pela Meta: aviso não sai; alerta no admin e texto revisado.
- Qualidade do número cai (bloqueios das clientes): a Meta reduz o limite de envio; mostrar a qualidade na tela de conexão.
- Token revogado pela dona no Facebook: vira `Offline`, mesma tela de reconectar de hoje.

## 8. Parte 2: telas (aprovada em 14/12/2026)

Prancha aprovada: `Projetos/bubbly/prancha-whatsapp-oficial.html` (fora do repositório). O que ela muda neste documento:

- **Conversa com a janela fechada:** em vez do `convite_conversa` (§3 item 3), a dona escreve no Bubbly e o botão abre a conversa no WhatsApp Business dela com o texto pronto. O convite tenderia a ser cobrado como marketing; pelo app não há cobrança. O modelo `convite_conversa` sai.
- **Modelo novo `preco_alterado`** (nome, serviço, data, hora, valor), para o aviso de preço novo chegar fora da janela.
- **Texto enviado pelo app do celular** volta para a conversa pelo evento `smb_message_echoes`. Ele não abre a janela de 24h.
- **Aviso só sai por modelo se ele estiver aprovado e na categoria esperada.** A correção de texto recusado é da Bubbly, não da dona.
- **Nomes na Meta levam o prefixo `bubbly_`**, para não bater com modelo que o salão já tenha.

Regras da Meta conferidas na documentação oficial em 14/12/2026 (corrigem a D1 e a D4):

- Desde 01/10/2026 o texto livre dentro das 24h é cobrado depois de 1.000 mensagens por mês por número, e o modelo de utilidade dentro da janela também é cobrado. O "sem custo" da D1 não vale mais.
- Coexistência: app WhatsApp Business 2.24.17 ou mais novo; o `/register` é pulado; o evento final traz só o `waba_id`; contatos e histórico precisam ser sincronizados em até 24h (`smb_app_data`), senão o salão refaz a conexão. Listas de transmissão ficam só para leitura.
- A Meta desconecta o número com cerca de 14 dias sem uso do celular (`account_update`, `PARTNER_REMOVED`, `PRIMARY_INACTIVITY`).
- O texto do modelo não pode começar nem terminar com variável.

Ainda sem confirmação: os R$ 0,32 do marketing na tabela oficial em reais.

Fontes da cobrança (D1): [Meta, visão geral de parceiros](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/overview/), [Meta, onboarding como Tech Provider](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-customers-as-a-tech-provider), [Meta, linhas de crédito](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/share-and-revoke-credit-lines/), [FAQ do Embedded Signup](https://developers.secure.facebook.com/docs/whatsapp/embedded-signup/faq).
