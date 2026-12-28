# Tarefa 6: Fichas, guia e conferência final

**Files:** Modify `docs/modulos/vagas.md`, `avisos-push.md`, `_ligacoes.md`, `README.md`, `carteira/horario-fixo.md`, `src/features/suporte-ia/guia/ajustes.ts` · texto de ajuda dos botões novos em `features/ajuda-acoes`

- [ ] **Step 1: Fichas:** folga em `blocks` (`source = 'holiday'`, aberto = `converted_at`), fila `holidays`, aviso `holiday_off`, origem e atualização anual da lista, feriado de folga agora é "bloqueada" para o horário fixo.
- [ ] **Step 2: Guia do suporte:** como desligar, abrir um feriado e incluir um que falta (Bloquear agenda › Dia todo).
- [ ] **Step 3:** `pnpm typecheck && pnpm lint && pnpm test`, e2e `feriados`, `vagas` e o do primeiro acesso, tudo em Postgres `_test`. Depois `graphify update .`.
- [ ] **Step 4: Segurança:** ações novas com permissão no servidor, data validada (`z.iso.date()`), RLS coberta por teste, log sem nome de cliente.
- [ ] **Step 5:** tirar o rascunho do PR com os prints. Avisar o Fernando: tem migration (merge só com o ok dele) e Redeploy de web e worker. Conferir depois do deploy o log `holidays_run`.
