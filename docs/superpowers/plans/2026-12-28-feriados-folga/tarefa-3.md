# Tarefa 3: Aviso de 7 dias

**Files:** Modify `src/features/owner-notices/plan.ts`, `core.ts`, `texts.ts`, `src/db/schema.ts` (tipo de `kind`, `answeredAt`) · Test `tests/unit/owner-notices.test.ts`, `tests/db/holiday-notice.test.ts`

**Interfaces**
- Consumes: linhas `source = 'holiday'` (Tarefa 2), `listClashes`, `getHoursOfEach`.
- Produces: `NoticeKind` ganha `"holiday_off"`; `pendingHolidays(tx: Tx, now: Date): Promise<{ date: string; name: string; clients: number }[]>` (folga ainda não aberta, de amanhã a hoje + 7, em dia com expediente de alguma profissional ativa); `holidayOffText(h: { date: string; name: string; clients: number }): { title: string; body: string }`.

- [ ] **Step 1: Testes que falham**

```ts
expect(holidayOffText({ date: "2027-03-19", name: "Dia de São José", clients: 0 })).toEqual({
  title: "Sexta, 19/03, é feriado",
  body: "Dia de São José está como folga. Manter assim ou abrir para atendimento?",
});
// com clientes, o corpo termina em " 2 clientes já marcados nesse dia." (1: " 1 cliente já marcado nesse dia.")
```

  Banco: 12/03 às 9h59 não sai; às 10h sai uma vez, com `day = 2027-03-19`; nova rodada e o dia seguinte não repetem; às 20h não sai. Já aberto não sai. Feriado em domingo sem expediente não sai. Faltando 4 dias (estreia) sai. Dois feriados na janela geram dois avisos. Profissional de equipe não recebe; dona e gerente recebem. URL = `/agenda?aviso=<id>`. Nenhum aparelho recebeu: a linha é apagada, como nos outros avisos.
- [ ] **Step 2: Teste de regressão:** `blockedAllDay` com feriado aberto (`converted_at`) → o aviso da manhã sai e o fim do dia não chama amanhã de folga. Hoje a consulta não filtra `converted_at`.
- [ ] **Step 3:** rodar os dois arquivos → FAIL.
- [ ] **Step 4: Implementar.** O laço de `runTenantNotices` usa um `day` por tipo; `holiday_off` tem um por feriado, então entra num laço próprio que reusa o mesmo gravar e enviar (extrair `deliver(...)`). `buildForProfessional` devolve null. Filtro `isNull(blocks.convertedAt)` em `blockedAllDay`. Estúdio sem aparelho inscrito também grava a linha de `holiday_off` (o sino depende dela): tratar antes do retorno antecipado de `subs.length`.
- [ ] **Step 5:** `owner-notices`, `notice-*`, `push` e os novos → PASS.
- [ ] **Step 6: Commit** `feat(avisos): feriado de folga avisa 7 dias antes`
