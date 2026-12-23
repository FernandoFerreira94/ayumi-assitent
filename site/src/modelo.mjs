/*
 * Monta o HTML das páginas novas do site. Funções puras: texto entra, string sai.
 * As seções (secao*) são reaproveitadas pelas páginas que já existem (início e barbearia).
 * Classes novas ficam todas sob `.pg` (css/paginas.css) para não vazar para home.css.
 */
import { readFileSync } from "node:fs";

// Caminhos relativos à raiz do repositório: os scripts e os testes rodam de lá.
import { PROFISSOES, FUNCOES, EQUIPES, ORDEM, R, TELAS } from "./conteudo.mjs";

const MASC = JSON.parse(readFileSync("site/src/mascotes.json", "utf8"));
const INDEX = readFileSync("site/public/index.html", "utf8");

const SITE = "https://bubbly.app.br";
const LOGIN = "https://app.bubbly.app.br/login";
const VERSAO_CSS = 9;
const VERSAO_JS = 9;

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

/* ---------- o celular com o app ---------- */

// Cores da primeira linha de cada captura (medidas nas imagens), para a barra de status emendar sem risco visível.
const CLARO = {
  bolha: "#e8e3fe #ece9ff #fefdff #fefdff",
  cachos: "#f4dde0 #f6e4e3 #fef9f8 #fef9f8",
  franja: "#e8ddea #ece4f0 #fcf9fc #fcf9fc",
  gatinho: "#dee2f7 #e3e7fa #f9fafe #f9fafe",
  rabo: "#d6e9e7 #ddedec #f9fbfa #f9fbfa",
  topete: "#daddf1 #dfe4f4 #f6faff #f8f9fd",
};
// Telas com uma folha aberta por cima (o fundo do app fica escurecido) e as que começam no meio de uma rolagem.
const TOPO_TELA = {
  "bolha/despesas": "#e8e3ff #d0c8fd #ded9fd #fdfcff", "bolha/estoque": "#e5e0ff #f6f4ff #fefefe #fcfbfe",
  "bolha/extrato": "#adaabe #b1aebf #bebdc0 #bebdc0", "bolha/mensagem": "#adaabe #b1aebf #bebdc0 #bebdc0",
  "bolha/pedir-sinal": "#716f7b #73727b #7b7b7b #7b7b7b", "bolha/retorno": "#e8e3fe #eeeaff #fefefe #fefdff",
  "bolha/servicos-mes": "#e3defd #f6f4ff #fefefc #f9f8fd", "bolha/sinal": "#a29fb2 #a5a3b1 #b0afb2 #b0afb2",
  "bolha/vender-pacote": "#797785 #7b7986 #858585 #858585",
  "cachos/estoque": "#f0d8dc #fce8e5 #fde7e5 #f9f4f6", "cachos/novo": "#aa999a #ab9e9e #b0aeaf #b0aeaf",
  "cachos/pacote": "#b7a4a6 #b7a9a9 #bdbbbb #bdbbbb", "cachos/retorno": "#f4dde0 #fef7f9 #ffffff #fef9f8",
  "cachos/sinal": "#ab999a #ab9e9e #b0aeaf #b0aeaf",
  "franja/estoque": "#e6daec #f7f1f7 #fcfbfe #faf6fc", "franja/pacote": "#b0a5b2 #b2aab4 #bdbabd #bdbabd",
  "franja/sinal": "#a39ba4 #a49ea7 #afaeb1 #afaeb1",
  "gatinho/estoque": "#d8dbf5 #e6eafd #e4eafc #f4f5fc", "gatinho/retorno": "#dee2f7 #f5f6ff #ffffff #f9fafe",
  "gatinho/sinal": "#9a9eac #9fa1ae #afaeb1 #afaeb1",
  "rabo/estoque": "#d6e5e7 #eff5f5 #fcfbfc #f6f8fa", "rabo/extrato": "#a0aeac #a6b1b0 #babcbb #babcbb",
  "rabo/mensagem": "#a0aeac #a6b1b0 #babcbb #babcbb", "rabo/pacote": "#a0aeac #a6b1b0 #babcbb #babcbb",
  "rabo/sinal": "#98a1a0 #9aa6a4 #adafaf #adafaf",
};
// O link público do cliente usa sempre o tema da Bolha.
const topoDe = (tema, tela) => TOPO_TELA[`${tema}/${tela}`] ?? CLARO[tela.startsWith("link") ? "bolha" : tema];

// Sinal, wi-fi e bateria da barra de status (desenho próprio, na cor do texto).
const ICONES_STATUS = '<svg viewBox="0 0 66 14" fill="currentColor" aria-hidden="true"><path d="M1 9h3v4H1zM6 7h3v6H6zM11 4h3v9h-3zM16 1h3v12h-3z"/><path d="M31 3.2c2.9 0 5.5 1.1 7.4 2.9l-1.6 1.7a8.3 8.3 0 0 0-11.6 0l-1.6-1.7A10.6 10.6 0 0 1 31 3.2zm0 4c1.8 0 3.3.7 4.5 1.8L31 13.6 26.5 9a6.5 6.5 0 0 1 4.5-1.8z"/><rect x="43" y="1.5" width="19" height="11" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".45"/><rect x="45" y="3.5" width="14" height="7" rx="1.6"/><path d="M63.5 5v4c1-.3 1.7-1 1.7-2s-.7-1.7-1.7-2z" opacity=".5"/></svg>';
const statusBar = () => `<div class="fone-st" aria-hidden="true"><b>10:20</b><span class="ilha"></span>${ICONES_STATUS}</div>`;
const moldura = (tela) => `<div class="fone"><div class="fone-c">${tela}</div></div>`;

/**
 * Celular com uma captura real do app: site/public/img/app/<tema>/<tela>.webp (780x1688, feitas por scripts/site-telas.mjs).
 * @param {string} alt o que a tela mostra; "" nas repetições só de enfeite
 * @param {{topo?: string}} [opcoes] as quatro cores da barra de status, quando a captura nova não bater com a tabela
 */
export function telaApp(tema, tela, alt, opcoes) {
  return moldura(miolo(tema, tela, alt, opcoes));
}

/** O que vai dentro do aparelho: barra de status e captura. */
function miolo(tema, tela, alt, { topo = topoDe(tema, tela) } = {}) {
  const [a, b, c, d] = topo.split(" ");
  return `<div class="fone-t" style="--topo:linear-gradient(90deg,${a},${b} 25%,${c} 75%,${d})">${statusBar()}<img src="/img/app/${tema}/${tela}.webp" alt="${alt}" width="780" height="1688" loading="lazy" decoding="async"></div>`;
}

// Telas que passam no celular do "antes e depois", na ordem: [captura, nome mostrado embaixo do aparelho].
const CARROSSEL = [["painel", "Painel"], ["agenda", "Agenda"], ["retorno", "Clientes"], ["financeiro", "Financeiro"], ["estoque", "Estoque"], ["link", "Seu link"]];

/** Um aparelho só, com as telas passando dentro. Sem JavaScript rola com o dedo; os pontinhos e o avanço vêm de js/paginas.js. */
const carrossel = (tema) =>
  moldura(`<div class="carro" tabindex="0" role="group" aria-roledescription="carrossel" aria-label="Telas do Bubbly">${CARROSSEL.map(([t, nome]) => miolo(tema, t, TELAS[t]).replace("<div ", `<div data-nome="${nome}" `)).join("")}</div>`);

/** A conversa como o cliente vê no WhatsApp dele: não é tela do Bubbly, por isso é desenhada em HTML. `out` é o que o cliente escreveu. */
function telaZap(msgs, alt) {
  const tiques = '<svg viewBox="0 0 16 11" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M1 6l3 3 6-8M7 8.5l1 1 6-8"/></svg>';
  const baloes = msgs.map(([lado, texto, hora]) => `<p class="${lado}">${texto}<small>${hora}${lado === "out" ? tiques : ""}</small></p>`).join("");
  const desc = alt ? `role="img" aria-label="${alt}"` : 'aria-hidden="true"';
  return moldura(
    `<div class="fone-t wpp" ${desc}>${statusBar()}<div class="wpp-top"><i class="volta"></i><i class="foto">L</i><span><b>Studio da Lia</b><small>online</small></span></div><div class="wpp-chat"><div class="nota">As mensagens e ligações são protegidas com a criptografia de ponta a ponta.</div><em>Hoje</em>${baloes}</div><div class="wpp-campo"><span>Mensagem</span><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></i></div></div>`,
  );
}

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

/** Parte do dia de um horário "HH:MM": decide a cor do cartão. */
const parteDoDia = (hora) => (hora < "12:00" ? "manha" : hora < "18:30" ? "tarde" : "noite");
// O céu atrás do dia: paginas.js move o sol e a lua e muda as cores conforme o relógio.
const CEU = '<div class="ceu" aria-hidden="true"><i class="estrelas"></i><i class="sol"></i><i class="lua"></i><i class="nuvem"></i><i class="nuvem"></i></div>';

/** O dia que anda para o lado, com o mascote pulando de cartão em cartão. Sem JavaScript rola com o dedo. */
export function secaoDia(p, id) {
  const titulo = p.dt.replace(/(segunda|terça|quarta|quinta|sexta|sábado|domingo)/, '<em>$1</em>');
  return `<section class="pg hs" id="${id}" data-mascot="${p.mascote}"><div class="hs-in" tabindex="0" role="region" aria-label="${p.dt}">${CEU}<h2>${titulo}</h2><p class="relogio" aria-hidden="true"><b>${p.day[0][0]}</b><span></span></p><div class="pista"><div class="m3 rola" data-r3="${p.mascote}">${masc(p.mascote)}</div><ol class="track">${p.day
    .map((d) => `<li class="mo ${parteDoDia(d[0])}"><time>${d[0]}</time><h3>${d[1]}</h3><div class="ui">${d[2]}</div></li>`)
    .join("")}</ol></div><div class="pontos" aria-hidden="true">${p.day.map(() => "<i></i>").join("")}</div></div></section>`;
}

// Círculo a caneta em volta da dúvida e os rabiscos do caderno.
const CIRCULO = '<svg class="circulo" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M26 46C-6 34 14 8 82 5c66-3 120 8 112 28-7 19-84 26-134 20C30 49 14 36 34 20"/></svg>';
const RABISCOS = '<svg class="rabiscos" viewBox="0 0 120 70" fill="none" aria-hidden="true"><path d="M8 48c6-18 18 14 24-2s14 12 20-4 12 14 18-2"/><path d="M96 12l4 9 10 1-8 6 3 10-9-5-9 5 3-10-8-6 10-1z"/><path d="M66 62c14 4 30 0 44-10m0 0l-11 1m11-1l-3 10"/></svg>';

/** Caderno x Bubbly: o caderno rabiscado de um lado, as telas de verdade passando no celular do outro. */
export function secaoCaderno(p) {
  const linhas = p.note.map((n, i) => `<p class="${i === 2 ? "duvida" : ""}" style="--i:${i}"><span>${n}</span>${i === 2 ? CIRCULO : ""}</p>`).join("");
  const baloes = p.baloes.map(([titulo, det], i) => `<li style="--i:${i}"><i></i><span><b>${titulo}</b><small>${det}</small></span></li>`).join("");
  return `<section class="pg cmpx roxo" id="caderno" data-mascot="${p.mascote}"><h2>Do caderno para o Bubbly, no mesmo dia.</h2><div class="ad"><figure class="caderno"><figcaption>Antes, no caderno</figcaption><div class="folha">${linhas}${RABISCOS}</div></figure><figure class="agora"><figcaption>Agora, no Bubbly</figcaption><div class="cel">${carrossel(p.mascote)}<ul class="baloes">${baloes}</ul></div></figure></div></section>`;
}

function secaoCartoes(p) {
  return `<section class="pg sk"><h2>O que muda na sua rotina.</h2><ol>${p.cards
    .map(([titulo, texto, fn, tela]) => {
      const [chave, link] = R[fn];
      return `<li><article class="card"><div class="tx"><h3>${titulo}</h3><p class="d">${texto}</p><a class="more" href="/${FUNCOES[chave].slug}">${link}${SETA}</a></div><div class="sai">${telaApp(p.mascote, tela, TELAS[tela])}</div></article></li>`;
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

// Ícone da faixa fechada de cada função.
const ICONE_FN = {
  "agendamento-online": '<path d="M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM4 10h16M8 2.5v3M16 2.5v3"/>',
  lembretes: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4a2 2 0 0 1-2-2zM8 9h8M8 12.5h5"/>',
  "sinal-e-pacotes": '<path d="M3 8a2 2 0 0 1 2-2h12v3M3 8v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2H5a2 2 0 0 1-2-1zM17 14h.01"/>',
  "financeiro-e-estoque": '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
};
const icone = (chave) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONE_FN[chave]}</svg>`;

/** As quatro funções, em sanfona: cada painel é claro, no seu pastel, com o app saindo por baixo. */
export function secaoFuncoes() {
  return `<section class="pg acc" id="funcoes"><h2>Quatro coisas que saem da sua mão.</h2><div class="waves">${Object.values(FUNCOES)
    .map(
      (f, i) =>
        `<div class="wv w${i}${i ? "" : " on"}"><button type="button" aria-expanded="${!i}" aria-label="${f.nome}"></button><span class="lb" aria-hidden="true"><i class="ic">${icone(f.chave)}</i><b>${f.nome}</b></span><div class="in"><div class="tx"><h3>${f.nome}</h3><p class="d">${f.s}</p><a class="btn s" href="/${f.slug}">Ver como funciona</a></div><div class="sai">${telaApp("bolha", f.capa, TELAS[f.capa])}</div></div></div>`,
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
<meta property="og:image:alt" content="Bubbly: agenda, clientes e lembretes do seu estúdio">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:wght@900&family=Quicksand:wght@500;600;700&family=JetBrains+Mono:wght@500;700${p.note ? "&family=Caveat:wght@600;700" : ""}&display=swap">
<link rel="stylesheet" href="/css/site.css?v=10">
<link rel="stylesheet" href="/css/home.css?v=8">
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
 * Ordem: abertura, texto, dia, caderno, cartões, fecho.
 */
export function paginaProfissao(p, outras = []) {
  uid = 0;
  const abertura = `<section class="pg hero"><div><h1>${kt(p.h)}</h1><p class="lead">${p.s}</p><div class="acoes">${botaoTestar()}<a class="btn s" href="#${p.diaId}">Ver um dia inteiro</a></div></div>${palco(p)}</section>`;
  const corpo = [abertura, secaoTexto(p.lit), secaoDia(p, p.diaId), secaoCaderno(p), secaoCartoes(p), secaoFecho(p, outras)].join("\n");
  return pagina({ p, corpo });
}

/**
 * Página de uma função (agendamento, lembretes, sinal, financeiro). Ordem: abertura, passos com o celular fixo, fatos, fecho.
 * O celular só aparece ao lado a partir de 861 px; no celular cada passo traz a sua própria tela.
 */
export function paginaFuncao(f, outras = []) {
  uid = 0;
  const abertura = `<section class="pg hero fnh"><div><h1>${kt(f.h)}</h1><p class="lead">${f.s}</p><div class="acoes">${botaoTestar()}</div></div>${palco(f)}</section>`;
  // Tela do passo: captura do app, ou a conversa do cliente. `comAlt` falso nas cópias de enfeite (celular fixo).
  const tela = ([titulo, , t], comAlt) =>
    typeof t === "string" ? telaApp("bolha", t, comAlt ? TELAS[t] : "") : telaZap(t.zap, comAlt ? `Conversa no WhatsApp do cliente: ${titulo.toLowerCase()}` : "");
  const passos = `<section class="pg passos"><ol class="col">${f.st
    .map((s, i) => `<li class="stp" data-i="${i}"><h2>${s[0]}</h2><p>${s[1]}</p><div class="ph">${tela(s, true)}</div></li>`)
    .join("")}</ol><div class="pin" aria-hidden="true"><div class="ph">${f.st.map((s, i) => `<div class="sc1${i ? "" : " on"}">${tela(s, false)}</div>`).join("")}</div></div></section>`;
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
