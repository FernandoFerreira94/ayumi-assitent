# Tarefa 1: Nascimento opcional

**Files:** `src/features/team/profile.ts`, `setup/ProfessionalSetupFlow.tsx`; testes `tests/unit/team-profile.test.ts`.
**Produces:** `Profile.birthDate: string | null`; `isoDate("") === ""`, `isoDate("12/04") === "12/04"` (o servidor recusa).

- [ ] Testes: `validateProfile({birthDate: ""})` e `validateMyProfile({birthDate: ""})` devolvem ok com `birthDate: null`; `isoDate("12/04")` devolve `"12/04"` e é recusado. Rodar: falham.
- [ ] Implementar; rótulo "Nascimento (opcional)" no primeiro acesso. Rodar: passam.
- [ ] Commit.
