# Idiomas (PT, EN, ES)

Atualizado em 02/01/2027 (PR 625, fase 1).

**Em linguagem simples:** cada pessoa escolhe o idioma no primeiro acesso e troca em Ajustes > Conta. Só o texto do app muda: R$, horário de Brasília e mensagens ao cliente seguem como são.

## Quem vê

Variável `IDIOMAS`: vazia ou `admin` = só `ADMIN_USER_IDS`; `on` = todos; `off` = ninguém. Vira `on` só no último PR da fase 2.

## Peças

- `src/i18n/`: escolha do idioma (cookie `bubbly_lang` e o salvo na conta), `ClientMessages`, `LocaleProvider`, `ui/` (lista e folha).
- `messages/<idioma>/<assunto>.json`: um arquivo por assunto; o `pt-BR` é a fonte das chaves.
- O layout raiz usa a base em português; o `LocaleProvider` entra só em parte já dinâmica (no raiz, a primeira pintura esvazia e a transição entre páginas quebra).
- Função pura ou worker: `createTranslator` de `use-intl/core` (`entrada-pt.ts`, `menu-pt.ts`), com o português como padrão. `next-intl` não roda com `--conditions=react-server`.
- Datas: `lib/dates` com `locale` no fim, ou `useFormat`. Erros: `useErrorText`.

## Traduzir uma tela (fase 2)

1. Mover o texto em português, sem reescrever, para `messages/pt-BR/<assunto>.json`; criar `en` e `es`.
2. `useTranslations` no cliente, `getTranslations` no servidor.
3. Pôr o arquivo em `src/i18n/convertidos.ts`: `tests/unit/i18n-texto-solto` passa a recusar texto fixo nele (`// i18n-ok: motivo` libera).
4. Conferir em 320 px nos três idiomas (`tests/e2e/idiomas.spec.ts`).

## Falta traduzir

Telas do dia a dia, cartões que abrem dentro de Ajustes e do primeiro acesso (WhatsApp, calendários, notificações, mensagens), linhas Plano e Agenda automática, atalhos do teclado, busca (e o item "Idioma" nela), ajuda ao segurar e guia do suporte.
