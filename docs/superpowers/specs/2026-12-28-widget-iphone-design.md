# Widget "Próximo horário" no iPhone

**Pedido (28/12):** o widget existe no Android; criar o do iPhone.

**Para quê:** ver o próximo cliente de relance, sem abrir o app, e o primeiro acesso poder ensinar isso também no iPhone.

## O que a pessoa vê
O mesmo widget do Android, com os mesmos textos, nos tamanhos pequeno, médio e grande do iPhone, claro e escuro.

- **Pequeno:** "Próximo", hora grande, cliente e "Faltam 4 hoje".
- **Médio:** o mesmo à esquerda; à direita, até 3 horários seguintes.
- **Grande:** o principal em cima, até 3 seguintes com serviço, e "Amanhã começa às 9h, com Paula".
- **Sem horário:** "Agenda livre" ou "Tudo atendido", com a Bolha no médio e no grande. Sem conta: "Entre para ver sua agenda".
- Tocar abre a agenda.

## Regras
- Mesmo servidor e mesma chave de só leitura do Android (`/api/v1/widget/agenda`, escopo `widget`). Nada novo no servidor nem no banco.
- Só primeiro nome, serviço e hora. Com o celular bloqueado, nome e serviço ficam escondidos.
- Liga sozinho ao abrir o app com a conta aberta; sair da conta ou excluir desliga e apaga na hora.
- Atualiza ao sair do app e cerca de a cada 30 minutos (quem decide é o iPhone). Sem internet, vira o horário sozinho com a última agenda e diz "Visto às 13h10" depois de uma hora.
- O primeiro acesso ensina o widget só quando o app instalado já o tem.

**Fora:** tela bloqueada, Apple Watch, botões dentro do widget, marcar pelo widget.

**Seria um fracasso se:** mostrasse a agenda de outra conta, dissesse "Agenda livre" quando deu erro, ou quebrasse o envio da versão atual do app.

## Abordagens
1. **Extensão nativa (WidgetKit) que busca a agenda sozinha; chave no Keychain compartilhado. Escolhida.** Só pede à Apple um App ID e um perfil novos; o perfil do app não muda.
2. **App Group:** o app grava a agenda e o widget lê. Pede ligar a capacidade nos dois App IDs e refazer os dois perfis, e a agenda só muda ao abrir o app.
3. **Plugin pronto de widget:** dependência nova para trocar dados, e o desenho em Swift seria nosso do mesmo jeito.

## Publicação
Só chega às pessoas numa versão nova do app. Precisa de App ID `br.app.bubbly.widget` e do perfil `bubbly_widget_appstore`; os dois dependem do portal da Apple, fechado durante a migração da conta para Organização. **O PR só entra na main depois do perfil existir:** antes disso, qualquer envio ao TestFlight falharia.
