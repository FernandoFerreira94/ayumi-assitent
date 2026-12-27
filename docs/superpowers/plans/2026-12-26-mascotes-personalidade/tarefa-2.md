# Tarefa 2: falas por mascote e nível

**Files**
- Create: `src/components/brand/voice.ts`
- Test: `tests/unit/voice.test.ts`

**Interfaces**
- Produces:
```ts
export type BondLevel = 0 | 1 | 2;
export const BOND_NAMES = ["Recém-chegado", "Amigo", "Íntimo"] as const;
export const BOND_DAYS = [0, 10, 40] as const;
export type Moment = "bomDia" | "horarioLivre" | "dinheiro" | "agendaCheia" | "fimDoDia" | "agendou";
export type VoiceVars = { nome?: string | null; n?: number; hora?: string; valor?: string };
export function bondLevel(days: number, formal: boolean): BondLevel;
/** null = o mascote não tem voz própria: quem chama usa o texto de sempre. */
export function speak(kind: MascotKind, level: BondLevel, moment: Moment, vars?: VoiceVars): string | null;
```

- [ ] **1. Testes que falham:**
```ts
expect([0, 9, 10, 39, 40].map((d) => bondLevel(d, false))).toEqual([0, 0, 1, 1, 2]);
expect(bondLevel(99, true)).toBe(0);
expect(speak("caramelo", 2, "agendou")).toBeNull();
expect(speak("gorila", 2, "horarioLivre", { hora: "15:00" })).toBe("15:00 tá vazio, hein. Bora, monstro!");
expect(speak("bolha", 0, "dinheiro", { valor: "R$ 190,00" })).toBe("Já entrou R$ 190,00 hoje. Parabéns!");
expect(speak("bolha", 2, "bomDia", { nome: "Lia", n: 7 })).toBe("Liaaa, bom dia! 7 hoje e eu do seu lado o dia todo.");
expect(speak("bolha", 2, "bomDia", { nome: "Miriam", n: 7 })).toBe("Miriam, bom dia! 7 hoje e eu do seu lado o dia todo.");
expect(speak("bolha", 0, "bomDia", { nome: null, n: 7 })).toBe("Bom dia! Hoje tem 7 pessoas na agenda.");
expect(speak("bolha", 2, "bomDia", { nome: null, n: 7 })).toBe("Bom dia! 7 hoje e eu do seu lado o dia todo.");
expect(speak("papagaio", 1, "bomDia", { nome: null, n: 7 })).toBe("Já soube? 7 na agenda hoje!");
```
  E um teste que percorre os 6 mascotes, 3 níveis e 6 momentos, com e sem nome: texto não vazio, sem `{`, sem `undefined`, sem travessão, sem vírgula no começo, primeira letra maiúscula ou número.
- [ ] **2.** `pnpm vitest run tests/unit/voice.test.ts`: falha.
- [ ] **3.** Implementar. As falas vêm de `falas.ts` da fonte, na ordem `SITUACOES`, trocando só os exemplos: `Lia` → `{nome}`, `Liaaa` → `{nomeee}`, `7` → `{n}`, `15:00` → `{hora}`, `R$ 190,00` → `{valor}` (todas as ocorrências, inclusive repetidas). `{nomeee}` repete mais 2 vezes a última letra se ela for vogal; senão é o nome normal. Sem nome: tira o marcador e a vírgula vizinha e põe maiúscula na primeira letra.
- [ ] **4.** Testes passam. Commit `feat(marca): falas próprias por mascote e intimidade`.
