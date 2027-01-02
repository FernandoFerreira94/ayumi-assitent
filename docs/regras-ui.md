# Regras de tela (Bubbly)

Leitura obrigatória quando a tarefa mexe em tela, sheet, texto ou campo. As demais regras permanentes ficam em `AGENTS.md`.

- **iPhone primeiro**, o mais perto de app iOS nativo; desde 13/11 também tablet e desktop com o mesmo design system (Fase 1 mergeada no #133: menu lateral, painel lateral, atalhos; Fases 2, 3a e 3b em PRs rascunho #135, #136, #143). Toda tela nova precisa funcionar nos três tamanhos. Tema sempre claro, marca Lavanda Digital + Quicksand, vidro (glass).
- **Nunca página/navegação para ação**: tudo em sheet/diálogo por cima da tela (vaul). Seletores de cliente/serviço = `components/ui/LetterPicker.tsx`. Navegação sem reload; tela abre no topo.
- **Ajustes = abas + seções**: `/ajustes` tem o cartão do que falta e as abas Conexões, Atendimento e Conta (`ui/Abas`), com linhas soltas que resumem o estado; cada assunto mora em `/ajustes/<secao>`, registrada em `features/settings/sections.ts`. Página nova só para organizar um assunto; ação continua em sheet/diálogo. Tela que precisar dividir assunto usa o mesmo padrão de abas. Detalhes em `docs/modulos/perfil-ajustes.md`.
- **Botão de ação novo tem explicação ao segurar**: texto em `features/ajuda-acoes/catalogo` (pelo nome do botão, ou `data-ajuda="<id>"` quando o nome serve a duas ações). O que não é ação vai em `sem-ajuda.ts`. `tests/unit/ajuda-catalogo.test.ts` cobra. Não use segurar para outra coisa num botão sem marcar `data-ajuda=""`.
- **Texto novo em pasta convertida entra nos três idiomas** (`src/i18n/convertidos.ts`; ver [idiomas](modulos/idiomas.md)).
- Ícones só de `components/ui/Icon.tsx`. Toasts via `components/feedback/toast.tsx` (`notify`, Sonner no topo; mascote por tipo em `components/brand/moods.ts`). Animação Órbita só no agendar (`BookingOverlay`).
- **Regra de UX: visual leve** (04/12, do Fernando; vale para toda tela nova e para o que for mexido): o sistema cresceu e a tela não pode crescer junto.
  - Mostrar só o que é relevante para a pessoa ler e agir agora; o resto fica um toque abaixo (folha, "Ver todas", acordeão).
  - Componentes flutuantes de vidro, visual clean, muito respiro. Cartão sem nada a dizer **não aparece** (nada de estado vazio ocupando espaço no Painel ou no Financeiro).
  - Antes de criar um cartão novo, tentar uma linha, chip ou barra dentro de um cartão que já existe. Se couber tudo numa tela sem poluir, melhor.
  - Praticidade acima de tudo: menos toques, texto curto, número importante grande e com cor.
  - Na prancha e na revisão (`webcode-design-review`), conferir: o que dá para tirar desta tela sem a pessoa sentir falta?
- **Regra de UX: teclado no iPhone** (vale para todo campo, sheet e diálogo, atuais e novos):
  1. O campo focado fica sempre visível acima do teclado, com folga; ao trocar de campo ou a textarea crescer, ele continua à vista.
  2. Sheet ou diálogo nunca fica cortado nem escondido atrás do teclado; o botão principal continua alcançável.
  3. Subida e descida junto com o teclado sempre animadas e suaves (curva das sheets do iOS, ~0,32s), na entrada e na saída; nada de salto seco. Respeitar "reduzir movimento".
  4. Campo de texto/select nunca com fonte menor que 16px (evita o zoom do iOS).
  5. Sem rolagem/salto da página por trás; a barra de abas some com o teclado aberto.
  Como: é centralizado no `components/system/KeyboardWatcher.tsx` + bloco "Teclado do iPhone" do `globals.css`. Sheet (vaul) só precisa de `repositionInputs={false}`; diálogo central usa `.notif-dialog`/`.notif-panel`. Não colocar estilo de teclado no componente nem criar hook próprio. Tela cheia que não deve subir: classe `booking-ov`.
- Menu lateral / avatar no header: não mexer sem pedido.
