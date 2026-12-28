# Segurar um botão explica a ação: plano

> **For agentic workers:** use superpowers:executing-plans. Steps use checkbox (`- [ ]`).

**Goal:** segurar 0,5 s qualquer botão de ação do app abre um diálogo que explica a ação, sem executá-la.
**Architecture:** um componente no layout `(app)` ouve o ponteiro no documento, acha o botão e procura a explicação num catálogo por `data-ajuda` ou pelo nome do botão. As telas não mudam, salvo o `data-ajuda` nos nomes ambíguos.
**Tech Stack:** React 19, `<dialog>` nativo com `.notif-dialog`, `haptic("light")`. Sem dependência nova.
**Spec:** `docs/superpowers/specs/2026-12-28-ajuda-ao-segurar-design.md`

## Global Constraints

- Espera 500 ms; tolerância 10 px. Textos curtos, neutros ("o cliente", "estabelecimento"), sem travessão.
- Cada texto é conferido no código da ação: não prometer aviso ao cliente nem desfazer sem ver.
- Nunca abre em: `.segurar-excluir`, `.ag-ev`, `role` tab/switch/radio/option/checkbox, `data-ajuda=""`.

## Review Focus

- Soltar o dedo depois de abrir: não executa a ação, não envia formulário, não fecha o diálogo (Tarefa 1).
- Folha aberta por baixo: Esc, Entendi e toque fora fecham só o diálogo (Tarefa 1 e e2e na 3).
- Rolar com o dedo sobre um botão: não abre (Tarefa 1).
- Depois de fechar, o próximo toque funciona na primeira vez (Tarefa 1).
- Segundo dedo na tela (pinça): cancela (Tarefa 1).

### Tarefa 1: ouvinte e diálogo

**Files:** criar `src/features/ajuda-acoes/achar.ts`, `src/features/ajuda-acoes/AjudaAoSegurar.tsx`; mudar `src/app/(app)/layout.tsx`, `src/app/globals.css`; teste `tests/unit/ajuda-ao-segurar.test.tsx`.
**Produces:** `type Ajuda = { id: string; titulo: string; texto: string; rotulos?: readonly string[] }`; `normaliza(s: string): string`; `acharAjuda(alvo: Element): Ajuda | null`; `<AjudaAoSegurar />`. Em `rotulos`, `*` no fim = começa com.

- [ ] Testes: 499 ms não abre, 500 abre; clique depois de abrir não chega ao botão e o seguinte chega; mover 11 px, `pointercancel` e segundo ponteiro cancelam; `.segurar-excluir`, `role=switch` e `data-ajuda=""` não abrem; `data-ajuda` vale mais que o nome; Shift+F10 abre; Esc fecha só o diálogo; `pointerdown` no diálogo não chega ao `document`.
- [ ] Implementar. O diálogo é um portal no `body` montado só ao abrir (folha modal marca o resto como escondido). CSS: sem menu de toque longo nem seleção de texto em botões.
- [ ] Rodar o teste; commit.

### Tarefa 2: catálogo e garantia

**Files:** criar `src/features/ajuda-acoes/catalogo/*.ts` (por assunto) e `sem-ajuda.ts`; `data-ajuda` nos botões ambíguos; teste `tests/unit/ajuda-catalogo.test.ts`.
**Consumes:** `Ajuda`, `normaliza`. **Produces:** `AJUDAS: readonly Ajuda[]`, `SEM_AJUDA: readonly string[]`.

- [ ] Teste: ids e nomes únicos; texto de até 240 letras; todo `data-ajuda` do código existe; todo nome escrito em botão das telas do app (lido com o TypeScript) está no catálogo ou em `SEM_AJUDA`; nada sobra no catálogo sem botão.
- [ ] Escrever os textos lendo cada ação; marcar os ambíguos; commit.

### Tarefa 3: no app de verdade

**Files:** `tests/e2e/ajuda-ao-segurar.spec.ts`; `docs/regras-ui.md`, `docs/modulos/marca-ui.md`, guia do suporte.

- [ ] e2e: na folha de um horário, segurar Faltou abre a explicação, fechar mantém a folha e o horário não muda; toque curto continua abrindo a conferência. Prints no celular e no computador, nos dois temas.
- [ ] Docs, `graphify update .`, typecheck, lint e testes completos; PR rascunho.
