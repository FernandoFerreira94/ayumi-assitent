# Tarefa 3: escolher no primeiro contato e trocar em Ajustes

**Files:**
- Create: `src/i18n/ui/LanguageList.tsx`, `src/i18n/ui/LanguageSheet.tsx`, `src/features/onboarding/LanguageScreen.tsx`, `messages/*/idioma.json`
- Modify: `src/features/onboarding/{steps.ts,profile.ts,EntryFlow.tsx}`, `src/app/primeiro-acesso/page.tsx`, `src/features/settings/{sections.ts,summary.tsx,AjustesAbas.tsx}`, `src/features/search/catalog.ts`, `src/features/ajuda-acoes/catalogo*`
- Test: `tests/unit/onboarding-steps.test.ts`, `tests/unit/settings-sections*`, `tests/e2e/idiomas.spec.ts`

**Interfaces:**
- Consome: `saveLocale`, `suggestLocale`, `languagesEnabled`, `EntryStatus.locale`.
- Produz: `LanguageList({ value, onChange }: { value: Locale; onChange: (l: Locale) => void })`, usado nas duas telas. `EntryStep` ganha `"language"`, primeiro de `ENTRY_ORDER`. `EntryFacts` ganha `canPickLanguage: boolean`.

Textos fixos: "Português", "English", "Español", sempre no próprio idioma e sem bandeira (idioma não é país). Título: "Em que idioma a gente conversa?" / "Which language should we use?" / "¿En qué idioma hablamos?".

- [ ] **1. Testes dos passos (devem falhar):** com `canPickLanguage: true`, a conta nova começa em `language` e o próximo é `assistant`; com `false`, começa em `assistant`; conta antiga começa em `you`; `canSkip("language")` é `false`; na barra, `language` divide o trecho de `assistant` e o total continua 9.
- [ ] **2. Implementar em `steps.ts` e `profile.ts`.** `canPickLanguage` = chave ligada e entrada de conta nova.
- [ ] **3. `LanguageScreen`** como `Cena` do palco, com a lista em `radiogroup`, alvos de 44 px e `suggestLocale(navigator.languages, fuso do aparelho)` já marcado. Se já houver escolha salva, marca a salva. Tocar só marca. "Continuar" chama `saveLocale`, depois `router.refresh()` dentro de `startTransition`, e avança. Erro: aviso na tela, sem avançar.
- [ ] **4. Ajustes.** Linha "Idioma" na aba Conta, para todos os papéis, só com a chave ligada, com o idioma atual como estado. Abre `LanguageSheet` na própria página (`?idioma=1`), não uma rota. Tocar num idioma salva, fecha e mostra o aviso de sucesso já no idioma novo. Não entra em `SECTIONS` como rota.
- [ ] **5. Busca e ajuda.** Item "Idioma" com as palavras `idioma, língua, language, english, inglês, español, espanhol`, e a explicação ao segurar.
- [ ] **6. Testes de tela:** conta nova com aparelho em espanhol vê "Español" marcado, continua e cai no assistente; voltar depois de preencher "Você", trocar o idioma e avançar mantém o nome digitado; em Ajustes, trocar para inglês muda `<html lang>` e continua após recarregar; profissional da equipe troca o dela sem mudar o da dona.
- [ ] **7. Conferir** unit, `idiomas`, `primeiro-acesso`, `ajustes`, typecheck e lint. Ver as duas telas em 375x667 e 1440x900.
- [ ] **8. Commit:** `feat(idiomas): escolha no primeiro contato e em Ajustes`
