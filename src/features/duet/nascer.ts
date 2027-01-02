/** O item que a pessoa acabou de tocar: a folha que abre em seguida nasce dele e, ao fechar, volta para ele. */
export type Origem = { el: Element; top: number; left: number; right: number; height: number };

const VALE_MS = 600;
/** Item mais alto que isso (parte da janela) não parece a origem de uma folha. */
const MAIOR = 0.7;

let ultimo: { el: Element; em: number } | null = null;

/** Um ouvinte só, ligado com a casca. */
export function vigiarToques() {
  const toque = (e: Event) => {
    const el = e.target instanceof Element ? e.target.closest("button, a, [role='button']") : null;
    ultimo = el ? { el, em: Date.now() } : null;
  };
  document.addEventListener("pointerdown", toque, { capture: true, passive: true });
  return () => document.removeEventListener("pointerdown", toque, { capture: true });
}

/** Onde o item está agora; null se ele saiu da tela ou é grande demais. */
export function medir(el: Element): Origem | null {
  if (!el.isConnected) return null;
  const { top, left, right, height } = el.getBoundingClientRect();
  if (!height || height > window.innerHeight * MAIOR || top + height < 0 || top > window.innerHeight) return null;
  return { el, top, left, right, height };
}

export function origemDoToque(): Origem | null {
  return ultimo && Date.now() - ultimo.em < VALE_MS ? medir(ultimo.el) : null;
}

/** As medidas que a animação lê, a partir de onde a folha vai parar. */
export const atributosDeNascer = (o: Origem, folha: { top: number; left: number; right: number }) => ({
  "--o-y": `${Math.round(o.top - folha.top)}px`,
  "--o-h": `${Math.round(o.height)}px`,
  "--o-l": `${Math.round(Math.max(o.left - folha.left, 0))}px`,
  "--o-r": `${Math.round(Math.max(folha.right - o.right, 0))}px`,
});

/** Põe a origem na folha recém-montada, antes de pintar. Devolve o item, para a volta. */
export function nascer(folha: HTMLElement): Element | null {
  if (folha.dataset.vaulDrawerDirection !== "bottom") return null;
  const o = origemDoToque();
  // Um item da própria folha não é a origem dela
  if (!o || folha.contains(o.el)) return null;
  // A folha já está deslizando: o lugar final vem do tamanho, que a animação não muda
  const top = window.innerHeight - folha.offsetHeight;
  const left = folha.offsetLeft;
  for (const [k, v] of Object.entries(atributosDeNascer(o, { top, left, right: left + folha.offsetWidth }))) folha.style.setProperty(k, v);
  folha.dataset.nasce = "";
  return o.el;
}

/** Ao fechar: o item ainda está na tela? Mede de novo (a página pode ter mudado); senão, a folha desce como sempre. */
export function voltarAoItem(folha: HTMLElement, el: Element | null) {
  if (folha.dataset.nasce !== "") return;
  const o = el && medir(el);
  if (!o) return soltar(folha);
  const left = folha.offsetLeft;
  const folhaFim = { top: window.innerHeight - folha.offsetHeight, left, right: left + folha.offsetWidth };
  for (const [k, v] of Object.entries(atributosDeNascer(o, folhaFim))) folha.style.setProperty(k, v);
}

/** Puxou a folha com o dedo: quem fecha é o gesto. Não tira a marca, que reiniciaria a animação de entrada. */
export function soltar(folha: HTMLElement) {
  if (folha.dataset.nasce === "") folha.dataset.nasce = "solta";
}
