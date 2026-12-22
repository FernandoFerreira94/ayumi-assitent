# Conectar o WhatsApp do suporte pelo /admin — design curto

**Por quê:** o Fernando precisa conectar o número de suporte da Bolha e ligar a IA de suporte sem mexer em variável de ambiente nem pedir deploy. Hoje Admin › Suporte só guarda o número exibido na Ajuda dos salões; não conecta o WhatsApp.

**Objetivo:** em Admin › Suporte, um cartão "WhatsApp do suporte" com: código de pareamento + QR, situação (conectado / aguardando / desconectado), botão Desconectar e chave "IA de suporte" liga/desliga.

**Fora do escopo:** trocar o nome da instância pela tela (segue `BOLHA_INSTANCE`), várias instâncias, histórico de conversas da Bolha no admin.

**Anti-objetivo:** ligar a IA sem o número conectado; um salão (não admin) alcançar essas ações.

## Abordagens

1. **Chave no banco, controlada pelo cartão (escolhida).** Coluna `agent_enabled` em `platform_support_contact`; a rota da Bolha lê a cada mensagem (uma linha). Liga/desliga na hora, sem deploy. Perde: mais uma leitura por mensagem (barata).
2. Manter `SUPPORT_AGENT_ENABLED` no ambiente e a tela só conecta. Ganha simplicidade; perde: ligar/desligar exige mudar variável e redeploy.
3. Banco + variável de ambiente como trava geral (os dois precisam estar ligados). Ganha uma trava extra; perde: dois lugares para lembrar, confunde quando um está desligado.

Escolha do Claude (o Fernando delega o meio): opção 1.

## Como fica

- Reaproveita `evolutionAdmin` e `renewPairing`/`currentState` (`src/features/whatsapp/core.ts`), o mesmo fluxo dos salões.
- Ações de servidor só para admin (`requireAdmin`) e registradas em `logAdminAccess`: `supportWaStatus`, `startSupportWaPairing` (cria a instância `BOLHA_INSTANCE` se faltar, aponta o webhook para `/api/whatsapp/bolha?token=…`, pede código para o número salvo em "número do suporte"), `disconnectSupportWa`, `setSupportAgentEnabled(on)`.
- A chave só liga com a instância `open`; desconectar não desliga a chave, mas sem conexão nada chega.
- A rota da Bolha monta `support` quando `agent_enabled` é verdadeiro (leitura que nunca lança; erro = desligado). `SUPPORT_AGENT_ENABLED` deixa de existir.
- Sem `BOLHA_INSTANCE` ou sem Evolution configurada: o cartão diz o que falta, sem botões.
- Migrations: a main já usa 0152 e 0155 e o PR 481 usa 0156. As do agente passam a 0157 (estrutura, já com `agent_enabled boolean not null default false`) e 0158 (artigos).

## Fica para quem constrói

Layout do cartão seguindo as skills `webcode-*` e o visual atual do admin; intervalo de atualização da situação (mesmo do `WhatsAppCard` dos salões).
