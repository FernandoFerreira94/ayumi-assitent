# Ajustes em abas

**Pedido (28/12):** o dono não gostou dos cards-botão dos Ajustes e escolheu a opção C (abas) entre três estilos, "mantém o padrão de TAB no projeto". Prancha: `/mnt/project-files/ajustes-recursos-estilos/prancha-ajustes-recursos.html`.

**Caminhos vistos:** A, lista em vidro (lê de cima a baixo, rola mais); B, central de controle (cabe quase tudo, pede nomes curtos); C, abas (telas curtas, parte dos itens fica a um toque). Escolhido: C.

## Desenho
- Ordem da tela: aviso do lançamento, cartão "Falta 1 coisa" / "Faltam N coisas", abas, linhas da aba.
- Abas: **Conexões**, **Atendimento**, **Conta**, com `ui/Abas` (a peça padrão do app). A aba fica em `?aba=atendimento|conta`; Conexões não põe nada na URL. Aba sem linhas não aparece.
- **Conta** junta Plano, Ajuda e suporte e o que era "Este aparelho" (atualizar, bloqueio, instalar, tour, documentos legais).
- Linha: ícone grande, nome, um estado só e seta. Sem cartão em volta, separadas por um fio. Conexão abre ali mesmo, uma por vez, com o cartão que já existe; as outras levam à sua tela.
- Cartão do que falta: conexão que pede ação (âmbar), cobrança recusada e resposta nova no chamado. Conexão: o botão abre a aba Conexões com aquela linha aberta. Os outros levam à tela. Nada falta, o cartão não aparece. Opcional desligado (calendário, bloqueio) não entra.
- O mesmo desenho vale com e sem vidro, no celular e no computador (coluna de 720 px).

## Fora
- **Recursos**: a opção A da thread "Reorganizar ações entre as páginas" acaba com essa tela; espera aquela escolha.
- Nomes, regras e conteúdo dos cartões de conexão; ficha da Equipe (continua em blocos).
