# Tarefa 1: Instagram em Ajustes › Estabelecimento

**Files**
- Modify: `src/features/salon/{schema,actions}.ts`, `src/features/salon/EstablishmentForm.tsx`, `src/app/(app)/ajustes/estabelecimento/page.tsx`
- Test: `tests/db/salon-split-save.test.ts`

**Interfaces**
- Consumes: `normalizeInstagram(raw: string): string | null` de `features/team/profile.ts`. Se esse arquivo puxar servidor para o cliente, mova a função para `src/lib/instagram.ts` e reexporte.
- Produces: `establishmentInput` com `instagram?: string | null` (sem @); `EstablishmentForm.initial.instagram: string`.

- [ ] **1. Teste falhando** em `salon-split-save.test.ts` (inclua `instagram` no select de `row()`):
```ts
const base: [string, string][] = [["name", "Studio"], ["businessPhone", ""], ["segments", "colorista"]];
it.each([["@StudioLua", "studiolua"], ["https://instagram.com/studiolua/", "studiolua"], ["", null]])("grava o Instagram %s", async (raw, saved) => {
  expect(await actions.saveEstablishment(null, form([...base, ["instagram", raw]]))).toMatchObject({ ok: true });
  expect(await row()).toMatchObject({ instagram: saved });
});
it("Instagram inválido volta como erro do campo", async () => {
  expect(await actions.saveEstablishment(null, form([...base, ["instagram", "studio lua!"]]))).toMatchObject({ ok: false, code: "VALIDATION", field: "instagram" });
});
it("formulário sem o campo mantém o Instagram salvo", async () => {
  await admin`update tenants set instagram = 'studiolua' where id = ${A}`;
  expect(await actions.saveEstablishment(null, form(base))).toMatchObject({ ok: true });
  expect(await row()).toMatchObject({ instagram: "studiolua" });
});
```
- [ ] **2. Rodar:** `pnpm vitest run tests/db/salon-split-save.test.ts`. Esperado: os de Instagram falham.
- [ ] **3. Implementar.** `undefined` quando o campo não veio no form (o Drizzle ignora); vazio = `null`; texto que `normalizeInstagram` recusa = erro. `onboardingSalonInput` não muda.
- [ ] **4. Campo na tela,** depois do telefone: rótulo "Instagram", `placeholder="@seuestabelecimento"`, `autoCapitalize="none"`, valor inicial com @. Ajuda: "Aparece para o cliente na página de agendamento." Erro: "Confira o Instagram, sem espaços".
- [ ] **5. Rodar de novo:** tudo passa. Commit `feat(estabelecimento): campo Instagram`.
