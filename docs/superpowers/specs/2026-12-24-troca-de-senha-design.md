# Troca de senha em Meu perfil

**Pedido (24/12):** trocar a senha ou o e-mail por dentro do app. O Fernando aprovou começar pela senha; o e-mail é a segunda entrega (`2026-12-24-troca-de-email-design.md`).

**Por quê:** hoje quem está logado só troca a senha saindo e usando "Esqueci minha senha".

## O que a pessoa vê
No cartão "Você" de Meu perfil, abaixo do e-mail, para todos os papéis:

- **Tem senha:** linha "Senha" com o botão **Trocar**. Abre uma folha com senha atual, nova senha (regras ao vivo e "Sugerir senha forte") e repetir. Ao salvar: "Senha trocada. Os outros aparelhos saíram da conta."
- **Só entra por Google ou Apple:** linha "Senha" com o botão **Criar**. Abre a folha "Criar senha", que já existe em Calendários.
- **Esqueceu a atual:** na folha, "Esqueci minha senha" manda o link que já existe para o e-mail da conta.

Depois de trocar ou criar, o e-mail da conta recebe um aviso, sem link: "Não foi você? Fale com a gente".

## Regras
- A senha atual é obrigatória. A nova segue as regras do cadastro e precisa ser diferente da atual.
- O aparelho em uso continua logado; os outros saem.
- No máximo 10 tentativas a cada 15 minutos por conexão.
- Senha nunca vai para log. Falha no e-mail de aviso não desfaz a troca.

**Fora do escopo:** trocar e-mail, desligar Google ou Apple, 2FA para clientes.

**Seria um fracasso se:** alguém com o celular aberto trocasse a senha sem saber a atual, ou a dona fosse derrubada do próprio aparelho.

## Abordagens
1. **Rota pronta do Better Auth (`/change-password`), chamada pela tela. Escolhida.** Ela já confere a senha atual, derruba as outras sessões e passa pelo limite de tentativas. Falta só exigir senha forte e mandar o aviso, nos ganchos de `auth.ts`. Hoje essa rota já existe e aceita senha fraca, e isso fecha a brecha.
2. **Ação própria no servidor.** Segue o padrão das outras telas, mas chamadas internas não passam pelo limite do Better Auth: seria preciso criar outro, com tabela.
3. **Só mandar o link de "Esqueci minha senha".** Menos código, mas depende do e-mail chegar e tira a pessoa do app.

## Decisões minhas, para conferir
Derrubar os outros aparelhos sempre; aviso por e-mail também ao criar a senha; limite de 10 em 15 minutos.
