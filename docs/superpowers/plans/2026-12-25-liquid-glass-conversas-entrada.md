# Liquid Glass em conversas, entrada e Assinantes: plano

> Executar com superpowers:executing-plans, na própria sessão, sem segundo revisor (regra do projeto).

**Goal:** quatro trocas aprovadas, só com a chave.
**Architecture:** `ui/CorpoConversa` e `ui/CampoVidro` embrulham os campos que já existem; o campo não remonta quando o vidro liga.
**Spec:** docs/superpowers/specs/2026-12-25-liquid-glass-conversas-entrada-design.md

- [x] 1. `features/glass/aparelho.ts` + `GlassSync`: marca e desmarca o aparelho. Teste: conta sem a chave apaga; `LIQUID_GLASS=off` vence o cookie.
- [x] 2. `ui/CorpoConversa` em `ChatSheet` e `SupportThread`. Teste: Enviar desligado sem texto; campo parado ao rolar; última mensagem à vista quando o campo cresce.
- [x] 3. `ui/CampoVidro` e `LembrarVidro` em login e `EntryYou`. Teste: o que foi digitado fica; `remember` vai e deixa de ir.
- [x] 4. `Paginas` em `SubscribersView`. Teste: 20 sem páginas, 21 com.
- [x] 5. e2e `conversa-vidro.spec.ts`, fotos, fichas, suíte.
