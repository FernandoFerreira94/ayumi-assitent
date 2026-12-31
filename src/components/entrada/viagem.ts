import type { Lugar } from "./poses";

export const EASE = "cubic-bezier(.22,.8,.3,1)";
/** Quanto dura a viagem do mascote de um lugar ao outro. */
export const VIAGEM_MS = 760;

export const transforma = (q: Lugar, sx = 1, sy = 1) => `translate(${q.x}px,${q.y}px) scale(${q.s * sx},${q.s * sy})`;

/**
 * A viagem do mascote: afunda, desfoca, anda e reaparece no lugar novo, com um pulinho. `de` aceita um transform já
 * calculado, para seguir de onde o mascote está no meio de outra viagem.
 */
export function quadrosDaViagem(a: Lugar, b: Lugar, de: string = transforma(a)): Keyframe[] {
  return [
    { transform: de, filter: "blur(0px)", opacity: 1, easing: "cubic-bezier(.5,0,.8,.4)" },
    {
      transform: transforma({ x: a.x + (b.x - a.x) * 0.45, y: Math.max(a.y, b.y) + 46, s: (a.s + b.s) / 2 }, 1.05, 0.93),
      filter: "blur(7px)",
      opacity: 0.35,
      offset: 0.36,
      easing: "cubic-bezier(.2,.7,.3,1)",
    },
    { transform: transforma({ x: b.x, y: b.y - 12, s: b.s }, 0.97, 1.04), filter: "blur(0px)", opacity: 1, offset: 0.78 },
    { transform: transforma(b), filter: "blur(0px)", opacity: 1 },
  ];
}
