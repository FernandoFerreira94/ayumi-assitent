# Tarefa 6: menu e troca de página

**Arquivos**
- Criar: `site/public/js/menu.js`, `site/public/css/menu.css`
- Modificar: `site/src/modelo.mjs`, `scripts/site-paginas.mjs`, `site/public/index.html`, `site/public/barbearia.html`, `scripts/site-conferir.mjs`
- Teste: `tests/unit/site-menu.test.ts`

**Interfaces**
- `modelo.mjs` ganha `menuBotoes(): string` e `menuPaineis(atual?: string): string`.
- Marcadores nas duas páginas escritas à mão: `<!--menu-botoes-->…<!--/menu-botoes-->` (dentro de `.seg-nav`, depois de `.seg-ind` e antes dos links atuais) e `<!--menu-paineis-->…<!--/menu-paineis-->` (logo depois do `</header>`). O gerador só escreve entre marcadores, e `gerar()` passa a incluir as duas páginas. `site-planos` e `site-paginas` não desfazem um ao outro.

**Decisões**
- Computador: os links atuais ficam. Entram antes deles os **botões** "Para quem" e "O que faz". São `<button>` porque o script do topo trata todo `<a>` de `.seg-nav` como âncora de seção. Entre 981 e 1180 px, reduza o espaço entre os itens em vez de esconder algum.
- Celular (até 980 px): hoje `.seg-nav` some e não há menu. Entra um botão que abre a tela cheia com as páginas e os links de seção da página atual.
- As páginas novas usam o mesmo topo, com links de seção para `/#dia`, `/#passos`, `/#recursos`, `/#reels` e `/#planos`.
- Troca de página: `@view-transition { navigation: auto }`. A página nova abre em círculo a partir do ponto tocado (guardado em `sessionStorage`, lido em `pagereveal`). Sem suporte ou com reduzir movimento: troca normal.

- [ ] **Passo 1: testes que falham**

```ts
const SECOES = { "index.html": ["#dia", "#passos", "#recursos", "#reels", "#planos"],
  "barbearia.html": ["#passos", "#recursos", "#reels", "#planos", "#duvidas"] };
describe.each(Object.entries(SECOES))("%s", (page, hoje) => {
  const doc = load(page);
  it("mantém os links de seção de hoje, na ordem", () => {
    expect([...doc.querySelectorAll(".seg-nav a")].map((a) => a.getAttribute("href"))).toEqual(hoje);
  });
  it("tem os dois botões e todos os destinos", () => {
    expect([...doc.querySelectorAll(".seg-nav button")].map((b) => b.textContent!.trim())).toEqual(["Para quem", "O que faz"]);
    for (const s of ["barbearia", ...PAGINAS.map((p) => p.slug)]) expect(doc.querySelector(`.mn-pop a[href="/${s}"]`), s).not.toBeNull();
  });
});
```

- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3:** implementar a partir do bloco "menu" de `fonte-site-3d/src/app.js`. `aria-expanded` nos botões, `inert` no painel fechado, Esc fecha e devolve o foco, clique fora fecha, a página de trás não rola com a tela cheia aberta.
- [ ] **Passo 4:** acrescentar ao `site-conferir.mjs`: abrir o menu por teclado e por toque; ir do início a `/unhas` e voltar com `goBack()` → menu fechado, página rolando e lugares 3D visíveis com `on3`.
- [ ] **Passo 5:** `pnpm vitest run tests/unit/site-` e `pnpm site:conferir index,barbearia,unhas` → passa.
- [ ] **Passo 6:** commit `feat(site): menu com páginas por profissão e função`.
- [ ] **Passo 7:** abrir o **PR 1** em rascunho, com fotos de 390 e 1440 px de cada página. Servir na rede local e pedir ao Fernando para abrir `/unhas`, `/barbearia` e o menu em um iPhone e um Android. Juntar só com o OK dele.
