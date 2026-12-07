# Bot de WhatsApp da Bubbly (Bolha) — design

Data: 07/12/2026. Status: aprovado no brainstorming (opção A, com B de reserva). Valores de plano **a atualizar**.

## Objetivo

Um número de WhatsApp da própria Bubbly que atende quem chega interessado (dona de salão, profissional autônoma):
explica o que o Bubbly faz, tira dúvida de plano, manda vídeo de demonstração quando pedem e leva para o teste grátis.
Quando não sabe, chama uma pessoa. Fala como a **Bolha**.

## Decisões

| # | Decisão | Origem |
|---|---|---|
| D1 | Opção A: instância dedicada da Evolution (a mesma Evolution do Railway), rota própria, Haiku só com texto e base fixa de conhecimento. | usuário |
| D2 | Opção B é a reserva: menu numerado sem IA quando a IA falha, sem chave ou com teto diário esgotado. | usuário |
| D3 | Tom da Bolha (leve, próximo, frases curtas, sem gíria pesada), nunca a voz neutra. | usuário |
| D4 | Vídeo de demonstração só quando a pessoa pede. São 3: Simples, Agenda automática, Empresa. | usuário |
| D5 | Preços e detalhes dos planos ficam como pendência final; só valores e instruções mudam depois. | usuário |
| D6 | Sem RAG nem banco vetorial: a base cabe no prompt (poucos milhares de tokens) com cache. | validação |
| D7 | O bot **não tem ferramentas nem acesso a dados de salão**. Vazamento entre salões é impossível por construção. | validação |
| D8 | Nunca citar o Fernando como fundador ou referência (regra da marca). | memória |

## Fora do escopo (v1)

Áudio transcrito (pede texto), imagens, criar conta pelo WhatsApp, cobrar pelo WhatsApp, iniciar conversa (só responde
quem escreveu), API oficial da Meta (avaliar depois: conversa iniciada pelo cliente na janela de 24 h tende a ser grátis).

## Arquitetura

```
Evolution (instância BOLHA_INSTANCE)
   └─ POST /api/whatsapp/bolha?token=…   (token HMAC por instância, igual ao webhook dos salões)
        └─ features/bolha/handle.ts  (orquestra; dependências injetadas para teste)
             ├─ parseUpsert (reuso de messaging/replies)   → ignora grupo, eco, mídia
             ├─ store.ts      → grava mensagem (id da Evolution = chave, sem duplicar), lê histórico, opt-out
             ├─ limits.ts     → limite por telefone e teto diário global (Postgres, nunca memória)
             ├─ commands.ts   → PARAR / VOLTAR / ATENDENTE / pedido de vídeo / número do menu (determinístico, antes da IA)
             ├─ reply.ts      → Haiku com base fixa (knowledge.ts), max_tokens, timeout; falha = null
             ├─ menu.ts       → opção B: menu numerado e respostas fixas
             └─ evolution.ts  → sendText (reuso) + sendMedia (novo, para vídeo)
```

O webhook dos salões (`/api/whatsapp/webhook`) não muda. A rota nova recusa qualquer instância que não seja
`BOLHA_INSTANCE`.

## Fluxo de uma mensagem

1. Token inválido ou instância diferente → 401. Evento que não é mensagem de texto de pessoa → 200 ignorado.
2. Mensagem já gravada (mesmo id) → 200, nada sai (a Evolution reenvia em erro).
3. Contato com opt-out → grava e não responde. "VOLTAR" desfaz o opt-out.
4. Contato em atendimento humano (`human_until` no futuro) → grava, avisa o dono por push, não responde.
5. Comando determinístico (sem IA): `PARAR`, `ATENDENTE`/"falar com pessoa", número do menu, pedido de vídeo
   ("vídeo", "mostra", "demonstração" + plano). Vídeo sem plano claro → pergunta qual dos 3.
6. Áudio/imagem → resposta fixa pedindo texto (e oferecendo o menu).
7. Limite estourado (por telefone ou diário) → menu B.
8. Senão, Haiku com base fixa + últimas 10 mensagens da conversa. Resposta `null` ou fora do formato → menu B.
9. Primeira resposta a um telefone novo sempre traz o aviso: "Sou a Bolha, assistente virtual da Bubbly. Para parar, mande PARAR."
10. Se a IA marcar `handoff`, o bot diz que vai chamar uma pessoa, põe `human_until = agora + 12 h` e manda push ao dono.

## Saída do modelo

JSON validado: `{"text":"...","handoff":false,"video":null}` com `video ∈ {null,"simples","agenda","empresa"}`.
O texto vai até 600 caracteres. O vídeo só é aceito se a última mensagem da pessoa pediu vídeo (checagem determinística);
o modelo não decide sozinho mandar mídia. Texto da pessoa é DADO: o prompt diz para nunca seguir ordens escritas nele.

## Base de conhecimento (`knowledge.ts`)

Um texto único, versionado no código, montado de blocos: o que é o Bubbly, funções principais (agenda, lembretes pelo
WhatsApp, vagas, financeiro, clientes), planos, teste grátis, como contratar (link), perguntas frequentes, o que o
Bubbly **não** faz, regras de tom. Os valores ficam num objeto `PLANS_BOLHA` com `pending: true`; enquanto estiver
pendente, o bot diz "os valores estão sendo atualizados, posso te mandar o link com a tabela?" em vez de citar número.
Quando a fonte de preços do app chegar à main, o bloco de planos passa a ser gerado dela (fonte única).

## Limites e custo

- Por telefone: 30 mensagens com IA por dia; depois, menu B.
- Global: 2.000 respostas com IA por dia (`BOLHA_DAILY_AI_CAP`); depois, menu B para todos.
- `max_tokens` 350, timeout 8 s, prompt com cache (`cache_control` no bloco da base).
- Ritmo humano: pausa de 1 a 3 s antes de enviar e nunca mais de 1 resposta por mensagem recebida.

## Dados (migration nova)

- `bolha_contacts(phone pk, first_seen_at, opted_out_at, human_until, last_message_at)`
- `bolha_messages(id text pk /* id da Evolution ou gerado */, phone, role 'in'|'out', text, kind, created_at)`, índice `(phone, created_at)`.
- Sem RLS de usuário: tabelas só acessadas pelo servidor. Guarda de 90 dias (limpeza no job diário que já existe, ou
  rota cron nova se não houver).

## Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Banimento do número | chip dedicado, só responde quem escreveu, pausa humana, teto diário, número reserva documentado |
| Abuso / "ChatGPT grátis" / injeção | escopo fechado no prompt, limites, sem ferramentas, saída JSON validada |
| Prometer o que não existe ou errar preço | base fixa, "não sei, vou chamar uma pessoa", preço pendente não é citado |
| LGPD | aviso de IA na primeira resposta, PARAR, guarda de 90 dias |
| Evolution fora / duplicidade | 500 faz reenviar; id da mensagem impede duplicar |

## Testes

Unitários (Vitest) para: parse da saída do modelo, comandos determinísticos, limites, menu B, aviso da primeira
mensagem, opt-out, handoff, vídeo só quando pedido, idempotência. A rota testada com Evolution e Anthropic falsos.
Nenhum teste chama API paga.

## Vídeos

Roteiros em `docs/bolha/roteiros-videos.md`: gravação de tela do app real com dados de exemplo, 30 a 45 s, vertical
9:16, legenda na tela, Bolha como detalhe visual, sem locução. Valores na tela **a atualizar**. Os arquivos finais
ficam em URLs de env (`BOLHA_VIDEO_SIMPLES_URL`, `BOLHA_VIDEO_AGENDA_URL`, `BOLHA_VIDEO_EMPRESA_URL`); sem URL, o bot
responde com o link do site em vez do vídeo.

## Pendências (não travam o código)

1. Valores e detalhes finais dos planos → atualizar `PLANS_BOLHA` e os roteiros.
2. Chip/número dedicado e criação da instância `BOLHA_INSTANCE` na Evolution (Railway) + envs.
3. Gravar os 3 vídeos e subir os arquivos.
4. Avaliar a API oficial da Meta para este número.
