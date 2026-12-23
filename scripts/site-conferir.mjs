/*
 * Abre o site num navegador de verdade e confere o que um teste de unidade não vê.
 *   pnpm site:conferir [slug,slug] [--fotos <pasta>] [--url <endereço>] [--so pulos]
 * Sem slug, confere as páginas geradas. Sem --url, serve site/public com a CSP e o try_files do Caddyfile. `index` é o início.
 * Para cada página, em 320, 390, 820 e 1440 px, rola até o fim e falha (sai com 1) se:
 *   - houver erro no console ou na página;
 *   - a página rolar para o lado;
 *   - um lugar 3D passar pela tela sem desenhar (classe on3);
 *   - m3.js for pedido mais de uma vez.
 * Depois, com "reduzir movimento": a abertura não se mexe e todo texto das seções novas está visível.
 * No início e na barbearia: cada link de `.seg-nav` leva o topo da seção a até 120 px do topo da janela, e (barbearia) o
 * mascote do dia de sexta pula pelo menos 3 vezes enquanto `#sexta` rola (filmado pelo screencast do Chrome).
 * `--so pulos` roda só essa última conferência. Foto (--fotos) que estoura o tempo é tentada de novo e, se falhar, vira aviso.
 * No fim, o menu: abre e fecha pelo teclado (computador) e por toque (celular); do início para /unhas e de volta, o menu
 * está fechado, a página rola e os lugares 3D à vista desenham.
 */
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { chromium } from "@playwright/test";
import { PAGINAS } from "./site-paginas.mjs";

const RAIZ = "site/public";
const LARGURAS = [320, 390, 820, 1440];
const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".xml": "application/xml", ".txt": "text/plain" };

const args = process.argv.slice(2);
const opcao = (nome) => {
  const i = args.indexOf(nome);
  return i < 0 ? null : args[i + 1];
};
const pasta = opcao("--fotos");
const urlBase = opcao("--url");
const so = opcao("--so");
const ignorar = new Set([opcao("--fotos"), opcao("--url"), so].filter(Boolean));
const pedidas = args.filter((a) => !a.startsWith("--") && !ignorar.has(a)).flatMap((a) => a.split(","));
const slugs = pedidas.length ? pedidas : PAGINAS.map((p) => p.slug);

/** A CSP que o Caddy envia: se a página violar, aparece como erro no console. */
function csp() {
  const m = readFileSync("site/Caddyfile", "utf8").match(/Content-Security-Policy "([^"]+)"/);
  if (!m) throw new Error("site/Caddyfile: sem Content-Security-Policy");
  return m[1];
}

function servir() {
  const politica = csp();
  const contagem = new Map();
  const srv = createServer((req, res) => {
    const caminho = decodeURIComponent(new URL(req.url, "http://x").pathname);
    contagem.set(caminho, (contagem.get(caminho) ?? 0) + 1);
    let arq = normalize(join(RAIZ, caminho));
    if (!arq.startsWith(normalize(RAIZ))) return res.writeHead(403).end();
    if (existsSync(arq) && statSync(arq).isDirectory()) arq = join(arq, "index.html");
    if (!existsSync(arq) && existsSync(`${arq}.html`)) arq = `${arq}.html`;
    if (!existsSync(arq)) return res.writeHead(404).end("não achei");
    res.writeHead(200, { "Content-Type": TIPOS[extname(arq)] ?? "application/octet-stream", "Content-Security-Policy": politica });
    res.end(readFileSync(arq));
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ srv, base: `http://127.0.0.1:${srv.address().port}`, contagem })));
}

/**
 * Foto da página. O WebGL por software às vezes passa dos 30 s do Playwright: tenta de novo com mais tempo e,
 * se ainda assim não vier, relata o aviso e segue (a foto é só para olhar, não é uma conferência).
 */
const avisos = [];
async function foto(page, ctx, caminho, alvo = page) {
  for (const tempo of [60000, 120000]) {
    try {
      return await alvo.screenshot({ ...(caminho ? { path: caminho } : {}), timeout: tempo });
    } catch (e) {
      console.warn(`  aviso ${ctx}: foto ${caminho ?? "(comparação)"} falhou em ${tempo / 1000}s (${String(e.message).split("\n")[0]})`);
    }
  }
  avisos.push(`${ctx}: ${caminho ?? "(comparação)"}`);
  return null;
}

const falhas = [];
const falhar = (ctx, msg) => {
  falhas.push(`${ctx}: ${msg}`);
  console.error(`  FALHA ${ctx}: ${msg}`);
};

// WebGL por software, para o 3D desenhar também sem placa de vídeo.
const lancar = () => chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

async function rolar(page, ctx, fotos) {
  const vistos = new Set();
  const altura = await page.evaluate(() => document.documentElement.scrollHeight);
  const passo = await page.evaluate(() => Math.round(innerHeight * 0.6));
  let n = 0;
  for (let y = 0; y <= altura; y += passo, n++) {
    await page.evaluate((v) => scrollTo(0, v), y);
    await page.waitForTimeout(250);
    // lugares 3D que estão agora na tela
    const na = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll("[data-p3],[data-s3],[data-r3]").forEach((e, i) => {
        const r = e.getBoundingClientRect();
        if (r.width > 0 && r.bottom > 0 && r.top < innerHeight) {
          e.dataset.conf = String(i);
          out.push(i);
        }
      });
      return out;
    });
    for (const i of na) {
      if (vistos.has(i)) continue;
      const ok = await page
        .waitForFunction((k) => document.querySelector(`[data-conf="${k}"]`)?.classList.contains("on3"), i, { timeout: 20000 })
        .then(() => true)
        .catch(() => false);
      if (!ok) {
        const d = await page.evaluate((k) => {
          const e = document.querySelector(`[data-conf="${k}"]`);
          return `${e.className} ${Object.keys(e.dataset).filter((x) => x.endsWith("3")).join(",")}`;
        }, i);
        falhar(ctx, `lugar 3D sem on3 depois de passar pela tela (${d})`);
      }
      vistos.add(i);
    }
    if (fotos) await foto(page, ctx, join(fotos, `${ctx.replace(/[ :/]+/g, "-")}-${String(n).padStart(2, "0")}.png`));
  }
  return vistos.size;
}

async function conferirPagina(browser, base, slug, largura, contagem) {
  const ctx = `${slug} ${largura}px`;
  const contexto = await browser.newContext({ viewport: { width: largura, height: largura >= 820 ? 900 : 800 } });
  const page = await contexto.newPage();
  page.on("console", (m) => m.type() === "error" && falhar(ctx, `console: ${m.text()}`));
  page.on("pageerror", (e) => falhar(ctx, `erro na página: ${e.message}`));
  contagem.clear();
  await page.goto(`${base}/${slug === "index" ? "" : slug}`, { waitUntil: "load" });
  await page.waitForTimeout(600);
  const lugares = await rolar(page, ctx, pasta);
  // cartão com transition no CSS + gsap.from ficava parado fora do lugar, em cima das etiquetas de baixo
  await page.evaluate(() => { const e = document.querySelector(".rec .tile"); if (e) scrollTo(0, e.getBoundingClientRect().top + scrollY - 200); });
  await page.waitForTimeout(1800);
  const fora = await page.evaluate(() => [...document.querySelectorAll(".rec .tile")].filter((e) => !["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(getComputedStyle(e).transform)).length);
  if (fora) falhar(ctx, `${fora} cartão(ões) de Recursos fora do lugar depois da entrada`);
  const larg = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  if (larg[0] > larg[1] + 1) falhar(ctx, `rola para o lado (${larg[0]} > ${larg[1]})`);
  const pedidos = contagem.get("/js/m3.js") ?? 0;
  if (pedidos > 1) falhar(ctx, `m3.js pedido ${pedidos} vezes`);
  console.log(`  ${ctx}: ${lugares} lugares 3D, m3.js ${pedidos}x, largura ${larg[0]}`);
  await contexto.close();
}

/**
 * Duas fotos da mesma região mudaram de verdade? A GPU por software acrescenta ruído de 1 ou 2 níveis em alguns pontos
 * do degradê, então só conta quem muda mais de 12 níveis num canal e mais de 20 pontos.
 */
async function mudou(page, a, b) {
  // Página em branco: a CSP do site não deixa a página real ler data:.
  const folha = await page.context().newPage();
  const pontos = await folha.evaluate(async ([x, y]) => {
    const ler = async (b64) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, img.width, img.height).data;
    };
    const [p, q] = [await ler(x), await ler(y)];
    let n = p.length === q.length ? 0 : 1e9;
    for (let i = 0; i < p.length && n < 1e9; i += 4) if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 12) n++;
    return n;
  }, [a.toString("base64"), b.toString("base64")]);
  await folha.close();
  return pontos > 20;
}

/** Reduzir movimento: abertura parada e todo texto visível. */
async function conferirMovimentoReduzido(browser, base, slug) {
  const ctx = `${slug} reduzir movimento`;
  const contexto = await browser.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: "reduce" });
  const page = await contexto.newPage();
  page.on("pageerror", (e) => falhar(ctx, `erro na página: ${e.message}`));
  await page.goto(`${base}/${slug === "index" ? "" : slug}`, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const alvo = (await page.$(".pg.hero .stagew")) ?? (await page.$(".pg .stagew"));
  if (alvo) {
    await alvo.scrollIntoViewIfNeeded();
    // WebGL por software demora para a 1ª imagem (cenas com muitos mascotes passam de 5 s): só compara depois que ela aparece.
    await page.waitForFunction(() => document.querySelector(".pg .stagew .cena")?.classList.contains("on3") ?? true, null, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(800);
    const a = await foto(page, ctx, null, alvo);
    await page.waitForTimeout(1000);
    const b = await foto(page, ctx, null, alvo);
    if (a && b && (await mudou(page, a, b))) falhar(ctx, "a abertura mudou em 1 s");
  }
  const apagados = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll(".pg *").forEach((e) => {
      if (e.closest(".sr,[hidden],[inert],.wv.on .lb")) return;
      const tem = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!tem || e.offsetParent === null) return;
      let o = 1;
      for (let x = e; x && x !== document.body; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
      if (o < 0.99) out.push(`${e.tagName}.${e.className} "${e.textContent.trim().slice(0, 20)}" opacidade ${o.toFixed(2)}`);
    });
    return out;
  });
  if (apagados.length) falhar(ctx, `texto apagado: ${apagados.slice(0, 3).join("; ")}`);
  console.log(`  ${ctx}: ok`);
  await contexto.close();
}

/**
 * Linha mais baixa, entre y0 e y1 (em pixels da janela), que difere do fundo (canto 0,0 da região): a base do mascote,
 * que sobe e desce quando ele pula. Região escolhida para não pegar o título nem os cartões do dia, que são claros.
 */
async function baseDoMascote(page, jpeg, y0, y1, larguraJanela) {
  const folha = await page.context().newPage();
  const y = await folha.evaluate(async ([b64, y0, y1, lj]) => {
    const img = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob());
    const k = img.width / lj;
    const c = new OffscreenCanvas(img.width, img.height);
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    const topo = Math.round(y0 * k), fim = Math.round(y1 * k);
    const i0 = (topo * img.width + 2) * 4;
    const [r, gg, bb] = [d[i0], d[i0 + 1], d[i0 + 2]];
    for (let y = fim; y >= topo; y--)
      for (let x = 0; x < img.width; x++) {
        const i = (y * img.width + x) * 4;
        if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - gg) + Math.abs(d[i + 2] - bb) > 90) return Math.round((y - topo) / k);
      }
    return -1;
  }, [jpeg.toString("base64"), y0, y1, larguraJanela]);
  await folha.close();
  return y;
}

/**
 * Rola `#id` de ponta a ponta e filma a tela (screencast do Chrome: o WebGL por software leva mais de 1 s por foto, e o
 * pulo dura menos que isso). A base do mascote precisa subir e descer `minimo` vezes ou mais.
 */
async function conferirPulos(browser, base, slug, id, minimo) {
  const ctx = `${slug} #${id} pulos`;
  const contexto = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await contexto.newPage();
  page.on("pageerror", (e) => falhar(ctx, `erro na página: ${e.message}`));
  await page.goto(`${base}/${slug === "index" ? "" : slug}`, { waitUntil: "load" });
  await page.waitForTimeout(800);
  const { ini, fim } = await page.evaluate((k) => {
    const s = document.getElementById(k);
    s.scrollIntoView();
    const t = s.getBoundingClientRect().top + scrollY;
    return { ini: t, fim: t + s.offsetHeight - innerHeight };
  }, id);
  await page.evaluate((y) => scrollTo(0, y), ini);
  await page.waitForFunction((k) => document.querySelector(`#${k} [data-r3]`)?.classList.contains("on3"), id, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  // o céu, o relógio e a cor do fundo também mudam com a rolagem: ficam de fora do filme, que mede só o mascote
  await page.addStyleTag({ content: `#${id} :is(.ceu,.relogio){visibility:hidden!important} #${id}{background:#fff!important}` });
  // da base do título até o topo dos cartões: só o mascote passa ali
  const { y0, y1 } = await page.evaluate((k) => ({
    y0: Math.ceil(document.querySelector(`#${k} h2`).getBoundingClientRect().bottom) + 4,
    y1: Math.floor(document.querySelector(`#${k} .track li`).getBoundingClientRect().top) - 3,
  }), id);
  const cdp = await contexto.newCDPSession(page);
  const quadros = [];
  cdp.on("Page.screencastFrame", (e) => {
    quadros.push(Buffer.from(e.data, "base64"));
    cdp.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 85, everyNthFrame: 1, maxWidth: 1440, maxHeight: 900 });
  const passos = 80;
  for (let i = 0; i <= passos; i++) {
    await page.evaluate((y) => scrollTo(0, y), ini + ((fim - ini) * i) / passos);
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(500);
  await cdp.send("Page.stopScreencast");
  const serie = [];
  for (const q of quadros) serie.push(await baseDoMascote(page, q, y0, y1, 1440));
  // um pulo = a base sobe e volta a descer, com pelo menos 6 pontos de diferença
  let pulos = 0, subiu = false, ref = serie[0];
  for (const y of serie) {
    if (y < ref - 6) { subiu = true; ref = y; }
    else if (subiu && y > ref + 6) { pulos++; subiu = false; ref = y; }
    else if (!subiu) ref = Math.max(ref, y);
  }
  if (pulos < minimo) falhar(ctx, `o mascote pulou ${pulos} vez(es), esperado ${minimo} ou mais (${quadros.length} quadros; base: ${serie.join(",")})`);
  console.log(`  ${ctx}: ${pulos} pulos em ${quadros.length} quadros`);
  await contexto.close();
}

/** Cada link de seção do topo, com a rolagem parada, deixa o topo da seção a até 120 px do topo da janela. */
async function conferirAncoras(browser, base, slug) {
  const ctx = `${slug} âncoras`;
  const contexto = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await contexto.newPage();
  page.on("pageerror", (e) => falhar(ctx, `erro na página: ${e.message}`));
  await page.goto(`${base}/${slug === "index" ? "" : slug}`, { waitUntil: "load" });
  await page.waitForTimeout(1000);
  const alvos = await page.$$eval(".seg-nav a", (as) => as.map((a) => a.getAttribute("href")));
  for (const h of alvos) {
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(400);
    await page.click(`.seg-nav a[href="${h}"]`);
    await page.waitForTimeout(2500);
    const topo = await page.evaluate((q) => Math.round(document.querySelector(q).getBoundingClientRect().top), h);
    if (Math.abs(topo) > 120) falhar(ctx, `${h} parou a ${topo}px do topo da janela`);
  }
  console.log(`  ${ctx}: ${alvos.length} links ok`);
  await contexto.close();
}

/** Menu do topo: teclado no computador, toque no celular, e a volta pelo histórico. */
async function conferirMenu(browser, base) {
  const ctx = "menu";
  const ouvir = (page) => {
    page.on("console", (m) => m.type() === "error" && falhar(ctx, `console: ${m.text()}`));
    page.on("pageerror", (e) => falhar(ctx, `erro na página: ${e.message}`));
  };
  const n = (page, q) => page.locator(q).count();

  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  let page = await pc.newPage();
  ouvir(page);
  await page.goto(`${base}/`, { waitUntil: "load" });
  await page.locator('.seg-nav .mn-b[data-p="pro"]').focus();
  await page.keyboard.press("Enter");
  if (!(await n(page, ".mn-pop.on"))) falhar(ctx, "Enter no botão não abriu o painel");
  if (!(await page.locator('.mn-pop a[href="/unhas"]').isVisible())) falhar(ctx, "o link de /unhas não aparece no painel aberto");
  await page.keyboard.press("Escape");
  if (await n(page, ".mn-pop.on")) falhar(ctx, "Esc não fechou o painel");
  if (!(await page.evaluate(() => document.activeElement?.classList.contains("mn-b")))) falhar(ctx, "Esc não devolveu o foco ao botão");
  await pc.close();

  const cel = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  page = await cel.newPage();
  ouvir(page);
  await page.goto(`${base}/`, { waitUntil: "load" });
  await page.tap(".mn-burger");
  if (!(await n(page, ".mn-full.on"))) falhar(ctx, "o toque no botão não abriu a tela cheia");
  if (!(await page.evaluate(() => document.documentElement.classList.contains("mn-lock")))) falhar(ctx, "a página continua rolando com o menu aberto");
  await page.tap('.mn-full a[href="/unhas"]');
  await page.waitForURL("**/unhas", { timeout: 20000 });
  await page.goBack({ waitUntil: "load" });
  await page.waitForURL(`${base}/`, { timeout: 20000 });
  await page.waitForTimeout(800);
  if (await n(page, ".mn-full.on")) falhar(ctx, "ao voltar, o menu continua aberto");
  if (await page.evaluate(() => document.documentElement.classList.contains("mn-lock"))) falhar(ctx, "ao voltar, a página continua travada");
  await page.evaluate(() => scrollTo(0, 400));
  await page.waitForTimeout(400);
  if ((await page.evaluate(() => scrollY)) < 100) falhar(ctx, "ao voltar, a página não rola");
  const parados = await page.evaluate(async () => {
    const ls = [...document.querySelectorAll("[data-p3],[data-s3],[data-r3]")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
    });
    const fim = Date.now() + 20000;
    while (Date.now() < fim && ls.some((e) => !e.classList.contains("on3"))) await new Promise((ok) => setTimeout(ok, 200));
    return ls.filter((e) => !e.classList.contains("on3")).length;
  });
  if (parados) falhar(ctx, `ao voltar, ${parados} lugar(es) 3D à vista sem on3`);
  console.log(`  ${ctx}: ok`);
  await cel.close();
}

const servidor = urlBase ? null : await servir();
const base = urlBase ?? servidor.base;
if (pasta) mkdirSync(pasta, { recursive: true });
const browser = await lancar();
try {
  for (const slug of slugs) {
    console.log(`/${slug === "index" ? "" : slug}`);
    if (so !== "pulos") {
      for (const l of LARGURAS) await conferirPagina(browser, base, slug, l, servidor?.contagem ?? new Map());
      await conferirMovimentoReduzido(browser, base, slug);
      if (slug === "index" || slug === "barbearia") await conferirAncoras(browser, base, slug);
    }
    if (slug === "barbearia") await conferirPulos(browser, base, slug, "sexta", 3);
  }
  if (so !== "pulos") {
    console.log("menu");
    await conferirMenu(browser, base);
  }
} finally {
  await browser.close();
  servidor?.srv.close();
}
if (avisos.length) console.warn(`\n${avisos.length} foto(s) não saíram: ${avisos.join("; ")}`);
if (falhas.length) {
  console.error(`\n${falhas.length} falha(s)`);
  process.exit(1);
}
console.log("\nsite:conferir passou");
