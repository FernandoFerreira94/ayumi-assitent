# Tarefa 3: gerador e página /unhas

**Arquivos**
- Criar: `site/src/conteudo.mjs`, `site/src/modelo.mjs`, `scripts/site-paginas.mjs`, `site/public/css/paginas.css`, `site/public/unhas.html` (gerado)
- Modificar: `package.json` (`"site:paginas": "node scripts/site-paginas.mjs"`), `site/Caddyfile`
- Teste: `tests/unit/site-paginas.test.ts`

**Interfaces**
- `conteudo.mjs` exporta `PROFISSOES` (objeto com `unhas, cabelo, cilios, estetica, barbearia`), `FUNCOES` e `EQUIPES`, com os textos de `fonte-site-3d/src/data.js` e `pages.js`. Cada página: `{ slug, mascote, nome, titulo, descricao, ...campos da fonte }`; `titulo` até 60 e `descricao` até 155 caracteres.
- `modelo.mjs` exporta `paginaProfissao(p)`, `paginaFuncao(f)`, `paginaEquipes(e)` → `string` (HTML completo), e as seções reaproveitadas nas Tarefas 7 e 8: `secaoProfissoes()`, `secaoTexto(texto)`, `secaoFuncoes()`, `secaoCena(p)`, `secaoDia(p, id)`, `secaoCaderno(p)` → `string`.
- `site-paginas.mjs` exporta `gerar(): Map<string, string>` (caminho → conteúdo) e `PAGINAS: { slug: string }[]`. Aceita `--check`.

**Decisões**
- Rodapé: recortado de `index.html` (`<footer class="ft"…</footer>`), trocando `href="#x"` por `href="/#x"`. Se não achar, o script para com mensagem clara.
- "Testar grátis" → `https://app.bubbly.app.br/login`. "Ver um dia inteiro" → `#dia`.
- `<head>` como o de `index.html`, com `title`, `description`, `canonical` e `og:*` próprios, `og.png?v=2`, JSON-LD `BreadcrumbList` e os CSS `site.css`, `home.css`, `paginas.css`. Sem splash.
- `paginas.css` sai de `style.css` e `extra.css` da fonte, só com o que as seções novas usam, tudo debaixo de `.pg` (classe de cada `<section>` nova). `home.css` já usa `.end`, `.wa`, `.steps`, `.sr`: sem o escopo, o estilo vazaria para o que existe.
- `data-mascot` na `<section>` ou no `<body>` define as cores, com os blocos saindo de `temas.json`.
- `/barbearia` hoje sai sem `Cache-Control` (medido em 22/12), porque a regra só cobre `/` e `*.html`. O matcher passa a `@html path_regexp ^(/|.*\.html|/[a-z0-9-]+)$`.

- [ ] **Passo 1: testes que falham**

```ts
const saida = gerar();
it("os arquivos do repositório estão iguais ao gerado", () => {
  for (const [f, conteudo] of saida) expect(readFileSync(f, "utf8"), f).toBe(conteudo);
});
describe.each(PAGINAS.map((p) => p.slug))("/%s", (slug) => {
  const doc = new DOMParser().parseFromString(saida.get(`site/public/${slug}.html`)!, "text/html");
  const attr = (q: string, a: string) => doc.querySelector(q)!.getAttribute(a)!;
  it("tem um h1, título, descrição e endereço próprios", () => {
    expect(doc.querySelectorAll("h1").length).toBe(1);
    expect(doc.title.length).toBeLessThanOrEqual(60);
    expect(attr("meta[name=description]", "content").length).toBeLessThanOrEqual(155);
    expect(attr("link[rel=canonical]", "href")).toBe(`https://bubbly.app.br/${slug}`);
  });
  it("todo lugar 3D tem o mascote desenhado dentro", () => {
    const lugares = [...doc.querySelectorAll("[data-p3],[data-s3],[data-r3]")];
    expect(lugares.length).toBeGreaterThan(0);
    for (const l of lugares) expect(l.querySelector("svg")).not.toBeNull();
  });
  it("ids não se repetem", () => {
    const ids = [...doc.querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("não sobra nada da prancha", () => {
    expect(doc.body.innerHTML).not.toMatch(/data-demo|Etiquetas|Proposta|href="#\//);
  });
  it("um selo da Play, no rodapé, e o rodapé leva ao início", () => {
    expect(doc.querySelectorAll("a.play").length).toBe(1);
    expect(doc.querySelectorAll("footer a.play").length).toBe(1);
    expect(doc.querySelectorAll('footer a[href^="#"]').length).toBe(0);
  });
});
it("títulos e descrições não se repetem", () => {
  const html = PAGINAS.map((p) => saida.get(`site/public/${p.slug}.html`)!);
  for (const re of [/<title>(.*?)<\/title>/, /name="description" content="(.*?)"/])
    expect(new Set(html.map((h) => h.match(re)![1])).size).toBe(html.length);
});
```

- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3:** escrever conteúdo, modelo e gerador; nesta tarefa `PAGINAS` tem só `unhas`, e "Outras páginas" lista só o que já existe. Sem JavaScript: o dia rola com o dedo, os títulos aparecem inteiros e o comparador mostra os dois lados.
- [ ] **Passo 4:** `pnpm site:paginas && pnpm vitest run tests/unit/site-paginas.test.ts tests/unit/site-planos.test.ts tests/unit/site-loja.test.ts` → passa.
- [ ] **Passo 5:** ajustar o `Caddyfile` e conferir no contêiner: `docker build -t bubbly-site site`, `docker run --rm -p 8099:8080 bubbly-site`. `curl -sI localhost:8099/unhas` e `/barbearia` → 200 com `max-age=300`; `/js/gsap.min.js` → `max-age=604800`; `/nao-existe` → 404.
- [ ] **Passo 6:** abrir `/unhas` com JavaScript desligado em 390 e 1440 px: todo texto visível, sem rolagem lateral.
- [ ] **Passo 7:** commit `feat(site): gerador de páginas e a página de unhas`.
