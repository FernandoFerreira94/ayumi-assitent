# Idiomas (PT, EN, ES)

Atualizado em 02/01/2027 (fase 1 no PR 625; fase 2, lote 1).

**Em linguagem simples:** cada pessoa escolhe o idioma no primeiro acesso e troca em Ajustes > Conta. Só o texto do app muda: R$, horário de Brasília e mensagens ao cliente seguem como são.

## Quem vê

Variável `IDIOMAS`: vazia ou `admin` = só `ADMIN_USER_IDS`; `on` = todos; `off` = ninguém. Vira `on` só no último PR da fase 2.

## Peças

- `src/i18n/`: escolha do idioma (cookie `bubbly_lang` e o salvo na conta), `ClientMessages`, `LocaleProvider`, `ui/` (lista e folha).
- `messages/<idioma>/<assunto>.json`: um arquivo por assunto; o `pt-BR` é a fonte das chaves.
- O layout raiz usa a base em português; o `LocaleProvider` entra só em parte já dinâmica (no raiz, a primeira pintura esvazia e a transição entre páginas quebra).
- Função pura ou worker: `createTranslator` de `use-intl/core` (`entrada-pt.ts`, `menu-pt.ts`), com o português como padrão. `next-intl` não roda com `--conditions=react-server`.
- Fora de componente (toast, plugin do app): `agora(assunto)` de `agora.ts`; o `BaseMessages` segue o `<html lang>`, então a casca troca de idioma depois de carregar.
- `public/offline.html` não tem React: os três idiomas moram no arquivo. Mudou, suba o `CACHE` do `sw.js`.
- Tour: o balão tem `chave` em `messages/<idioma>/tour.json`.
- Datas: `lib/dates` com `locale` no fim, ou `useFormat`. Erros: `useErrorText`.

## Traduzir uma tela (fase 2)

1. Mover o texto em português, sem reescrever, para `messages/pt-BR/<assunto>.json`; criar `en` e `es`.
2. `useTranslations` no cliente, `getTranslations` no servidor.
3. Pôr o arquivo em `src/i18n/convertidos.ts`: `tests/unit/i18n-texto-solto` passa a recusar texto fixo nele (`// i18n-ok: motivo` libera).
4. Conferir em 320 px nos três idiomas (`tests/e2e/idiomas.spec.ts`).

## Falta traduzir

Telas do dia a dia, conteúdo dos cartões que abrem dentro de Ajustes e do primeiro acesso (WhatsApp, calendários, notificações, mensagens), linhas Plano e Agenda automática, atalhos do teclado, busca (e o item "Idioma" nela), ajuda ao segurar, guia do suporte, textos do widget. As artes oficiais das lojas seguem em português (só o texto lido muda).
