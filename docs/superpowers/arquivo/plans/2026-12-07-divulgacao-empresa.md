# Divulgação (plano Empresa), base

**Prancha:** `bubbly/prancha-divulgacao-empresa.html` (aprovada). **Base:** `claude/empresa`. **Escopo decidido (07/12):** só a base de dados e regras; sem tela, sem link público, sem compra de pacote.

## Regras de produto (da prancha)

1. Só recebe promoção quem autorizou. A autorização nasce **desmarcada** e guarda **data e origem** (`owner` = a dona marcou, `link` = a cliente pelo link público, que vem depois).
2. Toda promoção termina com "Para não receber mais novidades, responda SAIR." (o sistema acrescenta; a dona não escreve nem tira).
3. SAIR desmarca a cliente. Já existia `clients.opted_out_at` (para tudo que é automático); agora o SAIR também **apaga a autorização de promoção**, então o VOLTAR religa só os avisos de agenda e a cliente precisa autorizar de novo para voltar a receber promoção.
4. Convite pago nunca é a primeira mensagem: a divulgação só sai para cliente que já tem autorização registrada (a cliente já falou com o salão).
5. A dona vê quantas mensagens vai usar da franquia do mês antes de enviar. Nunca o custo por mensagem. Franquia = 400 por profissional ativa (individual-x-empresa.md); usadas = mensagens enviadas pelo sistema no mês (Brasília).
6. Envio aos poucos, em horário comercial (9h às 18h, seg a sáb, Brasília), pela `MessagingPort` (trocável). Dá para cancelar o que ainda não saiu.

## Desenho

- **Migration `0120_broadcasts.sql`** (número alto de propósito: a `main` já tem 0112 e 0113): `clients.promo_consent_at` + `promo_consent_source` (CHECK: os dois juntos ou nenhum), tabelas `broadcasts` e `broadcast_recipients` com RLS por estúdio.
- **`features/broadcasts/rules.ts`** (puro): rodapé SAIR, texto por cliente (`{nome}`), validação, franquia, janela de envio, motivo de a cliente não estar na lista.
- **`features/broadcasts/store.ts`** (banco, dentro de `withTenant`): autorização, prévia (quantas, franquia, cabe?), criar a divulgação (lista fixada na hora de confirmar), cancelar.
- **`features/broadcasts/send.ts`**: `sendDueBroadcasts` pega o próximo lote (20 por rodada de 5 min), confere de novo autorização e SAIR no momento do envio, respeita a franquia, grava a mensagem como `kind = promo` e fecha a divulgação quando acaba.
- **`features/broadcasts/actions.ts`**: ações da dona (só plano Empresa e papel com `salon.settings`); a autorização por cliente usa `clients.manage`.
- **Worker:** `reminders/run.ts` chama `sendDueBroadcasts` na rodada de cada estúdio, atrás da porta de envio do estúdio.
- **SAIR:** `messaging/inbound.ts` apaga a autorização junto com `opted_out_at`.

## Fora do escopo (próximas tarefas)

Telas (lista de quem autorizou, montar, confirmar), link público com a caixa "quero novidades", compra de pacote, cobrança do excedente.

## Passos (TDD)

1. Regras puras + testes unitários.
2. Migration, schema, store + testes de banco (autorização, prévia, criar, RLS).
3. Envio em lote + testes (janela, franquia, SAIR no meio, falhas da porta).
4. Ações, SAIR no inbound, worker, erros no catálogo, ficha do módulo.
5. `pnpm typecheck && pnpm lint && pnpm test`, revisão, PR.
