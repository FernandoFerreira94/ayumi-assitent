# Android na Play Store e app sempre atualizado: desenho

Data: 22/12/2026. Opção A aprovada pelo Fernando na thread em 22/12, junto com os itens comuns às três opções.

## Por que
O app Android está publicado (`br.app.bubbly`). Quem usa Android deve chegar a ele, e não ao navegador, e o app instalado deve estar sempre na última versão do que sobe em produção.

## Como funciona hoje
- O app da loja abre `https://app.bubbly.app.br` (`mobile/capacitor.config.json`). Deploy da web chega a ele sem publicar nada, e `AutoUpdate` compara a versão ao abrir e ao voltar para a tela.
- Só mudança em `mobile/` (widget, permissão, ícone, plugin) exige versão nova na loja. Hoje nada avisa a usuária nem a gente disso.
- No Android, a login, o menu e o primeiro acesso ensinam "adicionar à tela inicial".

## Caminhos considerados
- **A (escolhida):** tela "Baixe o Bubbly" antes da login, com "Continuar pelo navegador". Perde: alguns seguem pelo navegador.
- **B:** igual, sem a saída. Rejeitada: quem não consegue instalar fica sem a própria agenda.
- **C:** redirecionar tudo, inclusive o site. Rejeitada: ninguém no Android leria o site.

## O que muda

### 1. Login no Android (navegador)
```
        (Bolha)
    Baixe o Bubbly
 No app, a agenda abre mais rápido e os avisos chegam no celular.
 [ Disponível no Google Play ]
  Continuar pelo navegador
```
- Aparece a cada visita; "Continuar pelo navegador" vale até fechar a aba.
- **Não aparece** quando: é o app da loja; o app web já está instalado e foi aberto pelo ícone; a pessoa veio de convite de equipe (o convite mora num cookie deste navegador e se perderia); o endereço traz `error`, `confirmado` ou `esqueci` (volta do Google, confirmação de e-mail, senha).
- "Contratar" do site continua indo à login. A escolha do plano já fica em cookie e sobrevive ao "Continuar pelo navegador".

### 2. Site
- No Android, "Entrar", "Testar grátis" e "Começar grátis" seguem para a login, que mostra a tela acima (decisão de 22/12 do Fernando: o link direto à loja saiu, `loja.js` removido).
- Selo oficial em português só no rodapé de salão, barbearia, Privacidade e Termos (decisão de 22/12 do Fernando: sai do topo e da chamada final). Aparece em todos os aparelhos.
- Substitui os links de texto do PR 458, na mesma branch.

### 3. Dentro do sistema, pelo navegador
- Android: folha de instalar, primeiro acesso e cadastro do profissional mostram o selo no lugar do passo a passo. Vale também no navegador do Instagram.
- Computador: a login mostra o selo no fim da página (depois de Voltar ao site/Privacidade/Termos), sem bloquear; o mesmo no Android depois de "Continuar pelo navegador"; no iPhone não aparece (decisão de 22/12). A folha mostra os passos do iPhone e o selo para Android.
- iPhone: igual a hoje.

### 4. App instalado antigo demais
- Um número no código, `MIN_ANDROID_BUILD`, diz a menor versão de loja aceita. App abaixo dele mostra "Atualize o Bubbly", com "Atualizar" (Play Store) e "Agora não" (volta no dia seguinte).
- Funciona nos apps já instalados: o código do aviso vem da web e o `@capacitor/app`, que informa a versão, já está neles.
- O número começa em 0 (desligado). Só sobe **depois** que a versão estiver disponível na loja; antes disso a pessoa tocaria em "Atualizar" sem ter o que atualizar.

### 5. Aviso para nós
Quando algo de `mobile/` que afeta o Android entra na `main`, o GitHub abre sozinho uma tarefa "Publicar versão nova na Play Store", atribuída ao Fernando, com os passos.

## Regras que não mudam
- Links do cliente final (`/s/`, `/p/`, `/c/`, `/mapa/`) e `/convite/` nunca levam à loja.
- O selo é a arte oficial, sem alterar cor nem proporção, com pelo menos 28 px de altura e área livre de 1/4 da altura.
- Nenhuma dependência nova. Nenhuma mudança em banco ou em `mobile/`.

## Escolhas minhas, fáceis de trocar
- "Continuar pelo navegador" vale por aba, e não para sempre, porque o pedido foi "sempre".
- "Atualize o Bubbly" não trava o app: a loja libera a versão aos poucos e travar deixaria gente sem agenda.
- Quem já instalou o app web pelo Chrome não é incomodado: ele também se atualiza sozinho.

## Fora deste trabalho
- App do iPhone (ainda não existe na loja).
- Regra do Google para assinatura dentro do app: conferir antes de ligar a cobrança.
- `ANDROID_CERT_SHA256` na Railway, hoje vazio.

## Pronto quando
Os testes passam, e num Android real: site → Play Store; login → tela "Baixe o Bubbly" → continuar → entrar; o mesmo pelo navegador do Instagram; link de agendamento abre normal; app instalado não vê nada disso.
