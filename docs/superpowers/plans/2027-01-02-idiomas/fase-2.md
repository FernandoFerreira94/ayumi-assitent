# Fase 2: o app inteiro

Um PR por lote, sempre depois do anterior. Ninguém além da conta WebCode vê até o lote 9.

**Receita de cada lote**
- [ ] Atualizar com a main e listar os textos da pasta com a trava de texto solto (incluir a pasta em `CONVERTIDOS` e ver o que falha).
- [ ] Criar `messages/*/<modulo>.json` e trocar os textos. Tela usa `useTranslations`; servidor usa `getTranslations`; função pura recebe `t` como parâmetro.
- [ ] Datas por `useFormat`; erros por `useErrorText`.
- [ ] Um teste de tela em `es` do fluxo principal do lote, e conferência em 320 px.
- [ ] Testes antigos do módulo passam sem mudar o texto esperado. Commit e PR.

| Lote | Pastas (`src/features/` quando não dito) | Cuidado |
|---|---|---|
| 1 | `components/ui`, `components/feedback`, `components/liquid-glass`, `tour`, `install`, `update`, `native`, `offline`, `launch`, `settings`, `shell` | `public/offline.html` não tem React: textos dos três idiomas no próprio arquivo, pelo cookie. Subir o número do `CACHE` no `sw.js` |
| 2 | `appointments`, `calendar`, `blocks`, `consumption`, `conferencia`, `returns`, `dashboard`, `appointment-history`, `recent-actions` | Histórico e últimas ações: traduzir pelo tipo da ação, não pelo texto já gravado; o antigo fica como está |
| 3 | `clients`, `contacts`, `fichas`, `services`, `hours`, `holidays`, `waitlist`, `fixed-slots` | Nome de feriado nacional tem tradução; municipal fica em português |
| 4 | `finance`, `products`, `sales`, `wallet`, `payments`, `deposit-proofs` | Categoria padrão traduz pelo código; categoria criada pela pessoa, nunca |
| 5 | `team`, `management`, `payroll`, `(print)`, `app/convite`, `app/boas-vindas`, planilhas exportadas | Relatórios no idioma de quem abre. Separador `;` e número brasileiro no CSV não mudam |
| 6 | `salon`, `billing`, `app/assinar`, `chamados`, `support`, `whatsapp`, `messaging` (telas), `reminders` (telas), `public-booking` (ajustes), `google`, `calendar-feed`, `atalhos`, `agenda-ia` (telas), demais telas de `app/(app)` | A prévia das mensagens ao cliente continua em português até a fase 3 |
| 7 | `components/brand` (falas dos mascotes), `ajuda-acoes`, `search` | Busca aceita as palavras do idioma atual e também as de português. `ajuda-catalogo.test.ts` passa a procurar pelo id, não pelo nome em português |
| 8 | Servidor: `owner-notices`, `push`, `notifications`, `auth/emails.ts`, `welcome`, demais e-mails | Worker usa `translatorFor(locale)` com o idioma **da pessoa que recebe**. Frases do mês são geradas em português: em `en` e `es` usar as frases fixas traduzidas. E-mail antes da conta usa o idioma do cookie |
| 9 | Abertura | Ver abaixo |

**Lote 8, testes que não podem faltar:** dona em `es` e profissional em `pt-BR` recebem o mesmo aviso, cada uma no seu idioma; pessoa sem escolha recebe em português; `pnpm worker` sobe sem erro com `--conditions=react-server`.

**Lote 9: abrir a todos**
- [ ] `CONVERTIDOS` vira "tudo em `src`", menos `admin`, `comandos-dono`, `suporte-ia`, `bolha` e o que é mensagem ao cliente.
- [ ] Medir o arquivo de textos comprimido por idioma. Acima de 120 KB, separar Ajustes, Equipe e Financeiro em arquivos próprios.
- [ ] Guia do suporte atualizado. Suíte completa, mais uma passada em `en` e `es` por todas as telas, com prints.
- [ ] Alguém fluente lê login, primeiro acesso e agenda nos dois idiomas. Quem indica é o Fernando.
- [ ] Com o ok do Fernando, `IDIOMAS=on` no Railway (web e worker).
