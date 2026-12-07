# Mascotes em 3D e novos ícones do app (design, 04/12/2026)

## Intenção
O Fernando escolheu na prancha de ícones (rodada 2) a **Bolha 3D lavanda** e o **Topete 3D com fio dourado**
(`Projetos\bubbly\icones-app\prancha-icones-app-v2.html`). Quer: (1) esse estilo nos ícones do app e
(2) o desenho dos mascotes refeito com pegada 3D, com o Topete ganhando o fio dourado no próprio mascote.

## Objetivos
- Volume 3D no desenho base do mascote (`Mascot.tsx` + `MascotBodies.tsx`): sombra interna que segue a silhueta,
  brilho forte, sombra suave embaixo, olhos de vidro (degradê + dois reflexos). Mesma silhueta, rosto, cores e humores.
- Topete: cabelo com degradê de gel e o fio dourado no topete.
- Ícones: fundo branco, enquadramento "Espiando" (mascote grande, inclinado, cortado pela borda).
  Bolha = ícone padrão (PWA, apple-icon, lojas). Topete = ícone da barbearia (icon-topete-*, apple-icon-topete).
  Gerados pelos scripts existentes (`pnpm icons`, `scripts/app-icons.tsx`), não à mão.

## Não objetivos
- Não mudar formas, nomes, cores dos temas, humores, acessórios de data, clima, splash (além do que herda do 3D).
- Não trocar o mascote do login nem a regra "Bolha é a principal".
- Não publicar build nova nas lojas nesta task (os arquivos ficam prontos em `mobile/assets`).

## Anti-objetivos
- 3D pesado que deixe o app lento (filtro SVG em lista longa, animação travando no iPhone).
- Mascote ilegível em tamanho pequeno (toast ~30 px, sino, menu).
- Visual que fuja da regra de leveza: o 3D é sutil, não plástico brilhante exagerado.

## Abordagens
1. **3D no desenho base para todos os 24 (recomendada, aguardando o card)**: filtros e degradês entram uma vez no
   `Mascot.tsx`; todos herdam. Família consistente; um só lugar para manter.
2. **Só Bolha e Topete**: condicional por tipo. Mais rápido, família misturada no seletor.
3. **Imagens PNG 3D prontas** em vez de SVG: perde temas por cor, humores, clima e datas. Descartada.

## Decisões técnicas (chamadas do Claude)
- Sombra interna por filtro SVG (`feGaussianBlur` + `feOffset` + `feComposite arithmetic`), com id único (`useId`).
  Degradê do corpo em `gradientUnits="userSpaceOnUse"` para não ter emenda entre círculos.
- Abaixo de ~40 px o filtro é desligado (prop `flat`/tamanho) para custo e nitidez; toasts continuam leves.
- "Reduzir movimento" não muda nada (é estático).
- Cabelo/detalhes escuros sem filtro (o filtro deu halo na prancha); volume por degradê + traços de brilho.
- Fio dourado: dois traços com degradê `#FFF1B8 → #E8B931 → #A87A0A` sobre o QUIFF.

## Validação
- Prancha HTML gerada do componente real (renderToStaticMarkup): 24 mascotes, humores da Bolha, datas e clima,
  tamanhos 30/60/120/240 px, e os ícones finais. Aprovação do Fernando antes do PR.
- typecheck, lint, test, e2e de install/barbearia-login; atualizar `docs/modulos/marca-ui.md`.

## Fica para quem constrói
- Valores finos de opacidade/blur por tamanho, desde que fiquem iguais à prancha aprovada.
