# Tarefa 1: Calendário com os municipais

**Files:** Create `scripts/feriados-municipais.mjs`, `src/features/holidays/municipais.json`, `src/features/holidays/calendar.ts` · Modify `src/features/owner-notices/holidays.ts` · Test `tests/unit/holidays-calendar.test.ts`

**Interfaces**
- Consumes: `holidaysOf`, `easter`, `cityKey` de `owner-notices/holidays.ts`.
- Produces:
  - `type DayOff = { date: string; name: string; scope: "nacional" | "estadual" | "municipal" }`
  - `daysOffBetween(from: string, to: string, uf?: string | null, city?: string | null): DayOff[]` (uma por data, em ordem; no empate vale o nome e o escopo nacional, depois estadual)
  - JSON: `{ "sao jose dos campos/SP": [[3,19,"Dia de São José"], ["e",60,"Corpus Christi"], [7,27]] }`. Sem nome = "Feriado municipal". `"e"` = dias depois da Páscoa.

- [ ] **Step 1: Script.** `node scripts/feriados-municipais.mjs <pasta do clone>` lê `dados/feriados/municipal/json/{2024,2025,2026}.json`, `dados/localizacao/municipios/municipios.json` e `estados.json` (tirar o BOM). Chave por `cityKey`. Regras, na ordem:
  1. descarta data que já é nacional e a Sexta-feira Santa (Páscoa − 2);
  2. distância da Páscoa em −48, −47, −46, 8 ou 60, igual em 2024 ou 2025, ou nome "Corpus Christi" → `["e", n, nome]`;
  3. o resto → data fixa, mesmo se só aparece em 2026 (Manaus 08/12, Acre 23/01).
  Nome "Feriado Municipal" é omitido. Cabeçalho do script: origem, licença MIT (copiar o aviso para `src/features/holidays/LICENCA-feriados-brasil.txt`), data e "rodar todo dezembro".
- [ ] **Step 2: Teste que falha**

```ts
const names = (d: string, uf?: string, c?: string) => daysOffBetween(d, d, uf, c).map((h) => h.name);
expect(names("2027-01-01")).toEqual(["Ano Novo"]);
expect(names("2027-03-26")).toEqual(["Sexta-feira Santa"]);
expect(names("2027-07-09", "SP")).toHaveLength(1);
expect(names("2027-07-09", "MG")).toEqual([]);
expect(names("2027-07-27", "SP", "São José dos Campos")).toHaveLength(1);
expect(names("2027-07-27", "sp", " sao jose dos campos ")).toHaveLength(1);
// Corpus Christi 2027 = 27/05: só onde a cidade tem
expect(names("2027-05-27", "SP", "São Paulo")).toEqual(["Corpus Christi"]);
expect(names("2027-05-27")).toEqual([]);
// Carnaval 2027 = 09/02: feriado no RJ, facultativo no resto
expect(names("2027-02-09", "RJ")).toHaveLength(1);
expect(names("2027-02-09", "SP", "São Paulo")).toEqual([]);
// sem nome na lista
expect(names("2027-04-14", "SP", "Caçapava")).toEqual(["Feriado municipal"]);
// comemorativas não são folga
expect(names("2027-06-12")).toEqual([]);
expect(daysOffBetween("2027-01-01", "2027-12-31", "SP", "Cidade Que Não Existe").every((h) => h.scope !== "municipal")).toBe(true);
```

- [ ] **Step 3:** `pnpm vitest run tests/unit/holidays-calendar.test.ts` → FAIL (módulo não existe).
- [ ] **Step 4: Implementar.** Em `holidays.ts`, mover `STATE` para fora de `CITY` sem mudar os avisos atuais, trocar `CITY` pelo JSON e somar Carnaval (Páscoa − 47) ao RJ. `daysOffBetween` filtra `holiday === true`. `holidays.ts` não pode chegar ao navegador com o JSON: `season.ts` (cliente) importa daqui, então `easter` e o que ele usa saem para `src/features/holidays/easter.ts`. `phrases.ts`, `months.ts` e `texts.ts` devem ser conferidos do mesmo jeito.
- [ ] **Step 5: Estados.** Conferir na lei estadual, antes de somar, as datas que a lista traz e o app não: AC, AL (24/06, 29/06, 30/11), AM (08/12), AP, ES, PE (24/06), RO (18/06), SC, TO (08/09). Só entra a confirmada em fonte oficial, com o número da lei no comentário.
- [ ] **Step 6:** testes da tarefa, `owner-notices.test.ts`, `notice-*.test.ts` e `fixed-slots-rules.test.ts` → PASS. Conferir no `pnpm build` que `municipais.json` não está em `.next/static`.
- [ ] **Step 7: Commit** `feat(feriados): municipais de 3.828 cidades`
