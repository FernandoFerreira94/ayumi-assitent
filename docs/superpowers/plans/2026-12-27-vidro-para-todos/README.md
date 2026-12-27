# Liquid Glass para todos

**Objetivo:** o que hoje está no ar só para a conta WebCode (e o site em prévia `?vidro=1`) passa a valer para todos.

**Pedido (27/12):** abrir o que já foi aprovado; mudanças ainda não vistas ficam só na WebCode com chave própria; resolver as duas pendências de `docs/modulos/liquid-glass.md`.

## Caminhos considerados

1. **Mudar o padrão no código** (escolhido): `glassEnabled` vale para qualquer conta; `LIQUID_GLASS=off` continua desligando. Fica no git e nos testes.
2. `LIQUID_GLASS=all` no Railway: sem deploy, mas o site e a chave das novidades não mudam e o código continua dizendo "só admin".
3. Apagar o visual antigo: menos código, mas sem volta se algo der errado em produção.

## Decisões

- `flag.ts`: `glassForVisitors(env)` (= não é `off`), `glassEnabled(userId, env)` (logado e não `off`), `glassPreview(userId, env)` (`glassEnabled` e admin). O valor `all` deixa de existir; `admin` volta à liberação só da WebCode.
- Link (`linkGlass`) e tela de entrar (`glassOnDevice`) valem para todos; cookie e consulta do dono só no modo `admin`.
- O e2e sobe com `LIQUID_GLASS=admin`: 199 specs foram escritos para o visual antigo e várias threads mexem neles; migrar é uma tarefa à parte.
- Novidades não vistas: `useGlassPreview()` no cliente e `html[data-vidro-previa]` no CSS.
- Sem placa de vídeo: `features/glass/placa.ts` faz `getContext("webgl"|"webgl2")` devolver `null` quando `failIfMajorPerformanceCaveat` falha; o kit cai no fundo do CSS sozinho, sem editar `components/liquid-glass`. No site, `vidro-liga.js` não baixa o motor.
- Site: `PARA_TODOS = true` (`?vidro=0` ainda desliga).
- Privacidade: parágrafo sobre nota do atendimento, curtir aviso e pesquisa de opinião.

## Tarefas (TDD, um commit cada)

1. Chave: testes em `tests/unit/glass-flag.test.tsx`, depois `flag.ts`, `useGlass.ts`, `GlassSync.tsx`, layouts, `login/page.tsx`, `s/[slug]/page.tsx`, `rating.ts`.
2. Placa: `tests/unit/placa.test.ts`, depois `placa.ts`; `tests/e2e/sem-webgl2.ts` ganha `comPlaca` para os specs que precisam do motor (o CI não tem placa).
3. Site e privacidade: `tests/unit/site-vidro.test.ts`, `vidro-liga.js`, `?v=3`, `privacidade.html`.
4. E2E no visual que todos veem; fichas em `docs/modulos`.

## Cuidados na revisão

- Conta sem estúdio completo (primeiro acesso, convite) já em vidro.
- `LIQUID_GLASS=off` ainda volta tudo ao visual antigo, inclusive link e login.
- Aparelho sem placa: telas utilizáveis no fundo do CSS.
- Pesquisa de opinião passa a aparecer para todo estúdio com mais de 7 dias.
