# Jeito de falar da Bubbly Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** personalidade, emojis e liga/desliga das regras na Agenda automática.

**Architecture:** três colunas em `ai_agent_config`; o `contextBlock` ganha uma linha de voz; a tela salva pelo `saveAgentAction` que já existe.

**Tech Stack:** Next.js 16, Drizzle/Postgres, Vitest.

**Spec:** docs/superpowers/specs/2026-12-28-bubbly-jeito-de-falar-design.md

## Global Constraints
- Tons: `acolhedora` (padrão) | `delicada` | `animada` | `direta` | `formal`. Emojis: `nenhum` | `poucos` (padrão) | `bastante`.
- `rules_on` nasce `true` (quem já tem recado continua igual).
- Migration só acrescenta colunas; merge só com ok do usuário.

## Review Focus
- Regras desligadas: o texto não aparece no pedido ao modelo, mas continua salvo.
- Conta sem linha em `ai_agent_config`: lê os padrões.
- Mudar só o tom não apaga `enabled`, `guestsOn` nem os níveis.
- Valor de tom fora da lista: recusado na action e no banco.
- Falha ao salvar: a folha volta à escolha anterior.

---

### Task 1: dados e pedido ao modelo
**Files:** Create `src/db/migrations/0178_agenda_ia_jeito.sql`, `src/features/agenda-ia/voice.ts`; Modify `src/db/schema.ts`, `agenda-ia/{config,config-rules,context,prompt}.ts`, `salon/export-data.ts`; Test `tests/unit/agenda-ia-voz.test.ts`, `tests/db/agenda-ia-run.test.ts` ou teste de config.
**Interfaces (Produces):** `TONES`, `EMOJIS`, `type Voice = { tone: Tone; emoji: Emoji }`, `voiceLine(v): string`, `preview(v): string`; `AgentConfig` += `tone`, `emoji`, `rulesOn`; `AgentContext.voice?: Voice`.
- [ ] Teste: `contextBlock` traz `Jeito de falar:` do tom; sem `voice` usa acolhedora/poucos; patch aceita `tone`, recusa `"brava"`; gravar só o tom mantém o resto; `rulesOn: false` tira o recado do contexto.
- [ ] Ver falhar, implementar, ver passar, commit.

### Task 2: tela
**Files:** Create `agenda-ia/ui/VoiceSheet.tsx`; Modify `ui/AgentScreen.tsx`, `ajuda-acoes/catalogo/conta.ts`; Test `tests/unit/agenda-ia-tela.test.tsx`.
**Interfaces (Consumes):** `preview`, `TONE_LABEL`, `EMOJI_LABEL`, `saveAgentAction`.
- [ ] Teste: tocar em "Delicada" grava `{ tone: "delicada" }` e muda o exemplo; desligar "Minhas regras" grava `{ rulesOn: false }`; o botão "Minhas regras" abre o texto.
- [ ] Ver falhar, implementar, ver passar, commit.

### Task 3: IA real e docs
- [ ] `scripts/agenda-humana.ts` aceita `jeitoDaBubbly` no caso; dois casos novos (delicada, formal). Ficha `docs/modulos/agenda-automatica.md`, `graphify update .`, push dispara a bateria; PR novo.
