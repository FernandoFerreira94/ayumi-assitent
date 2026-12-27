# Bloqueio do app no primeiro acesso

**Pedido (27/12):** quem faz o primeiro acesso pelo app do iPhone ou do Android já ativa o bloqueio, junto com avisos e localização.
**Por quê (leitura nossa):** ninguém precisa descobrir a opção em Ajustes.

## Comportamento
- Tela nova depois de Localização: título "Proteger o app", botão "Ativar Face ID" (iPhone com Face ID), "Ativar Touch ID", "Ativar digital" (Android) ou "Ativar bloqueio", e "Agora não".
- Um toque liga "ao abrir o app" e "ao cancelar e excluir"; o celular confirma na hora. Recusou: a tela fica, sem erro além do toast que já existe.
- Não aparece no navegador, em app sem o plugin, em celular sem senha ou com o bloqueio já ligado.
- Resumo final: "Bloqueio: Ligado" ou "Pulado", só para quem viu a opção.

## Contas que já existem (pedido de 27/12, 07:50)
- No app, ao abrir, uma janela explica o bloqueio e pergunta se quer ativar: "Ativar Face ID" (mesmos rótulos da tela) ou "Agora não". Aparece uma vez por aparelho, só com o tour já feito e o bloqueio desligado.
- Com o bloqueio desligado, fica pendente: em Ajustes (selo "Ativar" na linha "Bloqueio do app") e no menu do celular e na barra lateral, como um quinto item de Conexões ("Bloqueio", com ✕ e contando no número vermelho).
- Ligado (qualquer uma das duas opções), a pendência some na hora.
- No navegador e no computador nada disso aparece: não há o que ativar. A barra lateral mostra o item quando é o app em tela larga (iPad).

## Fora
- Mudança nativa ou build novo: o app carrega o site, e o plugin já está no build atual.

## Abordagens
1. Tela própria no primeiro acesso (escolhida): mesmo formato de Avisos e Localização.
2. Uma tela única de permissões: menos toques, mas refaz três telas que já funcionam.
3. Convite depois do primeiro acesso: alcança contas antigas, mas não é o que foi pedido.
