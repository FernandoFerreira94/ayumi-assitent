# Tarefa 5: Fechar o PR 1

**Files:** Delete o que ficou sem uso em `src/features/support/` (`core.ts`: mensagens; `admin.ts`: conversas; `admin-write.ts`: resposta; `admin-actions.ts`: `replySupport`, `markSupportSeen`; `actions.ts`: `sendSupport`, `markSupportRead`; `rules.ts`: `sortConversations`, `Conversation`, `SupportMessage`, `newSupportAlert`, `supportReplyAlert`; `ui/SupportSheet.tsx`) e seus testes. Avisos do dono (`platform_notices`), número de suporte, `supportBody` e `preview` ficam. Modify `docs/modulos/suporte.md`, `docs/modulos/admin.md`, `docs/modulos/_ligacoes.md`, `src/features/suporte-ia/guia/ajustes.ts` (ficha `ajuda-no-app`).

Ficha `ajuda-no-app`, passos novos: "Abra o menu, toque em “Ajustes” e depois em “Ajuda e suporte”."; "Toque em “Abrir chamado” e conte o que aconteceu. Você recebe um número."; "Em “Seus chamados” dá para ver a situação e responder. A novidade também chega no celular."

- [ ] `git grep` de cada nome apagado: zero usos em `src` e `tests`.
- [ ] Testes do guia (`suporte-ia-guia*.test.ts`) e `docs-tamanho.test.ts`; `pnpm typecheck` e `pnpm lint`.
- [ ] Commit, PR em rascunho com prints das telas (375 e 1280 px) e o rollback. CI verde.
- [ ] Parar: juntar depende do OK do Fernando (a migration roda no deploy).
- [ ] Depois do deploy: `/api/health` 200, worker de pé, e contar em produção (só leitura) se há um "Conversa anterior" por salão com mensagens.
