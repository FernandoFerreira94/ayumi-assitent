# Fase 4: fora do app

## PR 1: site
- [ ] Endereços próprios, `/en/` e `/es/` em bubbly.app.br: aqui o idioma entra no endereço, porque o site precisa do Google. Gerar pelas ferramentas que já montam o site (`scripts/site-*.mjs`), não copiar HTML.
- [ ] Começar por `index.html`; as páginas por segmento só se houver busca. `hreflang` nos três, `sitemap.xml` atualizado e troca de idioma no rodapé. Sem redirecionar sozinho.
- [ ] Preço em R$, com "available in Brazil" / "disponible en Brasil".
- [ ] Conferir com `pnpm site:conferir`.

## PR 2: Termos e Privacidade
- [ ] Versões `en` e `es` com a frase no topo: a versão em português é a que vale. O login aponta para a versão do idioma.
- [ ] O Fernando aprova o texto antes de publicar.

## PR 3: apps das lojas
- [ ] iPhone: `InfoPlist.strings` em `pt-BR`, `en` e `es` para os textos de localização, rosto e contatos; `CFBundleLocalizations`. Android: `values-en` e `values-es`.
- [ ] Siri e widget: textos pelo idioma do aparelho.
- [ ] Ficha das lojas nos três idiomas. Exige versão nova do app: só enviar depois da resposta da Apple sobre a migração da conta, com o ok do Fernando.
