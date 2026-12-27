# Ficha da pessoa: um assunto por folha (caminho A)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cada "Editar X" da ficha abre só o assunto X, com um Salvar, usando as peças Liquid Glass que já existem.

**Architecture:** o perfil (`TeamProfile`) já é o "resumo com uma linha por assunto". O que mistura tudo é `ProfessionalSheet`, que desenha a folha inteira e só rola até a parte pedida. Ela passa a desenhar apenas a parte de `focus`. O `save()` não muda: já grava só o que foi alterado, e `onDone` já volta ao perfil.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, vaul, Vitest + Testing Library, Playwright.

**Spec:** prancha `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prancha-acoes-equipe.html` (caminho A). Pedido de 27/12: "opção A, mas reutiliza os componentes já existentes e liquid glass".

## Global Constraints

- Sem migration, sem dependência nova, sem mudança em `actions.ts` ou permissões.
- Nenhum componente novo: `Botao`, `ChipVidro`, `CampoVidro`, `SettingsGroup`, `Switch`, `Drawer` de `ui/Gaveta`.
- Vidro atrás da chave da conta (`useGlass()`); sem a chave a tela continua como é.
- Nomes acessíveis que não mudam: "Editar Nome e cor", "Editar Horários", "Editar Papel", "Editar Vínculo", "Editar Como recebe", a lista "Cadastro", os radiogroups "Papel", "Como trabalha", "Pagar a cada", "Como recebe".
- A gerente não vê nenhum R$, vínculo nem como recebe.
- Sem rolagem lateral em 360, 390, 768 e 1280 px. Alvo de toque mínimo de 44 px.
- Banco e e2e só em Postgres local `_test`.
- Fora deste plano: Recursos, Ajustes, Mensagens e Pagamentos (planos próprios depois de aprovada a ficha).

## Review Focus

- Alterar e tocar em Cancelar: nada é gravado e reabrir mostra o salvo (Tarefa 1).
- Erro do servidor ao salvar: a folha continua no mesmo assunto, com o digitado (Tarefa 1).
- Pessoa sem login (convite pendente): "Convidar/Reenviar" abre só o acesso, sem Salvar (Tarefa 1).
- Nome de 60 caracteres e chave Pix longa em 360 px: sem rolagem lateral (Tarefa 4).
- Teclado do iPhone na folha curta: campo e Salvar visíveis (Tarefa 4, conferência no aparelho).

---

### Task 1: A folha desenha só o assunto pedido

**Files:**
- Modify: `src/features/team/ProfessionalSheet.tsx`
- Test: `tests/unit/professional-sheet.test.tsx`

**Interfaces:**
- Produces: prop `focus: EditSection` (deixa de ser opcional; `TeamList` já sempre passa). `EditSection` não muda.

| `focus` | Mostra | Rodapé |
|---|---|---|
| `name` | Nome, Cor | Cancelar · Salvar |
| `hours` | `HoursForm` (Salvar próprio; `onSaved` chama `onDone()`) | — |
| `role` | Papel (se `showRole`), `AccessSection` | Cancelar · Salvar só se `showRole`; o rodapé fica logo depois de Papel |
| `terms` | Como trabalha + campos, Planos, aviso do aluguel, "Este mês", aviso de recálculo | Cancelar · Salvar |
| `payout` | Pagar a cada, Como recebe + dados, "Cliente paga em" | Cancelar · Salvar |
| `active` | `ActiveSection` (reativar, ou desativar e repassar) | — |

- [ ] **Step 1: Testes que falham.** `sheet()` passa a receber `focus` (padrão `"terms"`); cada teste existente passa o `focus` do assunto que confere. Os dois testes de foco (linhas 247 e 254) viram os de abaixo, mais:

```tsx
it.each([
  ["name", ["Nome"], ["Como trabalha", "Como recebe"]],
  ["terms", ["Como trabalha"], ["Papel", "Como recebe"]],
  ["payout", ["Como recebe"], ["Papel", "Como trabalha"]],
] as const)("focus %s mostra só o próprio assunto", (focus, sim, nao) => {
  sheet({ focus });
  for (const n of sim) expect(screen.queryByLabelText(n) ?? screen.queryByRole("radiogroup", { name: n })).not.toBeNull();
  for (const n of nao) expect(screen.queryByRole("radiogroup", { name: n })).toBeNull();
  expect(screen.queryByRole("button", { name: /Desativar/ })).toBeNull();
});

it("active: só Desativar, sem Salvar", () => {
  sheet({ focus: "active" });
  expect(screen.getByRole("button", { name: "Desativar profissional" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
});

it("sem login: o acesso abre com o convite e sem Salvar", () => {
  sheet({ focus: "role", pro: { ...bia, access: null, userId: null, role: null, invitedUntil: "2026-12-28T12:00:00Z", inviteId: "i1" } });
  expect(screen.getByRole("region", { name: "Acesso ao app" })).toHaveTextContent("Convite pendente");
  expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
});

it("Cancelar não grava", () => {
  const onDone = vi.fn();
  sheet({ focus: "name", onDone });
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Outra" } });
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(onDone).toHaveBeenCalled();
  expect(actions.renameProfessional).not.toHaveBeenCalled();
});

it("erro do servidor mantém o assunto e o digitado", async () => {
  actions.renameProfessional.mockResolvedValueOnce({ ok: false, code: "NAME_TAKEN" } as never);
  const onDone = vi.fn();
  sheet({ focus: "name", onDone });
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.getByLabelText("Nome")).toHaveValue("Ana");
  expect(onDone).not.toHaveBeenCalled();
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/professional-sheet.test.tsx` → FAIL (a folha ainda mostra tudo).
- [ ] **Step 3:** condicionar cada `<section>` a `focus`, conforme a tabela. Remover o `useEffect` de rolagem/foco, o estado `editHours`, o botão-resumo de Horários e o `ref` `root`. A `<section id="sec-payout">` recebe "Pagar a cada" e "Cliente paga em".
- [ ] **Step 4:** mesmo comando → PASS; `pnpm vitest run tests/unit/lock-actions.test.tsx` → PASS.
- [ ] **Step 5:** `git commit -am "feat(equipe): cada Editar abre só o próprio assunto"`

### Task 2: Vidro nas escolhas, campos e rodapé

**Files:**
- Modify: `src/components/ui/ChipVidro.tsx`, `src/features/team/ProfessionalSheet.tsx`
- Test: `tests/unit/professional-sheet.test.tsx`

**Interfaces:**
- Produces: `ChipVidro({ radio?: boolean, ...atuais })`: com `radio`, o botão tem `role="radio"` e `aria-checked={on}` no lugar de `aria-pressed`.

- [ ] **Step 1: Teste que falha**

```tsx
it("com o vidro, as escolhas continuam sendo radios", () => {
  setGlass(true);
  sheet({ focus: "payout" });
  const pix = screen.getByRole("radio", { name: "Pix" });
  expect(pix).toBeChecked();
  expect(pix.className).toContain("chip-vidro");
  act(() => setGlass(false));
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/professional-sheet.test.tsx` → FAIL em `chip-vidro`.
- [ ] **Step 3:** com `glass`, os botões de "Pagar a cada" e "Como recebe" viram `ChipVidro radio motor={false}` (lista de 4: só CSS); os inputs de nome, dados do Pix, salário, aluguel e % ficam dentro de `CampoVidro`; "Cancelar" vira `Botao` com `className={`btn-glass ${quiet}`}`; o `Radio` troca a borda por `glass` quando marcado ou não (o marcado mantém `border-primary`). "Salvar" já é `Botao acao`.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5:** `git commit -am "feat(equipe): vidro nas escolhas e campos da folha"`

### Task 3: Perfil em três grupos

**Files:**
- Modify: `src/features/settings/SettingsList.tsx` (o `<ul>` ganha `aria-label={title}`), `src/features/team/TeamProfile.tsx`
- Test: `tests/unit/team-profile.test.tsx` (se o nome for outro, o teste que já renderiza `TeamProfile`)

**Interfaces:**
- Consumes: `SettingsGroup({ title, children })`.

| Grupo | Linhas |
|---|---|
| Cadastro | Nome e cor, Horários, Clientes |
| Dinheiro (só com `showTerms`) | Vínculo, Como recebe |
| Acesso (só com `showRole`) | Papel |

- [ ] **Step 1: Teste que falha:** dona com vínculo → `getByRole("list", { name: "Dinheiro" })` contém "Editar Vínculo" e "Editar Como recebe"; gerente → `queryByRole("list", { name: "Dinheiro" })` é `null`.
- [ ] **Step 2:** rodar o arquivo de teste → FAIL.
- [ ] **Step 3:** trocar o `<ul aria-label="Cadastro">` pelos três `SettingsGroup`, dentro de um `<div>` próprio; `Line` não muda. "Desativar" continua no menu "Mais", separado.
- [ ] **Step 4:** teste → PASS.
- [ ] **Step 5:** `git commit -am "feat(equipe): cadastro em grupos no perfil"`

### Task 4: Deslocamento lateral, e2e, docs e conferência

**Files:**
- Modify: `tests/e2e/equipe.spec.ts`, `docs/modulos/equipe.md`, e o arquivo apontado pela causa do deslocamento

- [ ] **Step 1: Reproduzir** (superpowers:systematic-debugging). No e2e, a 390 px e com o vidro ligado, abrir "Editar Vínculo" e exigir, no contêiner rolável da folha, `el.scrollWidth <= el.clientWidth`; repetir para "Editar Como recebe" com chave Pix de 77 caracteres. O print de 27/12 mostra o texto cortado à esquerda ("LANOS").
- [ ] **Step 2:** achar o elemento que passa da largura (suspeitos: botão de girar `Girar`, gota do `Botao`, grade de 4) e corrigir nele. Se o e2e já passar, registrar isso no PR e não mexer no CSS às cegas.
- [ ] **Step 3:** ajustar os fluxos de `equipe.spec.ts`: "Este mês" continua em "Editar Vínculo"; "Pix" agora em "Editar Como recebe" (radio com `aria-checked`).
- [ ] **Step 4:** `pnpm typecheck && pnpm lint && pnpm test` → sem erro; `pnpm test:e2e tests/e2e/equipe.spec.ts tests/e2e/fechamento.spec.ts tests/e2e/largura.spec.ts` → PASS.
- [ ] **Step 5:** prints a 390 px (vidro ligado) de cada assunto e do perfil; atualizar `docs/modulos/equipe.md` (a folha mostra um assunto por vez); `graphify update .`.
- [ ] **Step 6:** `git commit -am "fix(equipe): folha sem deslocamento lateral, e2e e ficha do módulo"` e abrir PR em rascunho.
