# Busca no celular com o campo embaixo

**Intenção:** no celular, a lupa põe o campo no alto e as opções sobem para o topo, longe do dedo e desproporcionais com o teclado aberto. O campo passa a ficar junto do teclado, com os resultados acima dele.

**Objetivos**
- Campo no fim da folha, colado no teclado (ou no fim da tela sem teclado), fonte de 16px ou mais.
- Resultados acima do campo, o melhor mais perto dele; só a lista rola.
- Filtros Clientes, Serviços e Telas numa linha logo acima do campo.
- Vale no celular, para a conta com a chave do vidro e para as demais.

**Fora do escopo:** tablet e computador ficam como estão; o que a busca acha (`data-core.ts`, `catalog.ts`, `match.ts`) não muda.

**Restrições:** teclado tratado pela regra central (`KeyboardWatcher.tsx` e `globals.css`); folha vaul com `repositionInputs={false}`.

**Abordagens**
1. Folha cheia, como hoje: campo parado, sobra vazio. Descartada pelo Fernando.
2. Folha do tamanho do resultado: proporcional, mas o campo sobe e desce. Descartada pelo Fernando.
3. **Campo embaixo (escolhida em 26/12):** mais confortável. O `glass-search` do kit só abre para baixo, então o celular ganha composição própria, com o campo em vidro e a lista comum. Perde a animação líquida (gotas e caixa que cresce) no celular. A alternativa de ensinar a biblioteca a abrir para cima foi descartada por mexer no motor e no registry.

**Fica com quem implementa:** divisão de componentes e reaproveitamento entre a lista comum e a do vidro.

**Teste:** `vidro-padrao.spec.ts` com o teclado falso: o campo fica logo acima do teclado e os resultados acima do campo.
