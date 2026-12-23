# Tarefa 5: as outras oito páginas

**Arquivos**
- Modificar: `site/src/conteudo.mjs`, `site/src/modelo.mjs`, `scripts/site-paginas.mjs`, `site/public/sitemap.xml` (passa a ser gerado)
- Criar (gerados): `cabelo.html`, `cilios-e-sobrancelhas.html`, `estetica.html`, `equipes.html`, `agendamento-online.html`, `lembretes-whatsapp.html`, `sinal-e-pacotes.html`, `financeiro-e-estoque.html`
- Teste: `tests/unit/site-paginas.test.ts`

**Interfaces**
- Consome: tudo da Tarefa 3. Produz: `PAGINAS` com as nove páginas.
- Na fonte as chaves são `cilios` e `lembretes`; os endereços são `cilios-e-sobrancelhas` e `lembretes-whatsapp`. As cenas 3D mantêm a chave da fonte.

- [ ] **Passo 1: testes que falham**

```ts
it("são nove páginas", () => {
  expect(PAGINAS.map((p) => p.slug).sort()).toEqual(["agendamento-online", "cabelo", "cilios-e-sobrancelhas", "equipes",
    "estetica", "financeiro-e-estoque", "lembretes-whatsapp", "sinal-e-pacotes", "unhas"]);
});
it("nenhum link interno quebrado", () => {
  for (const [f, html] of saida) for (const m of html.matchAll(/href="\/([a-z0-9-]*)(?:#[^"]*)?"/g))
    expect(existsSync(`site/public/${m[1] || "index"}.html`), `${f} → /${m[1]}`).toBe(true);
});
it("o sitemap tem as novas e as quatro atuais", () => {
  const s = saida.get("site/public/sitemap.xml")!;
  for (const p of ["", "barbearia", "privacidade", "termos", ...PAGINAS.map((x) => x.slug)])
    expect(s).toContain(`<loc>https://bubbly.app.br/${p}</loc>`);
});
it("Equipes não vende o que não está à venda", () => {
  const doc = new DOMParser().parseFromString(saida.get("site/public/equipes.html")!, "text/html");
  const hero = doc.querySelector("main > section")!;
  expect(plans.plans.filter((p) => p.id.startsWith("empresa")).every((p) => !p.available)).toBe(true);
  expect(hero.textContent).toContain("Em breve");
  expect(hero.querySelector('a[href^="https://wa.me/5512992184940"]')).not.toBeNull();
  expect(hero.querySelector('a[href*="login"]')).toBeNull();
});
```

- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3:** completar `PAGINAS`, o modelo de função (celular fixo que troca de tela) e o de equipes. Mensagem do WhatsApp de Equipes: "Oi! Quero saber do plano para equipes."
- [ ] **Passo 4: conferir cada promessa com o app.** Para cada frase de `conteudo.mjs`, ache o comportamento na ficha de `docs/modulos/` e no código da main. Riscos conhecidos:

| Texto | O que confirmar | Se não valer em produção |
|---|---|---|
| link, código no WhatsApp e lista de espera | a ficha `agendamento-online.md` (10/12) diz que as migrations 0130 e 0132 ainda não estavam em produção | tirar `/agendamento-online` de `PAGINAS` e os cartões que apontam para ela, e avisar o Fernando |
| sinal pelo Mercado Pago ou chave Pix ao agendar | se o PR 480 ("Pedir sinal") foi juntado | falar só do que está no ar |
| "Ao concluir com os produtos usados, o estoque baixa" | baixa ao concluir | reescrever |
| "Das 21h às 6h, nada é enviado" | janela de silêncio | usar o valor do código |
| pacote por link, horário fixo, crédito ou devolução | carteira e pacotes | reescrever |
| resumo de domingo e clima no aviso da manhã | avisos do dono | reescrever |

  Registrar o resultado, com o arquivo que comprova cada linha, na descrição do PR.
- [ ] **Passo 5:** `pnpm site:paginas`, `pnpm vitest run tests/unit/site-` e `pnpm site:conferir` → tudo passa.
- [ ] **Passo 6:** commit `feat(site): páginas por profissão e por função`.
