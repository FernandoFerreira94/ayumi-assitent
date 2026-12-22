# Mensagens ao cliente, uma folha para cada assunto: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task, sem a etapa de revisor no final. Steps use checkbox (`- [ ]`) syntax for tracking.

**NÃO EXECUTAR antes da aprovação do Fernando.** Execução em Sonnet, sem segundo revisor: quem executa faz a própria checagem (typecheck, lint e testes).

**Goal:** deixar cada folha de mensagem com um assunto só e pôr os dados (Nome, Serviço, Dia...) numa barra acima do teclado.

**Architecture:** a ordem e os grupos continuam vindo de `center.ts`, agora com Respostas dentro de Lembretes. O editor sai de `MessagesCenter.tsx` (1.059 linhas) para três arquivos: campo de texto com a barra, editor de mensagem e editor de respostas. As server actions não mudam nas Tarefas 1 a 5.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, vaul, Vitest, Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-16-mensagens-cliente-uma-folha-design.md`

## Global Constraints

- Ler `AGENTS.md` e `docs/modulos/lembretes.md` antes. Worktree `..\ayumi-mensagens-folha`, branch `claude/mensagens-folha`, a partir de `origin/main`.
- Um PR rascunho. Merge só com OK do Fernando (merge na `main` publica sozinho).
- Nenhuma dependência, migration ou coluna nova. Interface em pt-BR. Toque mínimo de 44 px. Campo de texto com fonte de 16 px ou mais. Cor só por token.
- Teclado: só `KeyboardWatcher` e `globals.css` cuidam da altura. Não criar listener de `visualViewport` nem hook de teclado.
- Ícones só de `components/ui/Icon.tsx` (`plus` e `eye` já existem).
- Verificação: `pnpm typecheck && pnpm lint && pnpm test` e os specs `mensagens`, `largura` e `primeiro-acesso`. `.env.local` aponta para produção: definir `DATABASE_URL` no processo, com banco local de nome terminado em `_test`.

## Review Focus

1. Tocar em Salvar com o teclado aberto: salva no primeiro toque, sem a barra sumir antes e o botão fugir do dedo (Tarefa 2).
2. Inserir um dado com o texto perto de 600 caracteres: não insere e não corta a chave no meio (Tarefa 1).
3. Inserir com um trecho selecionado: troca o trecho e deixa o cursor depois da chave (Tarefa 1).
4. Conta com horas fora dos atalhos, como 36: abre em "Outro" com 36 e salvar não muda o valor (Tarefa 3).
5. Editar uma mensagem desligada: salvar o texto não a liga (Tarefa 3).

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/features/reminders/template-insert.ts` (novo) | puro: dados por mensagem e inserção no cursor |
| `src/features/reminders/TemplateField.tsx` (novo) | texto, barra acima do teclado e "Inserir dado" |
| `src/features/reminders/MessageEditor.tsx` (novo) | folha de uma mensagem |
| `src/features/reminders/RepliesEditor.tsx` (novo) | folha das respostas |
| `src/features/reminders/MessagesCenter.tsx` | lista, folhas, confirmação e computador |
| `src/features/reminders/center.ts`, `preview.ts` | ordem, nomes e conversa do celular |

---

### Task 1: Dados e inserção no cursor

**Files:** Create `src/features/reminders/template-insert.ts`; Test `tests/unit/template-insert.test.ts`

**Interfaces — Produces:**
- `type TemplateVar = { token: string; label: string; hint: string }`
- `varsFor(key: MessageKey): TemplateVar[]`
- `insertToken(text: string, start: number, end: number, token: string): { text: string; caret: number } | null` (`null` = passaria de `TEMPLATE_MAX`)

- [ ] **Step 1: teste que falha**

```ts
const labels = (k: MessageKey) => varsFor(k).map((v) => v.label);
it("dados na ordem da prancha", () => {
  expect(labels("first")).toEqual(["Nome", "Serviço", "Dia", "Hora", "Valor", "Local", "Endereço", "Mapa", "Profissional"]);
  expect(labels("deposit").slice(3, 6)).toEqual(["Hora", "Sinal", "Valor"]);
  expect(labels("replies")).toEqual(["Nome", "Dia", "Hora", "Local"]);
  expect(varsFor("first").find((v) => v.label === "Local")?.token).toBe("{estabelecimento}");
});
it("insere no cursor e troca a seleção", () => {
  expect(insertToken("Oi !", 3, 3, "{nome}")).toEqual({ text: "Oi {nome}!", caret: 9 });
  expect(insertToken("Oi Maria!", 3, 8, "{nome}")).toEqual({ text: "Oi {nome}!", caret: 9 });
});
it("não passa do limite", () => {
  expect(insertToken("a".repeat(TEMPLATE_MAX - 2), 0, 0, "{nome}")).toBeNull();
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/template-insert.test.ts`. Esperado: FAIL, módulo não existe.
- [ ] **Step 3:** implementar. As `hint` são os textos atuais de `CHIPS` e `DEPOSIT_CHIPS` em `MessagesCenter.tsx`.
- [ ] **Step 4:** mesmo comando. Esperado: PASS.
- [ ] **Step 5:** commit `feat(mensagens): dados do texto e inserção no cursor`.

### Task 2: Campo de texto com a barra acima do teclado

**Files:** Create `src/features/reminders/TemplateField.tsx`; Test `tests/unit/template-field.test.tsx`

**Interfaces**
- Consumes: `TemplateVar`, `insertToken`.
- Produces: `useTemplateField({ value, onChange, vars }): { ref, writing, insert, startInsert, fieldProps }` e os componentes `TemplateField` (rótulo e textarea), `InsertBar` (barra) e `keepFocus` (`onMouseDown` com `preventDefault`, usado na barra e no Salvar). `writing` é verdadeiro enquanto a textarea tem foco.

- [ ] **Step 1: testes que falham** (Testing Library, montando campo, barra e um botão Salvar):
  - `"a barra só aparece com o texto em foco"`: sem foco, `queryByRole("toolbar", { name: "Inserir dado" })` é nulo; com foco, existe.
  - `"tocar em Nome insere no cursor e mantém o foco"`: valor `"Oi !"`, cursor em 3, clique em "Inserir nome do cliente"; valor `"Oi {nome}!"`, `document.activeElement` é a textarea, `selectionStart` é 9.
  - `"Salvar não tira o foco antes do clique"`: `fireEvent.mouseDown(salvar)` devolve `false` (evento cancelado).
  - `"Inserir dado põe o cursor no fim"`: sem foco antes, `startInsert()` foca a textarea com o cursor em `value.length`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/template-field.test.tsx`. Esperado: FAIL.
- [ ] **Step 3: implementar**, com estas decisões:
  - Barra: `role="toolbar"`, `aria-label="Inserir dado"`, `data-vaul-no-drag`, uma linha com `overflow-x-auto` e `touch-pan-x`. Sem isso o vaul trava a rolagem lateral. Botões de 44 px, `bg-soft text-primary-text`, visível "Nome" e `aria-label` "Inserir nome do cliente".
  - A barra fica fora da área que rola, como último filho `shrink-0` da folha. O `KeyboardWatcher` já sobe a folha, então ela encosta no teclado sem código de posição.
  - Cancelar só `mousedown`, nunca `touchstart` ou `pointerdown`, para a barra continuar rolando com o dedo.
  - `startInsert` chama `focus()` direto no clique, sem `setTimeout`, senão o iPhone não abre o teclado.
  - Textarea com `text-base`, 4 linhas no celular e 8 no computador, `maxLength={TEMPLATE_MAX}`.
- [ ] **Step 4:** mesmo comando. Esperado: PASS.
- [ ] **Step 5:** commit `feat(mensagens): barra de dados acima do teclado`.

### Task 3: Folha de uma mensagem

**Files:** Create `src/features/reminders/MessageEditor.tsx`; Modify `MessagesCenter.tsx`, `center.ts`, `preview.ts`; Test `tests/unit/message-editor.test.tsx`, `tests/unit/messages-phone.test.ts`

**Interfaces**
- Consumes: Task 2 e `saveMessage(key, fd)` sem mudança.
- Produces: `MessageEditor({ k, s, salon, panel, confirmed, onDraft, onClose, onSaved })`, com `k: Exclude<MessageKey, "replies" | "second">` e os outros tipos iguais aos de `EditorForm`; `MESSAGE_ABOUT: Record<MessageKey, string>` em `center.ts`.

`MESSAGE_ABOUT`: booking "Confirma que o horário foi marcado"; first "Lembra o cliente do horário"; second "Igual ao 1º aviso, mais perto do horário"; deposit "Lembra do sinal que falta"; reschedule "Avisa o novo dia e horário"; cancel "Avisa que o horário foi cancelado"; replies "Quando ele responde ao aviso".

- [ ] **Step 1: testes que falham**, com `saveMessage` em mock:
  - `"1º aviso: sem switch e sem respostas"`: nenhum `switch`, nenhum texto "Quando o cliente responde".
  - `"36 h abre em Outro"`: rádio "Outro" marcado, campo "Horas antes" com 36; Salvar envia `hours=36`.
  - `"atalho troca as horas"`: clique em "48 h", Salvar envia `hours=48`.
  - `"mensagem desligada continua desligada"`: `first: false`, Salvar envia `on=""`, e a folha mostra "Desativada: o cliente não recebe. Ligue na lista."
  - `"Voltar ao texto original só com texto mudado"`: ausente com o padrão, presente depois de digitar.
  - `"Ver como chega"`: a prévia aparece só depois do toque, com `aria-expanded="true"`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/message-editor.test.tsx`. Esperado: FAIL.
- [ ] **Step 3:** criar `MessageEditor` a partir de `EditorForm`. Ordem: Quanto tempo antes (só `first`), Mensagem, linha com "Inserir dado" e "Ver como chega", avisos, Salvar. Manter o aviso de `repeatsDayWord`, os textos de erro, a parte automática com cadeado e "Não confirmou / Já confirmou" dentro da prévia. Computador: sem "Ver como chega", "Inserir dado" abre os botões embaixo do texto, e os botões finais são "Desfazer" e "Salvar".
- [ ] **Step 4:** em `SheetShell`, botão Fechar de 44 px visível também no celular. O botão "Fechar" do rodapé sai.
- [ ] **Step 5:** ligar o `MessageEditor` em `MessagesCenter` (folha e painel) e tirar do `EditorForm` o que ele assumiu. Até a Tarefa 4, o `EditorForm` fica só com `replies`. Remover `reply` de `MessageDraft` e o ramo `live?.reply` de `phoneConversation`.
- [ ] **Step 6:** `pnpm vitest run tests/unit/message-editor.test.tsx tests/unit/messages-phone.test.ts && pnpm typecheck`. Esperado: PASS.
- [ ] **Step 7:** commit `feat(mensagens): folha só com quando sai e o texto`.

### Task 4: Respostas do cliente com linha e folha próprias

**Files:** Create `src/features/reminders/RepliesEditor.tsx`; Modify `center.ts`, `MessagesCenter.tsx`, `MessagesHowItWorks.tsx`; Test `tests/unit/replies-editor.test.tsx`, `tests/unit/whatsapp-warning.test.ts`

**Interfaces**
- Consumes: Task 2, `saveMessage("replies", fd)` e o `toggle` de `MessagesCenter`.
- Produces: `RepliesEditor({ s, salon, panel, onToggle, onDraft, onClose, onSaved })`, com `onToggle: (on: boolean) => void`.

- [ ] **Step 1: testes que falham**
  - Em `whatsapp-warning.test.ts`: os grupos passam a ser `["Ao agendar", "Lembretes", "Mudanças no horário"]`, e `g[1]` passa a `{ on: 3, total: 4, edited: false }`.
  - `"três linhas e nenhum campo de texto"`: botões "Editar Confirmado", "Editar Reagendar", "Editar Cancelar" e nenhum `textbox`.
  - `"editar uma resposta envia as três"`: mudar Cancelar e salvar envia `on=1`, `cancel` novo e `confirm`/`reschedule` com o texto atual. Campo ausente viraria texto padrão e apagaria o que a pessoa escreveu.
  - `"Responder sozinho vale na hora"`: clicar no switch chama `onToggle(false)` e não chama `saveMessage`.
- [ ] **Step 2:** rodar os dois arquivos. Esperado: FAIL.
- [ ] **Step 3: `center.ts`:** Lembretes com `keys: ["first", "second", "replies", "deposit"]`, grupo "Respostas do cliente" removido, `MESSAGE_NAME.replies = "Respostas do cliente"`.
- [ ] **Step 4:** criar `RepliesEditor`. Tocar numa linha troca o conteúdo na mesma folha, sem abrir folha sobre folha. Salvar volta para as três linhas. No computador, `onDraft` informa a aba para o celular ao lado. Desligado, mostra `OFF_CONSEQUENCE.replies`.
- [ ] **Step 5:** em `MessagesCenter`, remover `SHOWN_GROUPS`, `EditorForm`, `TemplateArea` e as constantes de chips. Em `MessagesHowItWorks`, "a resposta da aba correspondente" vira "a resposta daquele número".
- [ ] **Step 6:** `pnpm test && pnpm typecheck`. Esperado: PASS.
- [ ] **Step 7:** commit `feat(mensagens): respostas do cliente em folha própria`.

### Task 5: Lista leve, primeiro acesso e prova nas telas

**Files:** Modify `MessagesCenter.tsx`, `tests/e2e/mensagens.spec.ts`, `tests/e2e/largura.spec.ts`, `tests/e2e/primeiro-acesso.spec.ts`, `docs/modulos/lembretes.md`, `docs/modulos/bolha.md`

- [ ] **Step 1: ajustar os e2e**
  - `mensagens.spec.ts`: "Desativada" vira "O cliente não recebe" na região "Mudanças no horário"; saem as checagens de "1 de 2 ativas" e "Editada". Os botões de Lembretes com nome "Editar ..." são, na ordem, 1º aviso, Respostas do cliente e Sinal pendente. O texto agora é o `textbox` "Mensagem", e a prévia abre por "Ver como chega". O teste das abas vira: abrir "Editar Respostas do cliente", "Editar Cancelar", salvar, recarregar e conferir o texto.
  - Novo teste: no 1º aviso, com o valor `"Oi !"` e o cursor depois de `"Oi "`, tocar em "Inserir nome do cliente", ver `"Oi {nome}!"` com a textarea em foco, tocar em Salvar uma vez e ver a folha fechar.
  - `largura.spec.ts`: as respostas passam a ser testadas em "Editar Respostas do cliente", com o celular mostrando "2" e o texto em edição.
  - `primeiro-acesso.spec.ts`: "Assim o cliente recebe o lembrete" tem contagem 0, e a primeira região da lista é "Ao agendar".
- [ ] **Step 2:** rodar os três specs. Esperado: FAIL nos pontos acima.
- [ ] **Step 3:** aplicar a lista do spec em `Row` e nos grupos; remover a prévia e a ordenação do modo `compact`. Avisos ao ligar e desligar: `${MESSAGE_NAME[key]}: ativado` e `${MESSAGE_NAME[key]}: desativado`.
- [ ] **Step 4:** `pnpm typecheck && pnpm lint && pnpm test` e os três specs. Esperado: PASS.
- [ ] **Step 5: conferir com teclado de verdade** no emulador Android e tirar prints: barra encostada no teclado, rolagem lateral, Salvar no primeiro toque. O iPhone não dá para testar neste computador: pedir ao Fernando para conferir no aparelho e dizer isso no PR.
- [ ] **Step 6:** prints em 393, 1024 e 1440 px ao lado da prancha, `webcode-design-review`, fichas dos módulos, `graphify update .`.
- [ ] **Step 7:** commit `feat(mensagens): lista na ordem agendamento, lembretes e mudanças` e PR rascunho.

### Task 6 (só com OK do Fernando): 2º aviso igual ao 1º de verdade

**Files:** Modify `src/features/reminders/actions.ts`, `MessageEditor.tsx`; Test `tests/db/message-first-second.test.ts`

- [ ] **Step 1: teste que falha**, no molde de autenticação e tenant dos testes de action em `tests/db`: conta com `secondTemplate: "Antigo"`; `saveMessage("first", { on: "1", hours: "24", template: "Oi {nome}!" })` deixa `reminderTemplate` e `secondTemplate` iguais a `"Oi {nome}!"`. Voltar ao texto padrão deixa os dois `null`.
- [ ] **Step 2:** rodar o arquivo. Esperado: FAIL, `secondTemplate` segue "Antigo".
- [ ] **Step 3:** no ramo `first` de `saveMessage`, o patch ganha `secondTemplate: body` (os dois padrões são o mesmo texto). O `nextSettings` do editor faz o mesmo.
- [ ] **Step 4:** rodar de novo. Esperado: PASS.
- [ ] **Step 5:** commit separado `fix(mensagens): 2º aviso segue o texto do 1º`.
