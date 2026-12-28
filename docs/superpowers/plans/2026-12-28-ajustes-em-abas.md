# Ajustes em abas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** trocar os blocos de `/ajustes` por três abas com linhas soltas e um cartão com o que falta.

**Architecture:** a página do servidor continua lendo `loadSettingsSummary` e passa grupos, corpos das conexões e o bloco do aparelho a um componente cliente `AjustesAbas`. A regra do que falta é função pura em `settings/pendencias.ts`. A aba vem de `useSearchParams` (sem estado próprio: o voltar do navegador acerta a aba).

**Tech Stack:** Next 16, React 19, Tailwind 4, `ui/Abas`, `ui/Cartao`, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-ajustes-em-abas-design.md`

## Global Constraints
- Abas só com `ui/Abas`/`Aba`; ícones só `ui/Icon`; toque mínimo de 44 px; sem dependência nova, sem migration.
- Ids mantidos: `#ajuste-<secao>` (linha), `#conexao-<secao>` (painel), `data-tone` no estado da conexão.
- Textos: "Falta 1 coisa", "Faltam N coisas"; botões "Conectar", "Ligar", "Resolver", "Ver".

## Review Focus
- Voltar de Expediente cai na aba Atendimento, não em Conexões.
- `?aba=` desconhecida ou de aba que a pessoa não vê cai na primeira aba.
- Profissional sem linhas de um grupo: a aba some, nada quebra.
- Notificação "verificando": não conta como falta.
- Avisos bloqueados no aparelho: botão "Ver", não "Ligar".

---

### Task 1: regra do que falta

**Files:** Create `src/features/settings/pendencias.ts`; Modify `src/features/settings/summary.tsx`, `sections.ts`; Test `tests/unit/settings-pendencias.test.ts`, `settings-summary.test.ts`, `agenda-ia-tela.test.tsx`

**Interfaces — Produces:**
- `type Pendencia = { section: SectionKey; text: string; action: "Conectar" | "Ligar" | "Resolver" | "Ver"; href?: string }` (sem `href` = conexão, abre na própria tela)
- `pendencias(lines: SettingsLine[]): Pendencia[]`
- `estadoDaLinha(l: SettingsLine): string` (um estado só: calendário ligado usa `status`; outra conexão com selo usa `badge.label`; resto usa `status`)
- `sections.ts`: `type AbaAjustes = "conexoes" | "atendimento" | "conta"`; `abaDe(valor: string | null, visiveis: AbaAjustes[]): AbaAjustes`
- `SettingsGroupData` ganha `aba: AbaAjustes`; os títulos viram "Conexões", "Atendimento", "Conta" (Plano e Ajuda no mesmo grupo); `todo` do plano vira "Cobrança recusada".

- [ ] Testes que falham: WhatsApp `warn` → `{section:"whatsapp",text:"Desconectado",action:"Conectar"}`; notificação "Desligada" → "Ligar", "Bloqueada" e "Sem localização" → "Ver"; sem `badge` → nada; calendário `off` → nada; plano `todo` → "Resolver" + href; suporte "2 novas" → "Ver" + href; `abaDe("x", …)` e `abaDe("conta", ["conexoes"])` → `"conexoes"`; `settingsGroups` da dona dá as três abas, Plano e Ajuda em `conta`.
- [ ] Implementar, rodar os três arquivos, commit.

### Task 2: a tela

**Files:** Create `src/features/settings/AjustesAbas.tsx`, `LinhaAjuste.tsx`; Modify `src/app/(app)/ajustes/page.tsx`, `ConnectionsAccordion.tsx`, `SettingsList.tsx`, `BlocosAjustes.tsx`, `src/app/globals.css`; Delete `StatusBadge.tsx`; Test `tests/unit/ajustes-abas.test.tsx`

**Interfaces — Consumes:** Task 1. **Produces:**
- `AjustesAbas({ groups, bodies, device }: { groups: SettingsGroupData[]; bodies: Partial<Record<SectionKey, ReactNode>>; device: ReactNode })`; chama `useLiveLines` uma vez e reparte as linhas.
- `ConnectionsAccordion({ lines, bodies, open, onOpen }: { lines: SettingsLine[]; bodies: …; open: SectionKey | null; onOpen: (k: SectionKey | null) => void })`: só a lista, aberta por fora; o miolo monta na primeira abertura.
- `LinhaMiolo({ section, estado, tone?, seta })` e a classe CSS `linha-solta`.
- Saem `SettingsRow` e `LinhaAjuste` antigos (sem outro uso). `SettingsGroup`, `GrupoAjustes`, `BlocoMiolo` e `RowContent` ficam: Equipe, `BlocoFolha` e `LockCard` usam.

- [ ] Testes que falham: abre em Conexões; tocar em Conta põe `?aba=conta` e mostra o aparelho; `?aba=atendimento` já abre nela; "Ligar" no cartão, estando em Conta, volta a Conexões com `#ajuste-notificacoes` aberta; sem pendência não há "Falta"; grupo ausente não gera aba; setas do teclado trocam a aba se as outras telas de abas já fazem isso.
- [ ] Implementar, rodar o arquivo, typecheck, commit.

### Task 3: links, e2e, ficha e PR

**Files:** Modify `src/components/nav/connections.ts` (bloqueio → `/ajustes?aba=conta`), `src/features/suporte-ia/guia/ajustes.ts`, `docs/regras-ui.md`, `docs/modulos/perfil-ajustes.md`, `docs/modulos/liquid-glass.md`; e2e `ajustes`, `tour`, `tour-paginas`, `install`, `largura`, `pagamentos-ajustes`, `agenda-automatica`, `gestao`, `plano`, `connections.test.tsx`

- [ ] e2e: abrir a aba certa antes de procurar a linha; voltar de Expediente mantém `?aba=atendimento`; acessibilidade nas três abas; sem rolagem de lado em 375 px.
- [ ] Capturas em 390 px e no computador, com vidro, comparadas à prancha.
- [ ] Suíte completa, lint e typecheck uma vez; `graphify update .`; PR em rascunho.
