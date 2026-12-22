# Tarefa 2: cores e mascotes vindos do app

**Arquivos**
- Modificar: `scripts/site-mascots.tsx`, `site/src/3d/entry.js`
- Criar (gerados): `site/src/mascotes.json`, `site/src/temas.json`
- Teste: `tests/unit/site-mascotes.test.ts`

**Interfaces**
- Produz, para `bolha, franja, cachos, gatinho, rabo, topete, polvo, lenco, barba`:
  - `mascotes.json`: `Record<Mascote, string>`, SVG com o prefixo de ids `_R_0_`, que o gerador troca a cada uso.
  - `temas.json`: `Record<Mascote, { r: string[]; b: string[]; eye; ck; x; p; s; a: string }>`, o formato que `m3d.js` lê em `TH`.
- `entry.js` importa `temas.json` e define `window.TH` antes de carregar o motor.

Cores lidas de `src/components/brand/mascot-themes.css`, como em `fonte-site-3d/theme.py`: `r` = `--m-rim-0..4`, `b` = `--m-body-0..1`, `eye` = `--m-eye`, `ck` = `--m-cheek`, `x` = `--m-x`, `p`/`s`/`a` = `--primary`/`--soft`/`--accent`. Na Bolha, sem esses três no bloco: `#6d4aff`, `#eee9ff`, `#ff8fb1`.

- [ ] **Passo 1: testes que falham**

```ts
const temas = JSON.parse(readFileSync("site/src/temas.json", "utf8"));
const svgs = JSON.parse(readFileSync("site/src/mascotes.json", "utf8"));
const IDS = ["bolha", "franja", "cachos", "gatinho", "rabo", "topete", "polvo", "lenco", "barba"];
it.each(IDS)("%s tem desenho e todas as cores", (id) => {
  const t = temas[id];
  expect(svgs[id]).toMatch(/^<svg/);
  expect(svgs[id]).toContain("_R_0_");
  expect([t.r.length, t.b.length]).toEqual([5, 2]);
  for (const c of [...t.r, ...t.b, t.eye, t.ck, t.x, t.p, t.s, t.a]) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
});
it("as cores são as do app hoje", () => {
  const css = readFileSync("src/components/brand/mascot-themes.css", "utf8");
  const bloco = css.match(/\[data-mascot="topete"\]\s*\{([^}]*)\}/)![1];
  expect(bloco).toContain(`--m-rim-0: ${temas.topete.r[0]}`);
});
```

- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3:** estender `site-mascots.tsx` para gravar os dois JSON, sem mudar o que ele já faz em `barbearia.html`.
- [ ] **Passo 4:** `pnpm site:mascots && pnpm site:3d`. `git diff --stat site/public/barbearia.html` sai vazio.
- [ ] **Passo 5:** `pnpm vitest run tests/unit/site-mascotes.test.ts tests/unit/site-3d.test.ts tests/unit/mascot-3d.test.tsx` → passa.
- [ ] **Passo 6:** commit `feat(site): cores e desenhos dos mascotes saem do código do app`.
