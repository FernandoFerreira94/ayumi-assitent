# Tarefa 3: intimidade no banco e no aparelho

**Files**
- Create: `src/db/migrations/00NN_mascot_bonds.sql`, `src/features/salon/mascot-bond.ts`, `src/components/brand/BondSync.tsx`, `src/components/brand/bond-store.ts`
- Modify: `src/features/salon/mascot-actions.ts`, `src/app/(app)/layout.tsx`
- Test: `tests/db/mascot-bond.test.ts`, `tests/unit/bond-sync.test.tsx`

**Interfaces**
- Consumes: `bondLevel`, `BondLevel` (tarefa 2).
- Produces:
```ts
// mascot-bond.ts (server-only; recebe o banco para testar)
export type Bond = { days: number; formal: boolean };
export function touchBond(db: Db, userId: string, today: string): Promise<Bond>; // mascote atual da pessoa
// mascot-actions.ts
export async function touchMascotBond(): Promise<ActionResult<Bond>>;
export async function saveMascotFormal(formal: boolean): Promise<ActionResult>;
export async function saveMascot(kind: string): Promise<ActionResult<Bond>>; // já registra o dia com o novo
// bond-store.ts (cliente)
export function setBond(b: Bond): void;
export function useBond(): { days: number; formal: boolean; level: BondLevel }; // servidor: 0, false, 0
```

- [ ] **1. Migration** (com comentário de como desfazer):
```sql
CREATE TABLE mascot_bonds (
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  mascot text NOT NULL,
  days integer NOT NULL DEFAULT 1 CHECK (days > 0),
  last_day date NOT NULL,
  PRIMARY KEY (user_id, mascot)
);
ALTER TABLE mascot_bonds ENABLE ROW LEVEL SECURITY; -- sem policy: só o papel dono, como memberships
ALTER TABLE memberships ADD COLUMN mascot_formal boolean NOT NULL DEFAULT false;
```
  Conferir em `0002_auth.sql` o tipo de `"user".id` e se `memberships` tem grant para `app_user`; seguir o mesmo tratamento.
- [ ] **2. Testes de banco que falham:** primeira visita `days = 1`; de novo no mesmo dia `1`; duas chamadas em paralelo no mesmo dia `1`; dia seguinte `2`; pular 5 dias soma só 1; `today` anterior a `last_day` não muda nada; trocar de mascote começa em 1 e voltar continua; apagar o usuário apaga as linhas; `app_user` não lê a tabela.
- [ ] **3.** Rodar com `DATABASE_URL` do Postgres local `_test`: falha.
- [ ] **4.** Implementar `touchBond` num comando só: `INSERT ... ON CONFLICT (user_id, mascot) DO UPDATE SET days = mascot_bonds.days + 1, last_day = excluded.last_day WHERE mascot_bonds.last_day < excluded.last_day`, depois ler. Dia = `todayStr()` do servidor. As actions usam `requireSession`, como `saveMascot`, e funcionam em conta só para consulta.
- [ ] **5. Testes de `BondSync` que falham:** ao montar chama `touchMascotBond` uma vez; `visibilitychange` no mesmo dia não chama; com a data avançada chama; resposta de erro ou rejeição mantém o nível anterior e não mostra toast.
- [ ] **6.** `BondSync({ initial }: { initial: Bond })`: chama `setBond(initial)` e registra a visita. No layout, trazer `days` e `mascot_formal` na consulta que já existe (`left join mascot_bonds` pelo mascote atual) e montar `<BondSync>` ao lado de `<MascotSync>`. `MascotPicker` passa o retorno de `saveMascot` para `setBond`. Conferir quem mais chama `saveMascot` (primeiro acesso) e que segue compilando.
- [ ] **7.** Testes passam. Commit `feat(marca): intimidade por pessoa e mascote`.
