# Tarefa 4: barra, círculo e campo

**Files:** criar `src/features/duet/{Barra.tsx,BarraSlot.tsx,Campo.tsx,Leque.tsx,rolagem.ts}`; modificar `MaisAcoes.tsx` (extrair `useAcoes`), `TabBar.tsx` (exportar os ícones), `(app)/layout.tsx`, `duet.css`, `ajuda-acoes`; testar em `tests/unit/duet-barra.test.tsx`, `tests/unit/duet-rolagem.test.ts`.

**Consumes:** `telaDe`, `ABAS`, `CIRCULOS`, `canOpenPath`, `marcar`.

**Produces:**
```ts
// rolagem.ts (puro)
export type Encolhe = { y: number; mini: boolean };
export function encolhe(s: Encolhe, y: number, raiz: boolean): Encolhe;  // desce 24 px encolhe; sobe 16 px ou y<40 abre; fora da raiz nasce mini
// Campo.tsx
export function Campo(p: { dentro?: boolean }): React.ReactNode;          // `dentro`: versão da tela em tablet/desktop
export const pedir: (texto: string) => void;                              // guarda o texto e leva a /conversa (Tarefa 10 consome)
export const usePedido: () => { texto: string; n: number } | null;
// MaisAcoes.tsx
export function useAcoes(): { acoes: { id: string; rotulo: string; icone: IconName; fazer: () => void }[]; folhas: React.ReactNode };
```

- [ ] **Teste `rolagem`:** `encolhe({y:0,mini:false}, 30, true).mini` é `true`; depois de mini, subir 20 px devolve; em `y<40` nunca é mini na raiz; na tela de dentro começa mini e abre ao subir.
- [ ] **Teste `Barra`:** dona vê Conversa, Painel, Calendário, Clientes e Financeiro; recepção vê "Meu caixa" no círculo; profissional não tem círculo e a barra ocupa a largura toda; a aba atual tem `aria-current`; tocar nela rola ao topo sem navegar; focar o campo põe `data-escrevendo` na barra e as abas ficam `inert`; Enter envia, Shift+Enter quebra linha; vazio não envia; passa de 400 letras não digita.
- [ ] **Campo:** `textarea` de 1 a 4 linhas, 16 px. À esquerda "+", à direita "Enviar" quando há texto; sem texto, o microfone ("Falar"), que foca o campo e mostra no balão "Toque no microfone do teclado". Sugestões da tela aparecem acima com o campo em foco. Fora de `/conversa`, enviar chama `pedir` e navega com `marcar("frente"|"volta")`.
- [ ] **Leque:** as 4 ações de hoje mais "Lançar despesa" (abre a folha de despesa existente). Recepção, gerente e profissional recebem só o que `canAs` permite. Fecha com Esc, toque fora e ao navegar. Foco vai ao primeiro item e volta ao "+".
- [ ] **Medidas:** `referencia/fone.css.txt`, seções "campo + navegação", "rolar" e "escrever". Base = `max(env(safe-area-inset-bottom), 14px)`. Com teclado: `bottom: calc(var(--kb) + 8px)`. `--barra-h`: 146 px aberta, 76 px mini; o `padding-bottom` das páginas usa a aberta.
- [ ] `.tabbar` antiga some com `html[data-duet]` abaixo de 48rem. Os elementos colados nela (`.pilula-recente`, `.cal-fab`, `.bulkbar`, `.faixa-lugar`) passam a usar `--tab-bottom` e `--tab-h` redefinidas no duet.
- [ ] Commit: `feat(duet): barra com campo de conversa, círculo e leque`.
