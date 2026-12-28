# Tarefa 4: e2e, ajuda, fichas e PR

**Files**
- Modify: `tests/e2e/ultimas-acoes.spec.ts`, `lista-espera.spec.ts`, `agendamento-online.spec.ts`, `vidro-agendamento.spec.ts` (o card precisa abrir antes de "Aprovar" e "Agendar"), `src/features/ajuda-acoes/catalogo/agenda.ts`, `src/features/suporte-ia/guia/agenda.ts`, `docs/modulos/ultimas-acoes.md`, `docs/modulos/whatsapp.md`
- Create: `tests/e2e/sino-resolve.spec.ts`

- [ ] **1. E2e novo**, em 390 e 1280 px, com a chave do vidro ligada e desligada: um horário "não respondeu" semeado no banco `_test`; abre o card, vê serviço e horário, confirma, vê a linha verde, desfaz; cancela pela pergunta; abre Editar e volta ao sino no mesmo card; aba "O que eu fiz" desfaz sem sair do sino. Conferir no banco a situação final e que não há rolagem lateral.
- [ ] **2. Ajustar** os quatro specs existentes e rodar só eles e o novo: `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm test:e2e <arquivos> --trace off`.
- [ ] **3. Ajuda ao segurar:** "Pedir de novo" ("Manda outra vez o pedido de confirmação no WhatsApp do cliente."), "Aceitar", "Escolher horário", "Marcar como vista"; "Confirmar horário" entra nos nomes de `confirmar-horario`, com o texto sem a parte do resumo quando vier do sino (`data-ajuda="confirmar-no-sino"`).
- [ ] **4. Fichas e guia do suporte:** abrir não marca como visto; onde cada ação acontece; `useSinoPausa`.
- [ ] **5. Fotos** em 390 px das duas abas (fechado, aberto, pergunta, resolvido) comparadas com a prancha; guardar em `/mnt/project-files/notificacoes-accordion/telas-reais/`.
- [ ] **6. Uma vez, no fim:** `pnpm typecheck`, `pnpm lint`, `pnpm test` (saída em arquivo) e `graphify update .`.
- [ ] **7. PR** pronto para revisão; sem migration, então pode entrar com o CI verde.
