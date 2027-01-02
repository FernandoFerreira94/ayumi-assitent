# Tarefa 3: topo com o mascote

**Files:** criar `src/features/duet/{mascote.ts,telas.ts,Topo.tsx,TopoSlot.tsx}`; modificar `PageShell.tsx`, `page-main.ts`, `NotificationBell.tsx`, `DayHero.tsx`, `(app)/layout.tsx`, `duet.css`; testar em `tests/unit/duet-topo.test.tsx`, `tests/unit/duet-telas.test.ts`.

**Consumes:** `useDuet`, `ehRaiz`, `voltarDuet`, `marcar`.

**Produces:**
```ts
// mascote.ts
export type Fala = { mood: MascotMood; objeto?: Objeto; texto?: string; ms?: number; acao?: { rotulo: string; fazer: () => void } };
export function falar(f: Fala): void;        // ms padrão 2800; ms 0 = fica até a próxima
export function pensar(on: boolean): void;   // aro girando e três pontinhos
export function repouso(f: Fala): void;      // cara para onde volta (a da tela)
export const useMascote: () => { fala: Fala; pensando: boolean; vez: number };
// telas.ts (puro)
export type Tela = { mood: MascotMood; objeto?: Objeto; fala?: string; campo: string; dicas: string[] };
export const telaDe: (path: string, papel: Role) => Tela;
```

- [ ] **Teste `telas`:** toda rota de `ABAS`, `CIRCULOS` e dos itens de `navFor` devolve `campo` não vazio, até 24 letras, e no máximo 4 `dicas`; profissional, gerente e recepção não recebem dica de dinheiro do salão; rota desconhecida cai em "Fale com a Bubbly".
- [ ] **Teste `Topo`:** em `/agenda` mostra "Abrir menu"; em `/servicos`, "Voltar"; `falar({texto:"Agendado"})` aparece num `role="status"` e some depois de 2800 ms (relógio falso); `acao` vira botão que chama `fazer` uma vez; uma segunda `falar` antes do fim troca o texto e reinicia o tempo; chave desligada não desenha nada.
- [ ] **Medidas** (de `referencia/fone.css.txt`): topo a `max(env(safe-area-inset-top), 10px)`; botões de 50 px; mascote 52 px numa peça de 68; balão 8 px abaixo. `--topo-h` = área segura + 84 px. Peças de vidro leve (`.vid` da referência), `view-transition-name` só com `data-rumo`.
- [ ] **Páginas:** no duet `<main>` começa em `--topo-h`, o `<header>` da página mostra só título e subtítulo, grandes e à esquerda (30 px / 15 px); avatar, seta, lupa e sino dela somem por CSS. `PageShell` ganha só as classes `page-main`, `topo-pagina`, `topo-lado`.
- [ ] **Sino:** `NotificationBell` passa a aceitar `{ avisos }` prontos; `TopoSlot` (Suspense) desenha o sino e a foto. Um sino só na página quando há duet: o da página fica fora da árvore de acessibilidade (`display:none`), e a folha de avisos é a do topo.
- [ ] **Painel:** `DayHero` no duet não desenha mascote nem balão; chama `repouso` com a mesma fala e humor calculados hoje, e troca a fala no toque do mascote do topo quando a rota é `/agenda`. Ganhos continuam, com a largura toda.
- [ ] **Toque no mascote:** no Painel troca a fala; nas outras telas da barra abre `/conversa`; em `/conversa` reage (`humorAoToque` que já existe em `mascot-lines.ts`, ou a reação equivalente usada no `DayHero`).
- [ ] Commit: `feat(duet): topo com o mascote no centro`.
