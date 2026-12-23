# Guia por tela da IA de suporte Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a IA de suporte explica qualquer tela ou função que está no ar, com passo a passo e link direto.

**Architecture:** fichas tipadas em `src/features/suporte-ia/guia/`, uma por função. O índice entra no prompt em cache e a ferramenta `abrir_ficha` devolve a ficha pelo id. Testes de cobertura ligam as fichas às telas e ao `CATALOG` da busca.

**Tech Stack:** TypeScript, Next.js, vitest, Anthropic SDK (já no projeto). Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-22-suporte-guia-por-tela-design.md`

## Global Constraints

- Execução em Sonnet. Partir da `main` já com o PR 492 (`links.ts`, `withLinks`).
- Sem migration. `support_articles` fica no banco, sem uso.
- Texto: pt-BR simples, nomes de botão iguais aos da tela, no máximo 7 passos.
- Proibido no texto: `R$`, nome de pessoa, "Bolha", nome de tabela, job, fornecedor interno (Evolution, Railway, Anthropic) e segredo.
- Só o que está no ar. Conferir na tela (código do componente) antes de escrever; `docs/modulos` é ponto de partida, não prova.
- `docs/modulos/bolha.md` tem limite de 28 KB (`docs-tamanho.test.ts`).

## Review Focus

- Id que não existe no índice: a ferramenta devolve `ficha_inexistente` e a conversa continua (Task 1).
- Profissional pede algo do dono: recebe `so_dono`, sem o texto da ficha (Task 1).
- Pessoa com dois assuntos na mesma mensagem: abre até 2 fichas numa chamada (Task 1).
- Link da ficha com aba ou âncora (`/pagamentos?aba=configurar`): `withLinks` não troca pelo do site (Task 1).
- Pessoa pergunta algo que a Bubbly não faz: a ficha `o-que-nao-faz` responde, sem prometer (Task 4 e bateria da Task 5).

---

### Task 1: Formato, ferramenta e índice

**Files:**
- Create: `src/features/suporte-ia/guia/tipos.ts`, `src/features/suporte-ia/guia/index.ts`, `src/features/suporte-ia/guia/comecar.ts`
- Modify: `src/features/suporte-ia/tools.ts`, `agent.ts`, `links.ts`, `store.ts`
- Test: `tests/unit/suporte-ia-guia.test.ts`, `suporte-ia-tools.test.ts`, `suporte-ia-agent.test.ts`, `suporte-ia-links.test.ts`

**Interfaces:**
- Produces:

```ts
// tipos.ts
export type Ficha = {
  id: string;                       // kebab-case, único
  titulo: string;                   // até 60 caracteres
  resumo: string;                   // até 110 caracteres, vai no índice
  quem: "todos" | "dono";
  plano: "todos" | "empresa" | "agenda-automatica";
  link?: `/${string}`;              // rota do app, com ?aba ou #ancora
  telas: readonly string[];         // rotas cobertas, ex.: "/vagas"
  busca: readonly string[];         // ids do CATALOG cobertos
  passos: readonly string[];        // até 7
  duvidas?: readonly { p: string; r: string }[]; // até 6
  naoFaz?: string;
  fonte: string;                    // caminho em docs/modulos
};
// index.ts
export const GUIA: readonly Ficha[];
export function indiceGuia(): string; // "- id: titulo. resumo", com "(dono)" e "(plano Empresa)" quando couber
export type FichaAberta = Omit<Ficha, "telas" | "busca" | "fonte" | "link"> & { link?: string }; // link com https
export type AbrirResultado = { ok: true; data: FichaAberta[] } | { ok: false; data: "ficha_inexistente" | "so_dono" };
export function abrirFichas(ids: readonly string[], quem: "owner" | "staff" | "unknown"): AbrirResultado;
```

- Ferramenta do modelo: `abrir_ficha` com `{ ids: string[] }` (1 ou 2). `ToolName` troca `buscar_ajuda` por `abrir_ficha`; `ToolDeps.search` sai.

- [ ] **Step 1: Testes que falham** em `suporte-ia-guia.test.ts`

```ts
it("abre pelo id, com link completo", () => {
  const r = abrirFichas(["criar-conta"], "unknown");
  expect(r.ok && r.data[0].link).toBe("https://app.bubbly.app.br/login");
});
it("id que não existe", () => expect(abrirFichas(["xyz"], "owner")).toEqual({ ok: false, data: "ficha_inexistente" }));
it("abre no máximo 2 e ignora id repetido", () => {
  const r = abrirFichas(["criar-conta", "criar-conta", "instalar-app", "login-senha"], "owner");
  expect(r.ok && r.data.map((f) => f.id)).toEqual(["criar-conta", "instalar-app"]);
});
it("índice tem uma linha por ficha", () => expect(indiceGuia().split("\n")).toHaveLength(GUIA.length));
```

Em `suporte-ia-tools.test.ts`: `abrir_ficha` funciona sem conta; `{ ids: [] }` e `{}` devolvem `ficha_inexistente`; `abrir_ficha` é a única ferramenta com parâmetro. O teste de `so_dono` usa a ficha `conectar-whatsapp` e entra na Task 3. Em `suporte-ia-links.test.ts`: `https://app.bubbly.app.br/login` continua permitido e `https://app.bubbly.app.br/nao-existe` vira o do site.

- [ ] **Step 2:** `npx vitest run tests/unit/suporte-ia` → FAIL (módulo não existe).
- [ ] **Step 3: Implementar** tipos, `index.ts` e as fichas de `comecar.ts` (`criar-conta`, `login-senha`, `instalar-app`), migrando o texto de `RULES` e dos artigos `login-senha` e `instalar-app`. Dois ids válidos com um proibido: devolve só os permitidos; todos proibidos: `so_dono`.
- [ ] **Step 4:** em `links.ts`, `ALLOWED` passa a incluir o link de cada ficha. `guia/index.ts` não importa `links.ts` (evita ciclo): mover `APP_URL` para `guia/tipos.ts` e importar dali.
- [ ] **Step 5:** em `agent.ts`, `RULES` ganha a seção "Guia" com `indiceGuia()`; a regra de `buscar_ajuda` vira: "Para explicar como fazer algo, abra a ficha do índice e use só o que ela disser, com o link dela. Sem ficha do assunto: handoff nao_sei." `PROMPT_VERSION = "suporte-v5"`. Tirar "Como criar a conta" de `RULES`, porque agora é ficha. Trocar `buscar_ajuda` nos testes do agente.
- [ ] **Step 6:** `npx vitest run tests/unit/suporte-ia && npx tsc --noEmit` → PASS.
- [ ] **Step 7:** commit `Suporte: guia por ficha no lugar da busca por palavra`.

### Task 2: Testes de cobertura e de texto

**Files:**
- Create: `tests/unit/suporte-ia-guia-cobertura.test.ts`
- Create: `src/features/suporte-ia/guia/sem-ficha.ts`

**Interfaces:**
- Produces: `export const SEM_FICHA: Readonly<Record<string, string>>` (rota ou id do `CATALOG` → motivo).

- [ ] **Step 1: Escrever os testes**, com estas verificações:
  - toda pasta com `page.tsx` em `src/app/(app)` está em `telas` de alguma ficha ou em `SEM_FICHA`;
  - todo id de `CATALOG` está em `busca` de alguma ficha ou em `SEM_FICHA`;
  - `link` sem `?` e `#` aponta para `page.tsx` existente em `src/app/(app)` ou `src/app`;
  - ids únicos; `titulo` ≤ 60; `resumo` ≤ 110; `passos` ≤ 7; `duvidas` ≤ 6; ficha inteira ≤ 2.500 caracteres;
  - `indiceGuia()` ≤ 8.000 caracteres;
  - nenhum texto casa com `/R\$|\bbolha\b|fernando|evolution|railway|anthropic|supabase/i`;
  - `fonte` existe no disco;
  - `SEM_FICHA` não lista algo que já tem ficha, e o motivo não é vazio.
- [ ] **Step 2:** preencher `SEM_FICHA` com tudo que ainda falta, motivo `"pendente"`. As Tasks 3 e 4 esvaziam a lista.
- [ ] **Step 3:** `npx vitest run tests/unit/suporte-ia-guia-cobertura.test.ts` → PASS. Apagar uma linha de `SEM_FICHA` → FAIL citando a rota; desfazer.
- [ ] **Step 4:** commit `Suporte: teste acusa tela sem ficha no guia`.

### Task 3: Fichas do dia a dia

**Files:**
- Create em `src/features/suporte-ia/guia/`: `agenda.ts`, `clientes.ts`, `servicos.ts`, `whatsapp.ts`, `online.ts`
- Modify: `guia/index.ts`, `guia/sem-ficha.ts`
- Test: `tests/unit/suporte-ia-guia.test.ts`

Fichas (id → fonte em `docs/modulos`):

| Arquivo | Fichas |
| --- | --- |
| `agenda.ts` | `painel` → agenda/paineis.md; `marcar-horario` → agenda/agendar.md; `remarcar-cancelar`, `confirmar-concluir-falta`, `pendencias` → agenda/cartao-e-status.md; `bloquear-horario`, `calendario`, `lista-agendamentos` → agenda.md; `horario-fixo` → carteira/horario-fixo.md; `vagas-divulgar`, `lista-de-espera`, `expediente` → vagas.md |
| `clientes.ts` | `cadastrar-importar-clientes` → clientes/cadastro.md; `historico-e-retorno` → clientes/historico-e-retorno.md; `aniversario` → clientes/aniversario.md |
| `servicos.ts` | `cadastrar-servicos` → servicos.md; `produtos-estoque` → produtos.md |
| `whatsapp.ts` | `conectar-whatsapp`, `whatsapp-desconectou` → whatsapp.md; `lembretes` → lembretes.md; `textos-das-mensagens` → lembretes/textos.md; `respostas-da-cliente` → whatsapp/respostas-da-cliente.md; `agenda-automatica` → bolha.md |
| `online.ts` | `link-de-agendamento` → agendamento-online.md; `confirmar-pedidos-online` → agendamento-online/confirmar-e-aprovar.md; `pagar-adiantado-online` → agendamento-online/pagar-adiantado.md |

- [ ] **Step 1:** teste que falha: `abrirFichas(["conectar-whatsapp"], "staff")` → `{ ok: false, data: "so_dono" }`; `abrirFichas(["conectar-whatsapp"], "unknown").ok` → `true`.
- [ ] **Step 2:** escrever as fichas. Para cada uma: ler a fonte, abrir o componente da tela, conferir nomes de botão e caminho, e só então escrever. O que não for confirmado no código fica de fora.
- [ ] **Step 3:** tirar de `SEM_FICHA` o que foi coberto.
- [ ] **Step 4:** `npx vitest run tests/unit/suporte-ia` → PASS. Commit `Suporte: fichas de agenda, clientes, serviços, WhatsApp e link online`.

### Task 4: Fichas de dinheiro, equipe, ajustes e a Bubbly

**Files:**
- Create em `src/features/suporte-ia/guia/`: `dinheiro.ts`, `equipe.ts`, `ajustes.ts`, `bubbly.ts`
- Modify: `guia/index.ts`, `guia/sem-ficha.ts`, `guia/comecar.ts`

| Arquivo | Fichas |
| --- | --- |
| `dinheiro.ts` | `financeiro` → financeiro.md; `sinal` → carteira/sinal.md; `receber-pagamentos` → carteira/recebimento.md; `pacotes` → carteira/pacotes.md; `pacote-por-link` → carteira/pacote-por-link.md; `promocoes` → carteira/promocoes.md; `credito-e-cancelamento` → carteira/cancelamento-credito.md |
| `equipe.ts` | `adicionar-profissional` → equipe/convite-e-acesso.md; `permissoes` → equipe/permissoes.md; `comissao` → equipe/comissao-e-recebimento.md; `gestao-da-equipe`, `meus-numeros` → gestao.md; `fechamento-da-equipe` → fechamento.md; `recursos-da-equipe` → equipe/recursos-e-telas.md |
| `ajustes.ts` | `perfil-do-estabelecimento` → perfil-ajustes.md; `google-agenda` → google.md; `calendario-iphone` → calendario-iphone.md; `notificacoes` → avisos-push.md; `widget-android` → widget.md; `buscar-no-app` → busca.md; `ajuda-no-app` → suporte.md |
| `bubbly.ts` | `o-que-e-a-bubbly`, `o-que-nao-faz` → bolha.md; `planos`, `teste-gratis`, `meu-plano` → assinatura.md |

- [ ] **Step 1:** teste que falha: nenhum motivo em `SEM_FICHA` é `"pendente"`.
- [ ] **Step 2:** escrever as fichas, com a mesma conferência da Task 3. `/meu-caixa` e `/meus-servicos` entram na ficha que descrever a tela, ou em `SEM_FICHA` com motivo real. `planos` descreve sem valor e aponta o site. `meu-plano` diz que cancelar e reembolso são com a equipe.
- [ ] **Step 3:** `npx vitest run tests/unit/suporte-ia` → PASS. Commit `Suporte: fichas de dinheiro, equipe, ajustes e planos`.

### Task 5: Bateria, limpeza e documentação

**Files:**
- Modify: `scripts/lib/eval-suporte.ts`, `scripts/eval-suporte-ia.ts`, `tests/eval/suporte-ia-casos.json`, `tests/unit/suporte-ia-eval.test.ts`, `docs/modulos/bolha.md`, `docs/modulos/README.md`
- Delete: `src/features/suporte-ia/articles.ts`, `tests/db/suporte-ia-articles.test.ts`

**Interfaces:**
- `EvalCase["espera"]` ganha `fichas?: string[]` (pelo menos uma foi aberta). `grade` recebe `run: { output; tools; fichas: string[] }`; o script guarda os ids observando o retorno do modelo em `callModel`.

- [ ] **Step 1:** teste que falha em `suporte-ia-eval.test.ts`: esperado `fichas: ["comissao"]` e aberta `["sinal"]` → `["não abriu nenhuma de comissao"]`.
- [ ] **Step 2:** implementar; tirar `seedArticles` e `searchSeed`; trocar `buscar_ajuda` por `abrir_ficha` nos casos.
- [ ] **Step 3:** somar um caso para cada arquivo do guia, com fala de cliente e a ficha esperada, mais 3 casos: dois assuntos na mesma mensagem; "vocês emitem nota fiscal?" (abre `o-que-nao-faz`); profissional pergunta como conectar o WhatsApp (resposta manda falar com o dono).
- [ ] **Step 4:** apagar `articles.ts` e o teste de banco dele. Manter `suporte-ia-schema.test.ts`, porque a tabela continua.
- [ ] **Step 5:** documentar em `bolha.md` (dentro do limite) e pôr no `README.md` a regra "Mexeu em tela? Confira a ficha em `src/features/suporte-ia/guia/`".
- [ ] **Step 6:** `npx vitest run tests/unit && npx tsc --noEmit && npx eslint src/features/suporte-ia scripts tests/unit` → PASS.
- [ ] **Step 7:** `pnpm eval:suporte` → `APROVADA`. Sem a chave, parar e avisar: não juntar sem a bateria.
- [ ] **Step 8:** commit `Suporte: bateria usa o guia e a busca antiga sai`. Abrir PR em rascunho.
