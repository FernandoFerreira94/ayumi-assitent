/*
 * Mola amortecida que move cabeça, cabelo e amassadinha dos mascotes.
 * Anda em passos curtos: num aparelho lento o quadro dura mais de 100 ms, e com um passo só desse tamanho
 * a conta cresce sem parar (o mascote gira, estica e some).
 */
const PASSO = 1 / 60;
export class Spring {
  constructor(x = 0, k = 120, d = 11) { Object.assign(this, { x, k, d, v: 0, to: x }); }
  step(dt) {
    const n = Math.max(1, Math.ceil(dt / PASSO)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((this.to - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; }
    return this.x;
  }
}
