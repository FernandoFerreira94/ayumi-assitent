# Entrar com a Apple: desenho

Pedido do Fernando (23/12/2026): "cria um plano e aplica", para pôr o app de iPhone na App Store.

**Por quê:** a regra 4.8 da Apple pede uma opção equivalente quando o app oferece login do Google. Sem ela, a revisão costuma recusar.

**Objetivo:** botão "Entrar com a Apple" na tela de entrada, no app e no navegador, com a mesma conta nos dois.
**Fora do escopo:** botão na página do convite (quem é convidado usa "Entrar com e-mail", que abre a mesma tela de entrada), ligar a Apple em Ajustes, login nativo pelo Face ID.
**Não pode acontecer:** botão que aparece sem funcionar; login do Google ou por e-mail mudar.

## Caminhos avaliados
1. **Pelo navegador do sistema, igual ao Google (escolhido pelo Fernando em 27/11).** Reaproveita `native-auth`; não exige versão nova do app. Custa abrir o navegador por cima do app.
2. Plugin nativo da Apple. Mais bonito no iPhone, mas pede dependência nova, versão nova do app e um segundo caminho de segurança.
3. Tirar o Google do app de iPhone. Sem trabalho, mas quem já entra pelo Google ficaria sem acesso.

## Como fica
- Provedor `apple` do Better Auth, ligado só quando as quatro variáveis existem: `APPLE_CLIENT_ID`, `APPLE_SIGNIN_KEY`, `APPLE_SIGNIN_KEY_ID` e `APPLE_TEAM_ID`. Sem elas, o botão não aparece.
- O segredo da Apple é um JWT que vale no máximo 6 meses. O servidor assina um novo a cada partida; não há renovação manual.
- A Apple devolve a pessoa por POST; o Better Auth converte em GET, então os cookies `Lax` chegam. `https://appleid.apple.com` entra em `trustedOrigins`.
- O app abre `/api/native-auth/start?challenge=…&provider=apple`. Sem `provider`, continua sendo o Google.
- Excluir a conta revoga o acesso na Apple (exigência dela). Falha de rede não impede a exclusão.
- E-mail oculto da Apple: a conta nasce com o endereço `@privaterelay.appleid.com`. Quem já tem conta com outro e-mail ganha uma conta nova; é o comportamento esperado.
