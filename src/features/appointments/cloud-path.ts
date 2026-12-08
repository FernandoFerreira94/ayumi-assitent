/**
 * Contorno de nuvem (ondas) para o balão da Bolha, em pixels, para `clip-path: path()`.
 * Segue a caixa de `w` x `h` e deixa `CLOUD_BULGE` px livres em cada lado para as ondas.
 */
export const CLOUD_BULGE = 6;
const STEP = 28;

export function cloudPath(w: number, h: number): string {
  const b = CLOUD_BULGE;
  const iw = Math.max(w - 2 * b, 1);
  const ih = Math.max(h - 2 * b, 1);
  const nx = Math.max(3, Math.round(iw / STEP));
  const ny = Math.max(2, Math.round(ih / STEP));
  const dx = iw / nx;
  const dy = ih / ny;
  const f = (n: number) => Math.round(n * 100) / 100;
  const arc = (r: number, x: number, y: number) => ` A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}`;
  let d = `M${b} ${b}`;
  for (let i = 1; i <= nx; i++) d += arc(dx * 0.62, b + i * dx, b);
  for (let i = 1; i <= ny; i++) d += arc(dy * 0.62, b + iw, b + i * dy);
  for (let i = nx - 1; i >= 0; i--) d += arc(dx * 0.62, b + i * dx, b + ih);
  for (let i = ny - 1; i >= 0; i--) d += arc(dy * 0.62, b, b + i * dy);
  return `${d}Z`;
}
