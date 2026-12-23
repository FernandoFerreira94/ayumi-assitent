# Site com mascotes 3D: plano de implementação

> **Para quem executa:** SUB-SKILL OBRIGATÓRIA: superpowers:executing-plans, tarefa por tarefa, em Sonnet. Leia este README e só a `tarefa-N.md` da vez. Sem segundo revisor (economia): quem executa faz a própria checagem ao fim de cada tarefa, com `pnpm typecheck`, `pnpm lint`, os testes e o `site:conferir`.

**Objetivo:** levar os mascotes e as cenas 3D da prancha ao site, com nove páginas novas, sem retirar nada do que existe.

**Arquitetura:** o site continua HTML estático servido pelo Caddy. Um script lê o conteúdo e grava os HTML no repositório, como `scripts/site-planos.mjs` já faz com os preços. O 3D é um arquivo único gerado por esbuild e carregado sob demanda.

**Tecnologia:** HTML/CSS/JS puro, three 0.188.0 e esbuild 0.28.2 (só em `devDependencies`), Vitest, Playwright.

**Desenho:** `docs/superpowers/specs/2026-12-22-site-mascotes-3d-design.md`

**Fonte:** `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\fonte-site-3d\` (código) e `..\prancha-site-conteudo-3d.html` (como deve ficar). Em dúvida de aparência, a prancha vale.

## Regras gerais

- Nenhuma seção, âncora, link, texto ou animação atual de `index.html` e `barbearia.html` sai ou muda de ordem.
- Mascote sem bolha em volta. Mascote e cadeira nunca dão volta completa; o movimento é `hop`.
- `three` e `esbuild` são dependências novas, só de desenvolvimento: o Fernando autoriza ao aprovar este plano.
- Texto em pt-BR, neutro, sem citar o Fernando. O nome é "Bubbly".
- A CSP do `Caddyfile` não muda: nada de CDN, worker, `eval` ou `blob:`.
- Preço do Bubbly só em `plans.json`; as páginas novas não o escrevem (valores dos exemplos de agenda são permitidos).
- Um só `<h1>` por página. Um só selo da Google Play, no rodapé.
- `prefers-reduced-motion`: tudo parado, visível e completo.
- Worktree próprio: `git worktree add ..\ayumi-site-3d -b claude/site-3d origin/main`. PR em rascunho; juntar só com OK do Fernando.
- Mudou arquivo em `css/` ou `js/`: suba o `?v=` nas páginas que o usam (cache de 7 dias).

## Mapa de arquivos

| Arquivo | Papel |
|---|---|
| `site/src/3d/{m3d,scenes3d,entry}.js` | motor e cenas (fonte) |
| `site/src/mascotes.json`, `site/src/temas.json` | SVG e cores, gerados do app |
| `site/src/conteudo.mjs` | textos das páginas |
| `site/src/modelo.mjs` | funções que montam o HTML |
| `scripts/site-3d.mjs` | gera `site/public/js/m3.js` |
| `scripts/site-paginas.mjs` | gera páginas, menu e sitemap |
| `scripts/site-conferir.mjs` | abre o site no navegador e confere |
| `site/public/js/lugar3d.js` | baixa o 3D na hora certa |
| `site/public/js/paginas.js`, `css/paginas.css` | movimento e estilo das seções novas |
| `site/public/js/menu.js`, `css/menu.css` | menu |

`site/src` não vai ao ar: o `Dockerfile` copia só `public`.

## Tarefas

| # | Entrega | PR |
|---|---|---|
| [1](tarefa-1.md) | Motor 3D no repositório, carregado sob demanda | 1 |
| [2](tarefa-2.md) | Cores e mascotes desenhados vindos do app | 1 |
| [3](tarefa-3.md) | Gerador e página `/unhas`, legível sem JavaScript | 1 |
| [4](tarefa-4.md) | Movimento da página | 1 |
| [5](tarefa-5.md) | As outras oito páginas, textos conferidos com o app | 1 |
| [6](tarefa-6.md) | Menu e troca de página | 1 |
| [7](tarefa-7.md) | Seções novas no início | 2 |
| [8](tarefa-8.md) | Seções novas na barbearia | 2 |
| [9](tarefa-9.md) | Fluidez, acessibilidade, celular real e documentação | 2 |

O PR 1 publica as páginas novas e o menu. O PR 2 mexe no corpo das duas páginas que já recebem visita. O Fernando testa em celular de verdade antes de cada um ser juntado.

## Onde pode falhar com uma pessoa de verdade

1. Celular sem WebGL ou que perde o contexto gráfico: volta ao mascote desenhado (Tarefa 1).
2. JavaScript bloqueado ou `m3.js` fora do ar: texto e mascote aparecem (Tarefas 1 e 3).
3. Voltar pelo botão do navegador: 3D vivo e menu fechado (Tarefa 6).
4. Rolagem suave do início (Lenis e trechos presos) com as seções novas: âncoras ainda param no lugar certo (Tarefa 7).
5. Tela de 320 px ou texto a 200%: nada cortado nem rolagem lateral (Tarefa 9).
