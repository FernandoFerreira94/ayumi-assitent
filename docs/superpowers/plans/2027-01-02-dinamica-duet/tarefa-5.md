# Tarefa 5: menu que empurra a página

**Files:** criar `src/features/duet/{menu.ts,Menu.tsx,MenuSlot.tsx}`; modificar `(app)/layout.tsx` (embrulho `.palco`), `duet.css`; testar em `tests/unit/duet-menu.test.tsx`.

**Consumes:** `getMenuData`, `navFor`, `HELP_NAV_ITEM`, `ADMIN_NAV_ITEM`, `ConnectionTiles`, `SignOutButton`, `openSearch`, `marcar`.

**Produces:**
```ts
// menu.ts
export const useMenu: () => { aberto: boolean };
export function abrirMenu(): void; export function fecharMenu(): void;
export function decide(dx: number, ms: number, aberto: boolean): boolean;  // puro: aberto ao soltar?
```

- [ ] **Teste:** `decide(100, 400, false)` = true; `decide(40, 60, false)` = true (rápido); `decide(30, 400, false)` = false; `decide(-100, 400, true)` = false. Menu aberto: `role="dialog"` "Menu", foco no primeiro link, página `inert`, Esc fecha e devolve o foco ao ≡; itens iguais aos de `navFor` para dona, gerente, profissional e recepção; Admin só para quem é e sem pré-carregar; toque num item fecha e navega; pendências mostra o número.
- [ ] **Palco:** o layout ganha `<div class="palco"><div class="palco-rolagem">…</div></div>` em volta do conteúdo, **sem estilo nenhum** com o menu fechado, para não mudar sticky nem rolagem. Ao abrir: guarda `scrollY`; `.palco` vira `position:fixed; inset:0; overflow:clip`; `.palco-rolagem` vira o rolador, com `scrollTop = scrollY`; só no quadro seguinte aplica `translateX(286px) scale(.9)` e raio 46. Ao fechar: anima de volta e, no fim, tira os estilos e chama `window.scrollTo(0, y)` no mesmo quadro. Topo, barra e aba laranja ficam dentro do `.palco`, para recuarem junto.
- [ ] **Gesto:** com o menu aberto, arrastar a página para a esquerda fecha seguindo o dedo; tocar nela fecha. Abrir por arrasto fica de fora: a borda esquerda é do voltar do iPhone.
- [ ] **Conteúdo, de cima para baixo:** foto, nome e estabelecimento (Meu perfil); Buscar; grupos de `navFor`; Ajuda e Admin no grupo Conta; conexões; instalar (quando couber); Sair; versão. Linhas de 44 px, ícone à esquerda. Fundo `color-mix(in srgb, var(--primary) 12%, var(--bg))`.
- [ ] **Roteiro no navegador:** 393 px, `/clientes` rolada 600 px: abrir e fechar mantém `scrollY` 600 e a letra presa no lugar; com o teclado aberto, abrir o menu tira o foco do campo antes.
- [ ] Commit: `feat(duet): menu que empurra a página`.
