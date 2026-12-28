import type { MascotKind } from "./mascots";
import type { MascotMood } from "./Mascot";

/*
 * Rosto por receita: cada mascote diz COMO são seus olhos, sobrancelhas e boca (RECEITA) e cada expressão diz
 * O QUE eles fazem (EXPRESSAO). Assim uma expressão nova vale para todos sem desenhar um por um, e cada um
 * continua com a própria cara. O gesto de marca registrada ("wink") é a expressão de GESTO + um enfeite.
 */
const E = "var(--m-eye, #3B22B8)";
const LINGUA = "#FF7F9C";

type Olho = "aberto" | "arco" | "calmo" | "aperta" | "estrela" | "coracao" | "espiral" | "linha";
type Boca = "padrao" | "ri" | "o" | "reta" | "onda" | "triste" | "lingua" | "beijo" | "canto" | "bocejo" | "calma";

export type Receita = {
  /** Distância do olho ao centro e altura. */
  x?: number;
  y?: number;
  rx?: number;
  ry?: number;
  /** Pálpebra em repouso, 0 a 1. */
  palp?: number;
  /** Cílios: 1 a 3 fios, ou "gato" (delineado puxado). */
  cil?: 1 | 2 | 3 | "gato";
  /** Sobrancelha: espessura, distância do olho, arco e, por lado, quanto sobe a ponta de fora e a de dentro. */
  sob?: { w: number; d?: number; arco?: number; e?: [number, number]; r?: [number, number]; cor?: string };
  boca?: { x?: number; y?: number; w?: number; t?: number; cor?: string; batom?: string; dentes?: "liso" | "ponta" };
  /** Jeito de sorrir parado. */
  sorriso?: Boca;
  /** Cor do traço de olho fechado, quando o olho fica sobre mancha escura. */
  tinta?: string;
  /** Cor da pele que a pálpebra usa. */
  pele?: string;
  bico?: boolean;
};

export const RECEITA: Record<MascotKind, Receita> = {
  bolha: { rx: 19, ry: 26, sob: { w: 5, d: 40 }, boca: { y: 292 } },
  topete: { sob: { w: 9, d: 34, r: [6, 4] }, sorriso: "canto", boca: { y: 294, dentes: "liso" } },
  barba: { x: 36, y: 244, rx: 13, ry: 16, sob: { w: 15, d: 26, arco: 8, cor: "var(--m-x)" }, boca: { y: 304, w: 0.9, cor: "#fff", dentes: "liso" } },
  bone: { rx: 16, ry: 21, y: 256, palp: 0.18, sob: { w: 9, d: 27, r: [5, 3], arco: 4 }, sorriso: "canto", boca: { y: 296, dentes: "liso" } },
  coque: { rx: 15, ry: 17, palp: 0.4, sob: { w: 9, d: 30, arco: 5 }, sorriso: "calma", boca: { y: 298 } },
  fone: { rx: 16, ry: 22, sob: { w: 8, d: 34, e: [3, 6], arco: 9 }, sorriso: "canto", boca: { y: 296, dentes: "liso" } },
  oculos: { rx: 14, ry: 18, y: 254, sob: { w: 7, d: 42, arco: 6 }, boca: { y: 302, w: 0.8, dentes: "liso" } },
  cachos: { rx: 18, ry: 25, cil: 3, sob: { w: 6, d: 36, arco: 10 }, sorriso: "ri", boca: { y: 292, w: 0.9 } },
  franja: { rx: 16, ry: 21, palp: 0.32, cil: "gato", sorriso: "canto", boca: { y: 296, batom: "#C2255C", w: 0.8 } },
  rabo: { rx: 17, ry: 23, cil: 2, sob: { w: 8, d: 32, e: [4, -3], r: [4, -3], arco: 4 }, sorriso: "canto", boca: { y: 294, dentes: "liso" } },
  trancas: { rx: 19, ry: 26, cil: 2, sob: { w: 6, d: 38, arco: 12 }, sorriso: "padrao", boca: { y: 296 } },
  gatinho: { rx: 14, ry: 18, y: 254, cil: 1, palp: 0.2, sob: { w: 6, d: 42, r: [5, 5], arco: 8 }, sorriso: "canto", boca: { y: 302, w: 0.8, batom: "#B4235A" } },
  lenco: { rx: 17, ry: 23, cil: "gato", palp: 0.12, sob: { w: 6, d: 34, arco: 13 }, boca: { y: 297, batom: "#D6263C", w: 0.95 } },
  mia: { rx: 18, ry: 23, palp: 0.36, cil: "gato", sob: { w: 6, d: 38, arco: 9 }, boca: { y: 297, w: 0.8 } },
  caramelo: { x: 40, y: 244, rx: 18, ry: 22, sob: { w: 8, d: 34, e: [-4, 4], r: [-4, 4], cor: "var(--m-x)" }, sorriso: "lingua", boca: { y: 306 } },
  lulu: { x: 42, y: 252, rx: 20, ry: 27, cil: 2, boca: { y: 298, w: 0.6 } },
  pingo: { x: 40, y: 250, rx: 13, ry: 18, sob: { w: 6, d: 31, arco: 7, cor: "#fff", r: [3, 3] }, boca: { y: 304, w: 0.8 } },
  mel: { x: 44, y: 244, rx: 15, ry: 19, cil: 1, sob: { w: 7, d: 30, arco: 8 }, boca: { y: 302, w: 0.8 } },
  bambu: { x: 40, y: 256, rx: 14, ry: 18, palp: 0.42, sob: { w: 8, d: 48, arco: 4 }, boca: { y: 304, w: 0.8 } },
  dino: { x: 42, y: 250, rx: 16, ry: 21, sob: { w: 10, d: 30, e: [5, -5], r: [5, -5], arco: 2 }, sorriso: "ri", boca: { y: 298, w: 0.9, dentes: "ponta" } },
  tubarao: { x: 46, y: 244, rx: 14, ry: 17, palp: 0.25, sob: { w: 9, d: 27, e: [4, -5], r: [6, -2], arco: 2 }, sorriso: "ri", boca: { y: 292, w: 1.2, dentes: "ponta" } },
  polvo: { x: 42, y: 240, rx: 20, ry: 25, sob: { w: 7, d: 36, e: [0, 5], r: [6, 2] }, boca: { y: 286, w: 0.8 } },
  gorila: { x: 36, y: 252, rx: 14, ry: 18, palp: 0.3, pele: "var(--m-body-1)", sob: { w: 13, d: 32, e: [3, -3], r: [3, -3], arco: 2 }, boca: { y: 308, dentes: "liso" } },
  capivara: { x: 64, y: 234, rx: 13, ry: 14, palp: 0.36, boca: { y: 322, w: 0.8 } },
  papagaio: { x: 46, y: 250, rx: 18, ry: 21, sob: { w: 7, d: 40, arco: 10 }, bico: true, pele: "#fff", boca: { y: 306 } },
  abobora: { x: 42, y: 250, rx: 17, ry: 21, sob: { w: 10, d: 32, e: [5, -5], r: [5, -5], arco: 2 }, sorriso: "ri", boca: { y: 298, w: 1.15, dentes: "ponta" } },
  // Novos
  careca: { y: 246, rx: 15, ry: 20, palp: 0.12, sob: { w: 12, d: 33, r: [6, 3], arco: 5, cor: "var(--m-x)" }, sorriso: "canto", boca: { y: 306, w: 0.8, dentes: "liso" } },
  bigode: { x: 36, y: 246, rx: 13, ry: 17, sob: { w: 13, d: 30, arco: 9, cor: "var(--m-x)" }, sorriso: "calma", boca: { y: 316, w: 0.8, dentes: "liso" } },
  dreads: { rx: 15, ry: 19, palp: 0.3, sob: { w: 10, d: 31, arco: 7 }, sorriso: "ri", boca: { y: 296, w: 0.85, dentes: "liso" } },
  black: { rx: 17, ry: 23, sob: { w: 9, d: 33, arco: 9 }, sorriso: "padrao", boca: { y: 295, dentes: "liso" } },
  ondas: { rx: 17, ry: 23, cil: 3, palp: 0.14, sob: { w: 6, d: 35, arco: 11 }, sorriso: "canto", boca: { y: 296, batom: "#C93A2B", w: 0.9 } },
  flor: { rx: 18, ry: 24, cil: 3, sob: { w: 8, d: 34, arco: 11 }, sorriso: "ri", boca: { y: 293, w: 0.95, dentes: "liso", batom: "#A3123F" } },
  perola: { x: 37, rx: 14, ry: 18, cil: 2, palp: 0.1, sob: { w: 7, d: 31, arco: 11, cor: "var(--m-rim-0)" }, sorriso: "calma", boca: { y: 297, batom: "#B83255", w: 0.9 } },
  pompom: { rx: 20, ry: 26, cil: 2, sob: { w: 6, d: 39, arco: 9 }, sorriso: "lingua", boca: { y: 292, w: 0.75 } },
};

type Exp = {
  e?: Olho; r?: Olho; palp?: number; dx?: number; dy?: number; k?: number; kr?: number;
  /** Sobrancelha: soma às pontas (fora, dentro), nos dois lados ou só no direito. */
  s?: [number, number]; sr?: [number, number]; boca?: Boca; extra?: React.ReactNode;
};

const Z = "#8E7BE8";
const zzz = (
  <g className="mascot-x-zzz" fill="none" stroke={Z} strokeLinecap="round" strokeLinejoin="round">
    <path d="M330 176H352L330 202H352" strokeWidth="8" /><path d="M364 132H380L364 151H380" strokeWidth="7" /><path d="M388 98H400L388 112H400" strokeWidth="5" />
  </g>
);
const estrela = (x: number, y: number, s: number, cor = "#FFC93C") => (
  <path d={`M${x} ${y - s}Q${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y}Q${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s}Q${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y}Q${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s}Z`} fill={cor} />
);
const cora = (x: number, y: number, s: number, cor = "#FF5C8A") => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M0 12C-20 -4 -10 -18 0 -8C10 -18 20 -4 0 12Z" fill={cor} />
);

/** O que olhos, sobrancelhas e boca fazem em cada humor. */
export const EXPRESSAO: Partial<Record<MascotMood, Exp>> = {
  neutral: {},
  happy: { e: "arco", r: "arco", s: [3, 3], boca: "ri" },
  worried: { s: [-7, 7], boca: "triste" },
  sad: { s: [-9, 8], boca: "triste", extra: <path d="M302 266C316 284 316 300 302 300C288 300 288 284 302 266Z" fill="#4C9BFF" /> },
  alert: { palp: 0, k: 1.14, s: [10, 10], boca: "o" },
  thinking: { dx: 7, dy: -7, s: [-1, -3], sr: [9, 7], boca: "reta" },
  focused: { dy: 8, palp: 0.3, s: [-2, -7], boca: "reta", extra: <path d="M334 170C342 181 341 191 334 191C327 191 326 181 334 170Z" fill="#9CCBFF" className="mascot-drop" /> },
  sono: { palp: 0.62, s: [-3, 3], boca: "bocejo", extra: <path d="M306 268C314 279 313 288 306 288C299 288 298 279 306 268Z" fill="#9CCBFF" /> },
  dormindo: { e: "calmo", r: "calmo", s: [-3, 0], boca: "calma", extra: zzz },
  estrela: { e: "estrela", r: "estrela", s: [8, 8], boca: "ri" },
  amor: { e: "coracao", r: "coracao", s: [6, 6], boca: "padrao", extra: <g className="mascot-g-coracao">{cora(360, 168, 1.1)}{cora(120, 190, 0.7, "#FFA3BE")}</g> },
  riso: { e: "aperta", r: "aperta", s: [2, 2], boca: "ri", extra: <g fill="#7CC0FF"><path d="M156 246C142 252 138 264 146 270C156 274 162 262 156 246Z" /><path d="M324 246C338 252 342 264 334 270C324 274 318 262 324 246Z" /></g> },
  tonto: { e: "espiral", r: "espiral", s: [-4, 6], boca: "onda", extra: <g className="mascot-x-gira" fill="none">{estrela(146, 142, 15)}{estrela(240, 104, 12)}{estrela(336, 142, 15)}</g> },
  orgulho: { e: "calmo", r: "calmo", s: [8, 6], boca: "canto", extra: <g className="mascot-g-brilho">{estrela(352, 150, 22)}</g> },
  relax: { e: "calmo", r: "calmo", s: [2, 2], boca: "calma" },
  curioso: { palp: 0, dx: 5, kr: 1.16, s: [-2, -4], sr: [12, 10], boca: "o" },
};

const nota = (x: number, y: number, s = 1) => <path transform={`translate(${x} ${y}) scale(${s})`} d="M0 34A10 8 0 1 1 -4 28V-4L26 -10V26A10 8 0 1 1 22 20V4L0 8Z" fill="var(--m-rim-0)" />;

/** Gesto de marca registrada (toque). Os 6 de Rostos.tsx já têm o deles. */
const GESTO: Partial<Record<MascotKind, Exp>> = {
  barba: { e: "calmo", r: "calmo", s: [6, 4], boca: "padrao", extra: <g className="mascot-x-penteia"><g transform="translate(318 330) rotate(-24)"><rect x="-34" y="-12" width="68" height="14" rx="7" fill="#E0A64E" /><path d="M-28 2V24M-17 2V26M-6 2V26M5 2V26M16 2V26M27 2V24" stroke="#C98A2E" strokeWidth="6" strokeLinecap="round" /></g></g> },
  bone: { r: "arco", sr: [6, 6], boca: "lingua", extra: <g className="mascot-g-brilho">{estrela(366, 170, 20)}</g> },
  coque: { e: "calmo", r: "calmo", s: [3, 3], boca: "calma", extra: <g className="mascot-g-vapor" fill="none" stroke="var(--m-rim-0)" strokeWidth="6" strokeLinecap="round" opacity="0.55"><path d="M104 300Q82 260 104 220" /><path d="M376 300Q398 260 376 220" /><path d="M82 318Q50 260 82 202" opacity="0.6" /><path d="M398 318Q430 260 398 202" opacity="0.6" /></g> },
  fone: { e: "calmo", r: "calmo", s: [6, 6], boca: "ri", extra: <g className="mascot-g-coracao">{nota(396, 150, 1.05)}{nota(78, 180, 0.8)}</g> },
  oculos: { palp: 0, s: [8, 8], boca: "ri", extra: <g className="mascot-g-brilho"><path d="M344 78A30 30 0 0 1 374 108Q374 124 362 134V144H326V134Q314 124 314 108A30 30 0 0 1 344 78Z" fill="#FFD75E" /><path d="M330 152H358M335 161H353" stroke="#9AA0AC" strokeWidth="6" strokeLinecap="round" /><path d="M334 134V114L344 122L354 114V134" fill="none" stroke="#E09B16" strokeWidth="5" strokeLinejoin="round" /></g> },
  cachos: { e: "arco", r: "arco", s: [5, 5], boca: "ri", extra: <g className="mascot-g-brilho" stroke="#FFC23D" strokeWidth="8" strokeLinecap="round"><circle cx="374" cy="128" r="18" fill="#FFC23D" stroke="none" /><path d="M374 98V90M374 158V166M344 128H336M404 128H412M353 107L347 101M395 149L401 155M395 107L401 101M353 149L347 155" /></g> },
  franja: { r: "arco", boca: "beijo", extra: <g className="mascot-g-coracao">{cora(330, 322, 1.3)}{cora(366, 284, 0.8, "#FF8FB1")}</g> },
  rabo: { palp: 0, s: [6, -5], boca: "ri", extra: <g className="mascot-g-brilho"><path d="M98 116L66 172H90L76 216L122 156H96L114 116Z" fill="#FFC93C" stroke="#F0A81C" strokeWidth="4" strokeLinejoin="round" /></g> },
  trancas: { palp: 0, dy: -9, s: [6, 8], boca: "o", extra: <g className="mascot-g-coracao">{[[92, 172, "#FF9EB8"], [390, 150, "#FFC36B"]].map(([x, y, c]) => <g key={x} transform={`translate(${x} ${y})`}>{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-13" rx="9" ry="12" transform={`rotate(${a})`} fill={c as string} />)}<circle r="7" fill="#FFF3C4" /></g>)}</g> },
  gatinho: { palp: 0.45, sr: [9, 9], boca: "canto", extra: <g className="mascot-g-brilho">{estrela(330, 218, 20, "#fff")}{estrela(330, 218, 13, "#FFD75E")}</g> },
  lenco: { r: "arco", s: [4, 4], boca: "beijo", extra: <g className="mascot-x-penteia"><g transform="translate(332 328) rotate(-32)"><rect x="-13" y="4" width="26" height="38" rx="5" fill="#2A1F05" /><rect x="-11" y="-8" width="22" height="16" fill="#E8BF3E" /><path d="M-9 -8V-26L9 -34V-8Z" fill="#D6263C" /></g></g> },
  caramelo: { e: "arco", r: "arco", s: [2, 6], boca: "lingua", extra: <g className="mascot-g-coracao">{cora(388, 152, 1.3)}{cora(90, 150, 0.8, "#FFA3BE")}</g> },
  lulu: { e: "arco", r: "arco", boca: "calma", extra: <g className="mascot-x-penteia"><g transform="translate(292 334) rotate(38)"><path d="M-14 -16Q0 -24 14 -16L3 40Q0 46 -3 40Z" fill="#FF8A3D" /><path d="M-8 0H4M-4 14H4" stroke="#E0661B" strokeWidth="4" strokeLinecap="round" /><path d="M0 -20Q-18 -34 -12 -46Q0 -40 0 -24Q2 -44 14 -46Q18 -30 0 -20Z" fill="#4E9A2B" /></g></g> },
  pingo: { r: "arco", sr: [6, 6], boca: "canto", extra: <g className="mascot-x-penteia"><path d="M240 344L200 326Q194 346 200 368ZM240 344L280 326Q286 346 280 368Z" fill="#FFB547" stroke="#E0901A" strokeWidth="4" strokeLinejoin="round" /><circle cx="240" cy="346" r="10" fill="#E0901A" /></g> },
  mel: { e: "arco", r: "arco", boca: "lingua", extra: <g className="mascot-x-penteia"><g transform="translate(336 340)"><rect x="-32" y="-22" width="64" height="58" rx="18" fill="#C98A2E" /><path d="M-32 -8Q-32 -24 -14 -24H14Q32 -24 32 -8Q24 6 16 -4Q10 12 0 0Q-10 14 -18 0Q-26 6 -32 -8Z" fill="#FFC93C" /><rect x="-28" y="-34" width="56" height="13" rx="6" fill="#8A5A2B" /></g></g> },
  bambu: { e: "calmo", r: "calmo", boca: "calma", extra: <g className="mascot-x-penteia"><g transform="translate(270 326) rotate(24)"><rect x="-14" y="-9" width="104" height="18" rx="6" fill="#7DB84A" /><path d="M20 -9V9M54 -9V9" stroke="#4F8A24" strokeWidth="5" /><path d="M56 -9Q64 -36 90 -34Q84 -12 56 -9Z" fill="#4F8A24" /></g></g> },
  dino: { palp: 0, s: [6, -8], boca: "ri", k: 0.95, extra: <g className="mascot-g-som" fill="none" stroke="#F2603C" strokeWidth="9" strokeLinecap="round"><path d="M388 236L420 222M394 268H428M388 300L420 314M92 236L60 222M86 268H52M92 300L60 314" /></g> },
  tubarao: { r: "arco", palp: 0.35, sr: [8, 6], boca: "ri", extra: <g className="mascot-g-brilho">{estrela(292, 298, 20, "#fff")}{estrela(292, 298, 14, "#FFD75E")}</g> },
  polvo: { palp: 0, s: [7, 7], boca: "ri", extra: <g className="mascot-x-penteia"><g transform="translate(92 300)"><rect x="-16" y="-30" width="32" height="56" rx="8" fill="#2A2233" /><rect x="-11" y="-23" width="22" height="38" rx="3" fill="#9FE0FF" /></g><g transform="translate(388 300) rotate(20)"><circle cx="-9" cy="24" r="10" fill="none" stroke="#FF8A3D" strokeWidth="6" /><circle cx="11" cy="24" r="10" fill="none" stroke="#FF8A3D" strokeWidth="6" /><path d="M-6 14L10 -30M8 14L-8 -30" stroke="#AEB6C4" strokeWidth="7" strokeLinecap="round" /></g></g> },
  abobora: { r: "arco", s: [6, -6], boca: "ri", extra: <g className="mascot-g-brilho"><path d="M378 118C392 140 400 150 400 166A22 22 0 0 1 356 166C356 152 370 146 378 118Z" fill="#FF8A1F" /><path d="M378 146C386 158 389 162 389 170A11 11 0 0 1 367 170C367 162 374 158 378 146Z" fill="#FFE07A" /></g> },
  careca: { r: "arco", sr: [8, 8], boca: "ri", extra: <g className="mascot-g-brilho">{estrela(196, 168, 30, "#fff")}{estrela(196, 168, 18, "#BDF5DA")}</g> },
  bigode: { r: "arco", s: [4, 4], sr: [6, 6], boca: "calma", extra: <g className="mascot-x-penteia"><g transform="translate(364 330)"><path d="M-24 -18H18V14Q18 26 4 26H-10Q-24 26 -24 14Z" fill="#fff" stroke="#8B9BB4" strokeWidth="5" /><path d="M18 -8H26Q36 -8 36 2T26 12H18" fill="none" stroke="#8B9BB4" strokeWidth="6" /><path d="M-12 -28Q-20 -38 -12 -48M6 -28Q-2 -38 6 -48" fill="none" stroke="#B9C4D6" strokeWidth="6" strokeLinecap="round" /></g></g> },
  dreads: { e: "calmo", r: "calmo", s: [6, 6], boca: "ri", extra: <g className="mascot-g-coracao"><path d="M382 132Q420 104 426 146Q428 182 384 194Q366 158 382 132Z" fill="#5BBF7A" /><path d="M388 186Q396 160 414 138" fill="none" stroke="#2F8A4E" strokeWidth="5" strokeLinecap="round" /></g> },
  black: { r: "arco", sr: [7, 7], boca: "ri", extra: <g className="mascot-g-brilho">{estrela(390, 130, 20)}{estrela(92, 160, 13)}</g> },
  ondas: { r: "arco", s: [4, 4], boca: "beijo", extra: <g className="mascot-g-coracao">{cora(334, 318, 1.3)}{cora(372, 276, 0.8, "#FF9E7A")}</g> },
  flor: { e: "arco", r: "arco", s: [6, 6], boca: "ri", extra: <g className="mascot-g-brilho">{estrela(400, 128, 18)}{estrela(76, 150, 13)}</g> },
  perola: { r: "arco", s: [3, 3], boca: "canto", extra: <g className="mascot-x-penteia"><g transform="translate(342 334)"><path d="M-30 -14H26V6Q26 26 -2 26Q-30 26 -30 6Z" fill="#fff" stroke="#8FA9CC" strokeWidth="5" /><path d="M26 -6H32Q42 -6 42 4T32 13H25" fill="none" stroke="#8FA9CC" strokeWidth="5" /><path d="M-36 34H32" stroke="#8FA9CC" strokeWidth="7" strokeLinecap="round" /></g></g> },
  pompom: { e: "arco", r: "aberto", s: [6, 6], boca: "lingua", extra: <g className="mascot-g-brilho">{estrela(110, 236, 17, "#FF9EDB")}{estrela(384, 214, 20)}</g> },
};

export const temReceita = (m: MascotMood) => m in EXPRESSAO || m === "wink";

export function rostoReceita(kind: MascotKind, m: MascotMood, id: string): React.ReactNode | null {
  const x = m === "wink" ? GESTO[kind] : EXPRESSAO[m];
  if (!x) return null;
  const r = RECEITA[kind];
  const { x: gap = 38, y: cy0 = 254, rx = 16, ry = 24 } = r;
  const tinta = r.tinta ?? E;
  const cy = cy0 + (x.dy ?? 0);
  const linha = (d: string, w = 6, cor = E) => <path d={d} fill="none" stroke={cor} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;

  const olho = (lado: -1 | 1, tipo: Olho) => {
    const cx = 240 + lado * gap + (x.dx ?? 0);
    const k = (x.k ?? 1) * (lado > 0 ? (x.kr ?? 1) : 1);
    const a = rx * k, b = ry * k, w = Math.max(rx, 15);
    const fio = (n: number) => { // cílio no canto de fora, abrindo em leque
      const px = cx + lado * (a - 1 - n * 5), py = Math.max(cy - b * (0.42 + n * 0.24), cy - b + b * 2 * (x.palp ?? r.palp ?? 0) - 2 - n * 1.5);
      return linha(`M${px} ${py}l${lado * (10 - n * 3)} ${-6 - n * 3}`, 5, tinta);
    };
    const cil = typeof r.cil === "number" ? Array.from({ length: r.cil }, (_, n) => <g key={n}>{fio(n)}</g>) : null;
    const fechCil = r.cil ? linha(tipo === "arco" ? `M${cx + lado * w} ${cy + 3}l${lado * 10} -5` : `M${cx + lado * w} ${cy}l${lado * 10} 4`, 5, tinta) : null;
    switch (tipo) {
      case "arco": return <>{linha(`M${cx - w} ${cy + 4}Q${cx} ${cy - 22} ${cx + w} ${cy + 4}`, 10, tinta)}{fechCil}</>;
      case "calmo": return <>{linha(`M${cx - w} ${cy - 2}Q${cx} ${cy + 20} ${cx + w} ${cy - 2}`, 9, tinta)}{fechCil}</>;
      case "linha": return linha(`M${cx - w} ${cy}H${cx + w}`, 9, tinta);
      case "aperta": return linha(lado < 0 ? `M${cx - w} ${cy - 13}L${cx + w - 3} ${cy}L${cx - w} ${cy + 13}` : `M${cx + w} ${cy - 13}L${cx - w + 3} ${cy}L${cx + w} ${cy + 13}`, 9, tinta);
      case "estrela": {
        const p = Array.from({ length: 10 }, (_, n) => { const q = n % 2 ? 10 : 23, t = (-90 + n * 36) * Math.PI / 180; return `${(cx + Math.cos(t) * q).toFixed(1)} ${(cy + Math.sin(t) * q).toFixed(1)}`; });
        return <g className="mascot-x-pulsa"><path d={`M${p.join("L")}Z`} fill="#FFC93C" stroke={E} strokeWidth="5" strokeLinejoin="round" /><circle cx={cx - 5} cy={cy - 6} r="4" fill="#fff" /></g>;
      }
      case "coracao": return <g className="mascot-x-pulsa"><path transform={`translate(${cx} ${cy + 1}) scale(1.75)`} d="M0 12C-20 -3 -11 -17 0 -8C11 -17 20 -3 0 12Z" fill="#FF3F73" stroke="#fff" strokeWidth="1.6" /><ellipse cx={cx - 9} cy={cy - 9} rx="5" ry="4" fill="#fff" opacity="0.9" /></g>;
      case "espiral": return <g className="mascot-x-roda"><circle cx={cx} cy={cy} r="21" fill="#fff" opacity="0.9" />{linha(`M${cx} ${cy}C${cx + 6} ${cy - 7} ${cx + 11} ${cy + 3} ${cx + 3} ${cy + 8}C${cx - 8} ${cy + 13} ${cx - 15} ${cy + 1} ${cx - 9} ${cy - 9}C${cx - 1} ${cy - 20} ${cx + 19} ${cy - 12} ${cx + 18} ${cy + 4}`, 6)}</g>;
      default: {
        const palp = x.palp ?? r.palp ?? 0;
        const topo = cy - b, yl = topo + b * 2 * palp;
        const clip = `${id}p${lado > 0 ? 1 : 0}`;
        return (
          <g className="mascot-blink">
            {palp ? <clipPath id={clip}><rect x={cx - a - 2} y={yl} width={a * 2 + 4} height={b * 2} /></clipPath> : null}
            <g clipPath={palp ? `url(#${clip})` : undefined}>
              <ellipse cx={cx} cy={cy} rx={a} ry={b} fill={`url(#${id}e)`} stroke={r.tinta} strokeWidth={r.tinta ? 3 : undefined} />
              <ellipse cx={cx - a * 0.3} cy={Math.max(cy - b * 0.42, yl + b * 0.3)} rx={a * 0.42} ry={b * (palp > 0.3 ? 0.24 : 0.36)} fill="#fff" />
              <circle cx={cx + a * 0.38} cy={cy + b * 0.46} r={a * 0.21} fill="#fff" opacity="0.9" />
            </g>
            {palp ? linha(`M${cx - a - 2} ${yl + (lado < 0 ? 1 : 0)}Q${cx} ${yl - 3} ${cx + a + 2} ${yl}`, 6, tinta) : null}
            {r.cil === "gato" ? linha(`M${cx - lado * a * 0.6} ${Math.max(yl, topo + 4) - 1}Q${cx + lado * a * 0.5} ${Math.max(yl, topo + 4) - 3} ${cx + lado * (a + 13)} ${Math.max(yl, topo + 4) - (palp > 0.5 ? -2 : 9)}`, 6, tinta) : cil}
          </g>
        );
      }
    }
  };

  const sob = (lado: -1 | 1) => {
    if (!r.sob && !x.s && !x.sr) return null;
    const { w = 6, d = ry + 13, arco = 6, cor = E } = r.sob ?? {};
    const base = (lado > 0 ? r.sob?.r : r.sob?.e) ?? [0, 0];
    const s = (lado > 0 && x.sr) || x.s || [0, 0];
    const cx = 240 + lado * gap, y = cy0 - d;
    const fora = y - base[0] - s[0], dentro = y - base[1] - s[1];
    return linha(`M${cx + lado * 20} ${fora}Q${cx} ${Math.min(fora, dentro) - arco} ${cx - lado * 16} ${dentro}`, w, cor);
  };

  const b = r.boca ?? {};
  const bx = b.x ?? 240, by = b.y ?? 296, w = b.w ?? 1;
  const cor = b.batom ?? b.cor ?? E;
  const g = b.batom ? 8 : 7;
  const boca = (t: Boca): React.ReactNode => {
    switch (t) {
      case "ri": {
        const d = `M${bx - 30 * w} ${by - 8}Q${bx} ${by - 1} ${bx + 30 * w} ${by - 8}Q${bx + 27 * w} ${by + 27} ${bx} ${by + 27}Q${bx - 27 * w} ${by + 27} ${bx - 30 * w} ${by - 8}Z`;
        const n = 6;
        const dentes = b.dentes === "ponta"
          ? Array.from({ length: n }, (_, i) => { const p = bx - 27 * w + (i * 54 * w) / n; const q = (54 * w) / n; return `M${p} ${by - 9}L${p + q / 2} ${by + 7}L${p + q} ${by - 9}Z`; }).join("")
          : `M${bx - 34 * w} ${by - 14}H${bx + 34 * w}V${by + 3}Q${bx} ${by + 9} ${bx - 34 * w} ${by + 3}Z`;
        return <><clipPath id={`${id}bo`}><path d={d} /></clipPath><path d={d} fill={E} stroke={b.batom ?? b.cor ?? E} strokeWidth={b.batom || b.cor ? 6 : 5} strokeLinejoin="round" /><g clipPath={`url(#${id}bo)`}><ellipse cx={bx} cy={by + 25} rx={16 * w} ry="11" fill={LINGUA} />{b.dentes ? <path d={dentes} fill="#fff" /> : null}</g></>;
      }
      case "o": return <ellipse cx={bx} cy={by + 5} rx={11 * w} ry="13" fill={E} stroke={b.batom ?? b.cor} strokeWidth={b.batom || b.cor ? 5 : undefined} />;
      case "bocejo": return <><ellipse cx={bx} cy={by + 8} rx={17 * w} ry="19" fill={E} stroke={b.batom ?? b.cor} strokeWidth={b.batom || b.cor ? 5 : undefined} /><ellipse cx={bx} cy={by + 18} rx={10 * w} ry="7" fill={LINGUA} /></>;
      case "reta": return linha(`M${bx - 13 * w} ${by + 2}Q${bx} ${by - 1} ${bx + 15 * w} ${by - 1}`, g, cor);
      case "onda": return linha(`M${bx - 26 * w} ${by + 3}Q${bx - 17 * w} ${by - 10} ${bx - 9 * w} ${by + 1}T${bx + 9 * w} ${by + 1}T${bx + 26 * w} ${by - 2}`, g, cor);
      case "triste": return linha(`M${bx - 17 * w} ${by + 10}Q${bx} ${by - 9} ${bx + 17 * w} ${by + 10}`, g + 1, cor);
      case "lingua": return <><path d={`M${bx - 2} ${by + 3}V${by + 16}A12 12 0 0 0 ${bx + 22} ${by + 16}V${by - 1}Z`} fill={LINGUA} /><path d={`M${bx + 10} ${by + 4}V${by + 15}`} stroke="#E0567A" strokeWidth="3" strokeLinecap="round" />{linha(`M${bx - 24 * w} ${by - 6}Q${bx} ${by + 14} ${bx + 26 * w} ${by - 8}`, g, cor)}</>;
      case "beijo": return linha(`M${bx - 5} ${by - 10}Q${bx + 14} ${by - 9} ${bx + 1} ${by + 2}Q${bx + 14} ${by + 11} ${bx - 5} ${by + 14}`, 8, b.batom ?? "#E5547F");
      case "canto": return linha(`M${bx - 20 * w} ${by + 2}Q${bx + 6} ${by + 15} ${bx + 24 * w} ${by - 8}`, g, cor);
      case "calma": return linha(`M${bx - 13 * w} ${by - 1}Q${bx} ${by + 8} ${bx + 13 * w} ${by - 1}`, g, cor);
      default: return linha(`M${bx - 22 * w} ${by - 4}Q${bx} ${by + 16} ${bx + 22 * w} ${by - 4}`, g, cor);
    }
  };
  const tipo = x.boca ?? r.sorriso ?? "padrao";
  const abre = tipo === "ri" || tipo === "o" || tipo === "bocejo" || tipo === "lingua";
  const bico = <>
    {abre ? <g className="mascot-g-bico"><path d="M212 306Q240 294 268 306Q266 346 240 350Q214 346 212 306Z" fill={E} /><path d="M218 330Q240 322 262 330Q258 352 240 354Q222 352 218 330Z" fill="#E8930F" /><ellipse cx="240" cy="326" rx="12" ry="7" fill={LINGUA} /></g> : null}
    <path d={abre ? "M204 262Q240 232 276 262Q282 292 240 314Q198 292 204 262Z" : "M204 266Q240 236 276 266Q282 300 240 330Q198 300 204 266Z"} fill="#FFB62E" stroke="#D9820A" strokeWidth="5" strokeLinejoin="round" />
  </>;
  const focinho = kind === "capivara" && !abre ? linha(`M240 300V${by + 2}`, 6) : null;
  return <>{sob(-1)}{sob(1)}{olho(-1, x.e ?? "aberto")}{olho(1, x.r ?? "aberto")}{focinho}{r.bico ? bico : boca(tipo)}{x.extra}</>;
}

/** O que o mascote segura ou veste conforme o que está acontecendo. */
export type Objeto = "cafe" | "caderno" | "lupa" | "moeda" | "cobertor" | "festa" | "agua";
const pata = <ellipse cx="0" cy="30" rx="26" ry="19" fill="var(--m-paw, #B9A6FF)" stroke="#fff" strokeOpacity="0.55" strokeWidth="4" />;
export const OBJETO: Record<Objeto, React.ReactNode> = {
  cafe: <g transform="translate(338 338)"><path d="M-26 -26H22V10Q22 24 8 24H-12Q-26 24 -26 10Z" fill="#fff" stroke="var(--m-rim-0,#6D4AFF)" strokeWidth="6" strokeLinejoin="round" /><path d="M22 -14H30Q42 -14 42 -3T30 8H22" fill="none" stroke="var(--m-rim-0,#6D4AFF)" strokeWidth="7" /><path d="M-22 -22H18V-14H-22Z" fill="#8A5A2B" /><g className="mascot-g-vapor" fill="none" stroke="#A89FC7" strokeWidth="6" strokeLinecap="round"><path d="M-14 -36Q-22 -47 -14 -58M6 -36Q-2 -47 6 -58" /></g>{pata}</g>,
  caderno: <g transform="translate(330 334)"><g transform="rotate(8)"><rect x="-38" y="-40" width="70" height="78" rx="10" fill="var(--m-rim-0,#6D4AFF)" /><rect x="-30" y="-34" width="56" height="66" rx="6" fill="#fff" /><path d="M-20 -18H16M-20 -4H16M-20 10H4" stroke="#CFC7EE" strokeWidth="6" strokeLinecap="round" /></g><g className="mascot-x-escreve"><path d="M10 12L44 -36L56 -28L22 20L8 24Z" fill="#FFC93C" stroke="#E0901A" strokeWidth="3" strokeLinejoin="round" /><path d="M8 24L10 14L19 20Z" fill="#17142B" /></g><g transform="translate(-6 8)">{pata}</g></g>,
  lupa: <g transform="translate(336 316)" className="mascot-x-procura"><path d="M16 18L40 48" stroke="var(--m-rim-3,#6D4AFF)" strokeWidth="16" strokeLinecap="round" /><circle r="30" fill="#DDF3FF" fillOpacity="0.75" stroke="var(--m-rim-0,#6D4AFF)" strokeWidth="9" /><path d="M-15 -8Q-10 -18 2 -19" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" /></g>,
  moeda: <g transform="translate(338 330)"><g className="mascot-x-moeda"><circle r="32" fill="#FFC93C" stroke="#E0901A" strokeWidth="6" /><circle r="22" fill="none" stroke="#F0B020" strokeWidth="4" /><path d="M-13 10V-10H-5Q3 -10 3 -4T-5 2H-13M-5 2L3 10M20 -7Q17 -11 12 -10Q6 -8 9 -3L16 1Q21 5 16 9Q10 12 6 7" fill="none" stroke="#A9670A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></g></g>,
  agua: <g transform="translate(340 330)"><path d="M-22 -30H22L16 26Q15 32 8 32H-8Q-15 32 -16 26Z" fill="#fff" fillOpacity="0.8" stroke="#6BB8EE" strokeWidth="6" strokeLinejoin="round" /><path d="M-18 -8Q-8 -14 0 -8T18 -8L14 25Q13 28 8 28H-8Q-13 28 -14 25Z" fill="#8FD0F7" />{pata}</g>,
  festa: <g className="mascot-x-confete">{[[372, 196, 20, "#FF6F9A"], [404, 250, 50, "#4C9BFF"], [98, 214, -20, "#3FC48C"], [70, 268, 35, "#FFC93C"], [388, 306, 10, "#3FC48C"], [104, 146, 60, "#4C9BFF"]].map(([x, y, a, c]) => <rect key={`${x}`} x={+x - 8} y={+y - 6} width="16" height="12" rx="3" transform={`rotate(${a} ${x} ${y})`} fill={c as string} />)}<circle cx="408" cy="200" r="8" fill="#FFC93C" /><circle cx="78" cy="176" r="8" fill="#FF6F9A" /><path d="M396 146Q412 136 420 152M58 312Q74 300 82 316" fill="none" stroke="#FF8A3D" strokeWidth="7" strokeLinecap="round" /></g>,
  cobertor: <g><path d="M104 74A34 34 0 1 0 130 122A27 27 0 0 1 104 74Z" fill="#FFD75E" /><path d="M94 338Q168 316 240 330T386 338Q398 404 372 414Q240 430 108 414Q82 404 94 338Z" fill="var(--m-rim-0,#6D4AFF)" /><path d="M94 338Q168 316 240 330T386 338L388 360Q312 344 240 352T92 360Z" fill="#fff" /><g fill="#fff" opacity="0.35"><circle cx="146" cy="386" r="7" /><circle cx="206" cy="394" r="7" /><circle cx="270" cy="384" r="7" /><circle cx="332" cy="392" r="7" /></g></g>,
};

/** Para quem ainda não vê a receita, cada humor novo vira o atual mais parecido. */
export const HUMOR_ATUAL: Partial<Record<MascotMood, MascotMood>> = {
  estrela: "happy", amor: "happy", riso: "happy",
  orgulho: "neutral", relax: "neutral", sono: "neutral", dormindo: "neutral", curioso: "neutral",
  tonto: "worried",
};
