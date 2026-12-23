/*
 * Monta o HTML das páginas novas do site. Funções puras: texto entra, string sai.
 * As seções (secao*) são reaproveitadas pelas páginas que já existem (início e barbearia).
 * Classes novas ficam todas sob `.pg` (css/paginas.css) para não vazar para home.css.
 */
import { readFileSync } from "node:fs";

// Caminhos relativos à raiz do repositório: os scripts e os testes rodam de lá.
import { PROFISSOES, FUNCOES, EQUIPES, ORDEM, R, row, tag } from "./conteudo.mjs";

const MASC = JSON.parse(readFileSync("site/src/mascotes.json", "utf8"));
const INDEX = readFileSync("site/public/index.html", "utf8");

const SITE = "https://bubbly.app.br";
const LOGIN = "https://app.bubbly.app.br/login";
const VERSAO_CSS = 6;
const VERSAO_JS = 6;

/* ---------- peças pequenas ---------- */

// Os SVGs vêm com ids iguais (_R_0_...). Cada uso na página leva um prefixo próprio, senão os ids se repetem.
let uid = 0;
const masc = (k) => `<span class="masc" data-mascot="${k}" aria-hidden="true">${MASC[k].replace(/_R_0_/g, `m${++uid}_`)}</span>`;

// Palavra curta não fica sozinha no fim da linha.
const juntar = (t) =>
  t.split(" ").reduce((a, w, i) => {
    const g = a[a.length - 1];
    const p = g && g[g.length - 1][0];
    if (p && g.length < 2 && p.length < 4 && !/[.?!]$/.test(p)) g.push([w, i]);
    else a.push([[w, i]]);
    return a;
  }, []);

/** Título cujas palavras sobem uma vez. O texto inteiro fica em `.sr` para leitor de tela e sem JavaScript. */
const kt = (t) =>
  `<span class="sr">${t}</span><span class="kt" aria-hidden="true">${juntar(t)
    .map((g) => `<span class="nb">${g.map(([w, i]) => `<span class="w"><i style="--i:${i}">${w}</i></span>`).join(" ")}</span>`)
    .join(" ")}</span>`;

/** Frase que acende palavra por palavra; a última sai na cor do tema. Sem JavaScript fica toda acesa. */
const kar = (t) => `<span class="kar">${t.split(" ").map((w, i, a) => `<i${i === a.length - 1 ? ' class="cor"' : ""}>${w}</i>`).join(" ")}</span>`;

// Seta dos botões e dos cartões; só enfeite.
const SETA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>';
const botaoTestar = () => `<a class="btn p" href="${LOGIN}">Testar grátis<span class="seta" aria-hidden="true">${SETA}</span></a>`;

// O plano Empresa não está à venda (plans.json): a página de equipes leva ao WhatsApp, nunca ao cadastro.
const WHATSAPP_EQUIPES = `https://wa.me/5512992184940?text=${encodeURIComponent("Oi! Quero saber do plano para equipes.")}`;
const botaoWhatsApp = () => `<a class="btn p" href="${WHATSAPP_EQUIPES}">Falar no WhatsApp<span class="seta" aria-hidden="true">${SETA}</span></a>`;

/* ---------- seções ---------- */

/** Cena 3D grande da profissão (a mesma da abertura), com título próprio. Para páginas que já têm h1. */
export function secaoCena(p) {
  if (!p.cenaTitulo) throw new Error(`secaoCena: ${p.chave} sem cenaTitulo`);
  return `<section class="pg cenax" id="cena" data-mascot="${p.mascote}"><h2>${p.cenaTitulo}</h2>${palco(p)}</section>`;
}

function palco(p) {
  return `<div class="stagew"><div class="stage"></div><div class="m3 cena" data-s3="${p.chave}">${masc(p.mascote)}</div></div>`;
}

/** O texto que acende com a rolagem. Um trecho entre *asteriscos* ganha o marca-texto. */
export function secaoTexto(texto) {
  const partes = texto.split("*");
  if (partes.length % 2 === 0) throw new Error(`secaoTexto: asterisco sem par em "${texto}"`);
  const total = texto.replaceAll("*", "").split(" ").length;
  let i = 0;
  const palavra = (w) => `<span style="--k:${Math.round((i++ / total) * 86)}">${w}</span>`;
  const html = partes
    .map((parte, n) => {
      const palavras = parte.trim().split(" ").filter(Boolean).map(palavra).join(" ");
      return n % 2 ? `<mark>${palavras}</mark>` : palavras;
    })
    .filter(Boolean)
    .join(" ");
  return `<section class="pg litbox" id="texto"><p class="lit">${html}</p></section>`;
}

/** O dia que anda para o lado, com o mascote junto. Sem JavaScript rola com o dedo. */
export function secaoDia(p, id) {
  return `<section class="pg hs" id="${id}" data-mascot="${p.mascote}"><div class="hs-in" tabindex="0" role="region" aria-label="${p.dt}"><h2>${p.dt}</h2><div class="trilho"><div class="m3 rola" data-r3="${p.mascote}">${masc(p.mascote)}</div></div><ol class="track">${p.day
    .map((d) => `<li class="mo"><time>${d[0]}</time><h3>${d[1]}</h3><div class="ui">${d[2]}</div></li>`)
    .join("")}</ol></div></section>`;
}

/** Caderno x Bubbly: começa nos dois lados, a pessoa arrasta para comparar. */
export function secaoCaderno(p) {
  return `<section class="pg cmpx" id="caderno" data-mascot="${p.mascote}"><h2>Do caderno para o Bubbly, no mesmo dia.</h2><div class="cs"><div class="note">${p.note.map((n) => `<p>${n}</p>`).join("")}</div><div class="appx"><div class="list">${p.app
    .map((a) => row(a[0], a[1], tag(a[2], /atras|precisa/i.test(a[2]))))
    .join("")}</div></div><input type="range" min="0" max="100" value="50" aria-label="Comparar o caderno com o Bubbly"><span class="h" aria-hidden="true"></span></div></section>`;
}

function secaoServicos(p) {
  return `<section class="pg mq" aria-label="Serviços: ${p.sv.join(", ")}">${[p.sv, [...p.sv].reverse()]
    .map((s) => `<div aria-hidden="true">${[...s, ...s].map((x) => `<span>${x}</span>`).join("")}</div>`)
    .join("")}</section>`;
}

function secaoCartoes(p) {
  return `<section class="pg sk"><h2>O que muda na sua rotina.</h2><ol>${p.cards
    .map((c, i) => {
      const [chave, texto] = R[c[3]];
      return `<li style="--n:${i}"><article class="card"><div><h3>${c[0]}</h3><p class="d">${c[1]}</p><a class="more" href="/${FUNCOES[chave].slug}">${texto}</a></div><div>${c[2]}</div></article></li>`;
    })
    .join("")}</ol></section>`;
}

function secaoFecho(p, outras) {
  const botao = p.chave === "equipes" ? botaoWhatsApp() : botaoTestar();
  const titulo = p.chave in PROFISSOES ? "Veja como fica em outra profissão" : "Veja como fica na sua profissão";
  const cartoes = outras
    .map((o) => `<a class="outra" href="${o.href}" data-mascot="${o.mascote}"><span class="palco">${masc(o.mascote)}</span><b>${o.nome}</b><em>Ver a página ${SETA}</em></a>`)
    .join("");
  // Cinco por linha; nas páginas com as seis opções, seis (uma linha só, sem cartão sobrando).
  return `<section class="pg fecho"><div class="m3 fim3" data-p3="${p.mascote}" data-w="1">${masc(p.mascote)}</div><h2>${kar(p.end)}</h2>${botao}<nav class="others" aria-label="Outras páginas"><h3>${titulo}</h3><div class="outras" style="--col:${Math.max(5, outras.length)}">${cartoes}</div></nav></section>`;
}

/** Escolha da profissão em bolhas (início). */
export function secaoProfissoes() {
  const itens = [...ORDEM.map((k) => PROFISSOES[k]), EQUIPES];
  // Três de cada lado, em arco: os do meio um pouco mais para fora. Ímpares da lista ficam à direita.
  const XY = [[15, 17], [85, 17], [9, 50], [91, 50], [15, 83], [85, 83]];
  return `<section class="pg home" id="profissoes"><div class="mid"><h2>Feito para quem faz unha, cabelo, cílios, estética e barba</h2><p class="lead">O Bubbly lembra seus clientes pelo WhatsApp, entende a resposta e cuida da agenda. Escolha a sua profissão e veja como fica no seu dia.</p></div><nav class="bubs" aria-label="Escolha a sua profissão">${itens
    .map(
      ({ slug, mascote: m, curto, nome, who, resumo }, i) =>
        `<a class="bub${i % 2 ? " dir" : ""}" href="/${slug}" data-mascot="${m}" style="--x:${XY[i][0]}%;--y:${XY[i][1]}%;--t:${5 + i * 0.6}s" aria-labelledby="bn-${slug}" aria-describedby="bd-${slug}"><span class="m3" data-p3="${m}" data-b="1">${masc(m)}</span><b id="bn-${slug}">${curto ?? nome}</b><span class="peek" id="bd-${slug}"><small>${who}</small><span>${resumo}</span><em aria-hidden="true">Ver como fica ${SETA}</em></span></a>`,
    )
    .join("")}</nav></section>`;
}

/** As quatro funções, em sanfona. */
export function secaoFuncoes() {
  const cores = [["var(--primary)", "#fff"], ["#ffd9e3", "#4a1026"], ["#17142b", "#fff"], ["#dff3ea", "#0c3a27"]];
  return `<section class="pg acc" id="funcoes"><h2>Quatro coisas que saem da sua mão.</h2><div class="waves">${Object.values(FUNCOES)
    .map(
      (f, i) =>
        `<div class="wv${i ? "" : " on"}" style="--c1:${cores[i][0]};--c2:${cores[i][1]}"><button type="button" aria-expanded="${!i}" aria-label="${f.nome}"></button><span class="lb" aria-hidden="true">${f.nome}</span><div class="in"><div><h3>${f.nome}</h3><p class="d">${f.s}</p><a class="btn s" style="color:#17142b" href="/${f.slug}">Ver como funciona</a></div><div class="uix">${f.st[1][2].replace(/<h4>.*?<\/h4>/, "").replace(/<div class="fim">.*?<\/div>/, "")}</div></div></div>`,
    )
    .join("")}</div></section>`;
}

/* ---------- partes que entram nas páginas que já existiam ---------- */

// Texto que acende no início. Frases conferidas com o app (lembrete, resposta lida, vaga, financeiro): promessas-conferidas.md.
const TEXTO_INICIO =
  "Você não abriu um negócio para passar a noite confirmando horário. O Bubbly manda o lembrete, lê a resposta, mostra a vaga que abriu e o dinheiro do mês. *O seu trabalho volta a ser só o seu trabalho.*";

/** Início: escolha da profissão e texto que acende (entre #hero e #dia). */
export function parteProfissoes() {
  uid = 0;
  return `${secaoProfissoes()}\n${secaoTexto(TEXTO_INICIO)}`;
}

/** Início: as quatro funções (entre #extras e #reels). */
export function parteFuncoes() {
  uid = 0;
  return secaoFuncoes();
}

/** Barbearia: cena da cadeira, o dia de sexta e a comparação com o caderno (antes de #passos). */
export function parteBarbearia() {
  uid = 0;
  const p = PROFISSOES.barbearia;
  return [secaoCena(p), secaoDia(p, "sexta"), secaoCaderno(p)].join("\n");
}

/* ---------- página ---------- */

/** Recorta do index.html um bloco que as páginas novas repetem, apontando as âncoras para o início. */
function recorte(abre, fecha, nome) {
  const i = INDEX.indexOf(abre);
  const j = INDEX.indexOf(fecha, i);
  if (i < 0 || j < 0) throw new Error(`site/public/index.html: não achei ${nome} (${abre} … ${fecha}). A página nova depende dele.`);
  return INDEX.slice(i, j + fecha.length).replace(/href="#/g, 'href="/#');
}

const RODAPE = () => recorte('<footer class="ft"', "</footer>", "o rodapé");

/* ---------- topo e menu ---------- */

// Links de seção do topo de cada página. Nas páginas novas as seções são as do início.
const SECOES = {
  index: [["#dia", "Um dia"], ["#passos", "Como funciona"], ["#recursos", "Recursos"], ["#reels", "Vídeos"], ["#planos", "Planos"]],
  barbearia: [["#passos", "Como funciona"], ["#recursos", "Recursos"], ["#reels", "Vídeos"], ["#planos", "Planos"], ["#duvidas", "Dúvidas"]],
};
SECOES.novas = SECOES.index.map(([h, n]) => ["/" + h, n]);

const PARA_QUEM = () => [...ORDEM.map((k) => PROFISSOES[k]), EQUIPES];
const O_QUE_FAZ = () => Object.values(FUNCOES);

// O mascote do menu leva ids próprios (mn…): o início e a barbearia já têm SVGs com outros ids.
let uidMenu = 0;
const mascMenu = (k) => `<span class="masc" data-mascot="${k}" aria-hidden="true">${MASC[k].replace(/_R_0_/g, `mn${++uidMenu}_`)}</span>`;

/** Marca o trecho para o gerador reescrever só o que está entre as marcas, sem tocar no resto da página. */
const marcar = (nome, html) => `<!--${nome}-->${html}<!--/${nome}-->`;

/** Botões que entram no .seg-nav, antes dos links de seção. São <button>: o script do topo trata todo `.seg-nav a` como âncora de seção. */
export function menuBotoes() {
  return marcar(
    "menu-botoes",
    ["pro", "res"]
      .map((c, i) => `<button type="button" class="mn-b" data-p="${c}" aria-expanded="false" aria-haspopup="true" aria-controls="mn-${c}">${["Para quem", "O que faz"][i]}</button>`)
      .join(""),
  );
}

/**
 * Painel do computador, tela cheia do celular e botão do celular. Vai logo depois do </header>.
 * @param {string} [atual] "index", "barbearia" ou o slug da página nova (marca a página e escolhe os links de seção)
 */
export function menuPaineis(atual = "") {
  const aqui = (slug) => (atual === slug ? ' aria-current="page"' : "");
  const item = (o, d) => `<a class="mn-i" href="/${o.slug}"${aqui(o.slug)}>${mascMenu(o.mascote)}<span><b>${o.nome}</b>${d ? `<small>${d}</small>` : ""}</span></a>`;
  const grande = (o) => `<a class="mn-big" href="/${o.slug}"${aqui(o.slug)}>${mascMenu(o.mascote)}<span>${o.nome}</span></a>`;
  const secoes = SECOES[atual] ?? SECOES.novas;
  const pro = PARA_QUEM();
  const res = O_QUE_FAZ();
  return marcar(
    "menu-paineis",
    `<div class="mn mn-pop" aria-label="Menu">
<div class="mn-pane pro" id="mn-pro" data-p="pro" inert>${pro.map((o) => item(o)).join("")}</div>
<div class="mn-pane res" id="mn-res" data-p="res" inert>${res.map((o) => item(o, o.s.split(". ")[0].replace(/\.$/, ""))).join("")}</div>
</div>
<button type="button" class="mn-burger" aria-label="Abrir o menu" aria-expanded="false"><i></i></button>
<div class="mn mn-full" role="dialog" aria-modal="true" aria-label="Menu" inert>
<button type="button" class="mn-x" aria-label="Fechar o menu">×</button>
<h2>Para quem</h2>${pro.map(grande).join("")}
<h2>O que faz</h2>${res.map(grande).join("")}
<h2>Nesta página</h2>${secoes.map(([h, n]) => `<a class="mn-big sec" href="${h}">${n}</a>`).join("")}
<a class="btn btn-tint" href="${LOGIN}">Testar grátis</a>
</div>`,
  );
}

const TOPO = (atual) => `<header class="top gut" id="top"><div class="seg">
<div class="seg-logo seg-p"><a href="/" class="word" style="font-size:26px" aria-label="Bubbly, início">bubbly</a></div>
<nav class="seg-nav seg-p glass" aria-label="Seções"><span class="seg-ind" aria-hidden="true"></span>${menuBotoes()}${SECOES.novas.map(([h, n]) => `<a href="${h}">${n}</a>`).join("")}</nav>
<div class="seg-r seg-p"><a class="enter" href="${LOGIN}">Entrar</a><a class="btn btn-tint" href="${LOGIN}">Testar grátis</a></div>
</div></header>
${menuPaineis(atual)}`;

function pagina({ p, corpo }) {
  const url = `${SITE}/${p.slug}`;
  const ld = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Bubbly", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: p.nome, item: url },
    ],
  };
  return `<!doctype html>
<html lang="pt-BR" data-mascot="${p.mascote}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${p.titulo}</title>
<meta name="description" content="${p.descricao}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#f8f7fc">
<meta name="color-scheme" content="light">
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="Bubbly">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${p.titulo}">
<meta property="og:description" content="${p.descricao}">
<meta property="og:image" content="${SITE}/og.png?v=2">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Bubbly: a Bolha lembra, você só atende">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:wght@900&family=Quicksand:wght@500;600;700&family=JetBrains+Mono:wght@500;700&display=swap">
<link rel="stylesheet" href="/css/site.css?v=9">
<link rel="stylesheet" href="/css/home.css?v=6">
<link rel="stylesheet" href="/css/mascotes.css?v=${VERSAO_CSS}">
<link rel="stylesheet" href="/css/paginas.css?v=${VERSAO_CSS}">
<link rel="stylesheet" href="/css/menu.css?v=${VERSAO_CSS}">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<script src="/js/transicao.js?v=${VERSAO_JS}"></script>
</head>
<body>
<a class="skip" href="#conteudo">Pular para o conteúdo</a>
${TOPO(p.slug)}
<main id="conteudo" class="pgm">
${corpo}
</main>
${RODAPE()}
<script src="/js/lugar3d.js?v=${VERSAO_JS}" defer></script>
<script src="/js/paginas.js?v=${VERSAO_JS}" defer></script>
<script src="/js/menu.js?v=${VERSAO_JS}" defer></script>
</body>
</html>
`;
}

/**
 * Página de uma profissão. `outras`: páginas que já existem, para a lista do fecho ([{ href, nome }]).
 * Ordem: abertura, texto, dia, caderno, serviços, cartões, fecho.
 */
export function paginaProfissao(p, outras = []) {
  uid = 0;
  const abertura = `<section class="pg hero"><div><h1>${kt(p.h)}</h1><p class="lead">${p.s}</p><div class="acoes">${botaoTestar()}<a class="btn s" href="#${p.diaId}">Ver um dia inteiro</a></div></div>${palco(p)}</section>`;
  const corpo = [abertura, secaoTexto(p.lit), secaoDia(p, p.diaId), secaoCaderno(p), secaoServicos(p), secaoCartoes(p), secaoFecho(p, outras)].join("\n");
  return pagina({ p, corpo });
}

/**
 * Página de uma função (agendamento, lembretes, sinal, financeiro). Ordem: abertura, passos com o celular fixo, fatos, fecho.
 * O celular só aparece ao lado a partir de 861 px; no celular cada passo traz a sua própria tela.
 */
export function paginaFuncao(f, outras = []) {
  uid = 0;
  const abertura = `<section class="pg hero fnh"><div><h1>${kt(f.h)}</h1><p class="lead">${f.s}</p><div class="acoes">${botaoTestar()}</div></div>${palco(f)}</section>`;
  const passos = `<section class="pg passos"><ol class="col">${f.st
    .map((s, i) => `<li class="stp" data-i="${i}"><h2>${s[0]}</h2><p>${s[1]}</p><div class="ph" aria-hidden="true"><div class="sc1 on">${s[2]}</div></div></li>`)
    .join("")}</ol><div class="pin" aria-hidden="true"><div class="ph">${f.st.map((s, i) => `<div class="sc1${i ? "" : " on"}">${s[2]}</div>`).join("")}</div></div></section>`;
  const fatos = `<ul class="pg facts">${f.f.map((x) => `<li><b>${x[0]}</b><span>${x[1]}</span></li>`).join("")}</ul>`;
  return pagina({ p: f, corpo: [abertura, passos, fatos, secaoFecho(f, outras)].join("\n") });
}

/** Equipes: plano Empresa, sempre "Em breve" enquanto `available` for falso em plans.json. */
export function paginaEquipes(e, outras = []) {
  uid = 0;
  const abertura = `<section class="pg hero turma"><div><span class="soon">Em breve</span><h1>${kt(e.h)}</h1><p class="lead">${e.s}</p><div class="acoes">${botaoWhatsApp()}</div></div>${palco(e)}</section>`;
  const fatos = `<ul class="pg facts">${e.f.map((x) => `<li><b>${x[0]}</b><span>${x[1]}</span></li>`).join("")}</ul>`;
  return pagina({ p: e, corpo: [abertura, fatos, secaoFecho(e, outras)].join("\n") });
}
