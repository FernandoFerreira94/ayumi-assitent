"use client";

import { useId, useSyncExternalStore } from "react";
import { todayStr } from "@/lib/dates";
import { useGlassPreview } from "@/features/glass/useGlass";
import { seasonOn, type Season } from "./season";
import { mascotBody } from "./MascotBodies";
import { MASCOTS, NOVOS, type MascotKind } from "./mascots";
import { HUMOR_ATUAL, OBJETO, rostoReceita, type Objeto } from "./Receitas";
import { seasonLayers } from "./SeasonAccessory";
import { rosto } from "./Rostos";
import { useMascotKind } from "./useMascotKind";

/*
 * Bolha, o mascote, redesenhada em SVG a partir da prancha (lá é canvas).
 * Provisória: a peça final com todos os humores vem da thread do mascote e substitui este arquivo.
 */
const BODY = [
  [158.4, 274.4, 81.6],
  [321.6, 281.2, 74.8],
  [240, 206.4, 102],
  [240, 308.4, 81.6],
] as const;
// Cores pelas variáveis do mascote escolhido (mascot-themes.css); a Bolha é a reserva (ex.: ícones gerados)
const RIM = ["#6D4AFF", "#B9A6FF", "#FF8FB1", "#E5547F", "#8E73FF"].map((c, i) => `var(--m-rim-${i}, ${c})`);
const EYE = "var(--m-eye, #3B22B8)";
const HAPPY_L = "M185.96 255.83A18 18 0 0 1 218.04 255.83";
const HAPPY_R = "M261.96 255.83A18 18 0 0 1 294.04 255.83";
const SMILE = "M249.7 293.05A12 12 0 0 1 230.3 293.05";

/**
 * shy: tapa os olhos (senha escondida) · peek: espia (senha à mostra) · thinking: olhos de luz,
 * enquanto espera o servidor · worried: erro · wink: piscadinha (reação ao toque no login) ·
 * focused: olha para baixo com a boquinha apertada e uma gotinha de suor (agendando) ·
 * alert: olhos arregalados, sobrancelhas no alto e boquinha em "o" (aviso) · sad: sobrancelhas caídas,
 * boca para baixo e uma lágrima (erro no toast; traços grossos para ler em 30 px).
 */
export type MascotMood =
  "neutral" | "happy" | "shy" | "peek" | "thinking" | "worried" | "wink" | "focused" | "alert" | "sad"
  | "sono" | "dormindo" | "estrela" | "amor" | "riso" | "tonto" | "orgulho" | "relax" | "curioso";

/** Roupa do clima da prancha "Humores do Mimo", por cima de qualquer humor. */
export type MascotWeather = "rain" | "cold" | "hot" | "sun";

const noop = () => () => {};

const drop = (x: number, y: number, s = 1) =>
  `M${x} ${y - 14 * s}Q${x + 11 * s} ${y + 2 * s} ${x} ${y + 8 * s}Q${x - 11 * s} ${y + 2 * s} ${x} ${y - 14 * s}Z`;

const OUTFIT: Record<MascotWeather, React.ReactNode> = {
  rain: (
    <>
      <path
        d="M118 112l-4 14M146 84l-4 14M92 168l-4 14M386 196l-4 14M402 150l-4 14"
        stroke="#9C8FD6"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <g transform="translate(312 122) rotate(10) scale(0.56)">
        <path d="M0 -10V150Q0 175 -22 170" fill="none" stroke="#17142B" strokeWidth="14" strokeLinecap="round" />
        <path d="M-150 0Q0 -150 150 0Q113 -22 75 0Q38 -22 0 0Q-37 -22 -75 0Q-112 -22 -150 0Z" fill="#6D4AFF" />
        <path d="M0 -94Q0 -80 14 -80Q0 -80 0 -66Q0 -80 -14 -80Q0 -80 0 -94Z" fill="#FF8FB1" />
      </g>
    </>
  ),
  // A touca do frio é chapéu (COLD_HAT): segue as regras de chapéu de cada mascote
  cold: (
    <>
      <path d="M150 320Q240 350 330 320L334 348Q240 380 146 348Z" fill="#E5547F" />
      <path d="M290 340H318L326 398H296Z" fill="#FF8FB1" />
    </>
  ),
  hot: (
    <>
      <path d={drop(330, 200, 1.3)} fill="#D6EAFF" stroke="#8E73FF" strokeWidth="2" className="mascot-drop" />
      <path d={drop(150, 228)} fill="#D6EAFF" stroke="#8E73FF" strokeWidth="2" />
      <path d="M226 292A14 14 0 0 0 254 292Z" fill={EYE} />
      <ellipse cx="240" cy="302" rx="9" ry="10" fill="#FF8FB1" />
    </>
  ),
  // Os óculos usam o degradê <id>o, definido em <defs> no componente
  sun: <path d="M230 246Q240 238 250 246" fill="none" stroke="#17142B" strokeWidth="6" strokeLinecap="round" />,
};

const COLD_HAT = (
  <>
    <path d="M158 128A82 52 0 0 1 322 128Z" fill="#FF8FB1" />
    <rect x="156" y="118" width="168" height="24" rx="6" fill="#E5547F" />
    <path
      d="M166 121v18M180 121v18M194 121v18M208 121v18M222 121v18M236 121v18M250 121v18M264 121v18M278 121v18M292 121v18M306 121v18"
      stroke="#fff"
      strokeOpacity="0.5"
      strokeWidth="3"
    />
    <circle cx="240" cy="84" r="14" fill="#fff" />
  </>
);

// Sol atrás da Bolha: desenhado antes do corpo
const SUN = (
  <g stroke="#FFD08A" strokeWidth="5" strokeLinecap="round">
    <circle cx="372" cy="112" r="20" fill="#FFD08A" stroke="none" />
    <path d="M372 80v-8M372 144v8M340 112h-8M404 112h8M349 89l-6-6M395 135l6 6M395 89l6-6" />
  </g>
);

export function Mascot({
  mood = "neutral",
  size = 48,
  className = "",
  idle = false,
  look,
  weather: weatherProp,
  season: seasonProp,
  kind: kindProp,
  objeto,
  flat = false,
  children,
}: {
  mood?: MascotMood;
  /** Roupa do clima de hoje; sem ela o desenho fica como sempre. */
  weather?: MascotWeather;
  /**
   * Acessório de data comemorativa. Sem a prop, vem sozinho pela data de hoje (só a partir de 48 px,
   * menor que isso o enfeite vira ruído, como no ícone do toast); null desliga.
   */
  season?: Season | null;
  /** Qual mascote desenhar; sem a prop, o que a pessoa escolheu em Meu perfil. */
  kind?: MascotKind;
  /** O que ele segura ou veste (café, lupa, cobertor...). Só na prévia e a partir de 40 px. */
  objeto?: Objeto;
  size?: number;
  /** Sem filtros SVG (só degradês): leve para listas e toasts. Sem a prop, vale quando `size < 40`. */
  flat?: boolean;
  className?: string;
  /** Parada na tela: pisca e olha em volta sozinha (animações em globals.css). */
  idle?: boolean;
  /** Desloca o rosto (em unidades do desenho) para a Bolha olhar para algo, como o campo de e-mail. */
  look?: readonly [number, number];
  /** Desenhado por cima do corpo, no mesmo sistema de coordenadas (ex.: a folhinha que ela segura). */
  children?: React.ReactNode;
}) {
  const id = useId();
  // O volume 3D usa filtros SVG; pequeno demais (toast, sino) eles só custam e borram
  const noFilter = flat || size < 40;
  const fx = (suffix: string) => (noFilter ? undefined : `url(#${id}${suffix})`);
  // A data de hoje só é lida no aparelho: páginas geradas no build não ficam presas na data do build
  const today = useSyncExternalStore(noop, todayStr, () => null);
  const season = seasonProp !== undefined ? seasonProp : size >= 48 && today ? seasonOn(today) : null;
  // A data ganha da roupa do clima, menos da chuva: o guarda-chuva aparece junto com o enfeite
  const weather = season && weatherProp !== "rain" ? undefined : weatherProp;
  const extra = season ? seasonLayers(season, id) : null;
  const chosen = useMascotKind();
  const kind = kindProp ?? chosen;
  // Receita (rostos, expressões e objetos de 28/12): conta da prévia e os mascotes que só existem nela
  const receita = useGlassPreview() || NOVOS.includes(kind);
  const humor = receita ? mood : (HUMOR_ATUAL[mood] ?? mood);
  const proprio = rosto(kind, humor, id) ?? (receita ? rostoReceita(kind, humor, id) : null);
  // Masculinos não têm bochecha; Capivara e Papagaio desenham a deles
  const blush = kind !== "capivara" && kind !== "papagaio" && MASCOTS.find((m) => m.id === kind)?.group !== "masculino";
  const body = kind === "bolha" ? null : mascotBody(kind, id);
  const circles = (grow: number) => BODY.map(([cx, cy, r]) => <circle key={cx + cy} cx={cx} cy={cy} r={r + grow} />);
  // Olhos de vidro: degradê vertical e dois reflexos (um grande em cima, um pontinho embaixo)
  const glassEye = (cx: number, rx: number, ry: number) => (
    <>
      <ellipse cx={cx} cy="254" rx={rx} ry={ry} fill={`url(#${id}e)`} />
      <path
        d={`M${cx - rx + 3} ${254 + ry * 0.35}A${rx - 3} ${ry * 0.55} 0 0 0 ${cx + rx - 3} ${254 + ry * 0.35}`}
        fill="none"
        stroke="#fff"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.35"
      />
      <ellipse cx={cx - 5} cy="243" rx="7" ry="9.5" fill="#fff" />
      <circle cx={cx + 6} cy="266" r="3.4" fill="#fff" opacity="0.9" />
    </>
  );
  const openEyes = (
    <g className="mascot-blink">
      {glassEye(202, 16, 25)}
      {glassEye(278, 16, 25)}
    </g>
  );
  const stroke = { fill: "none", stroke: EYE, strokeLinecap: "round" } as const;
  let face: React.ReactNode;
  switch (humor) {
    case "happy":
      face = <path d={`${HAPPY_L}${HAPPY_R}`} {...stroke} strokeWidth="11" />;
      break;
    case "wink":
      face = (
        <>
          {glassEye(202, 16, 25)}
          <path d={HAPPY_R} {...stroke} strokeWidth="11" />
        </>
      );
      break;
    case "shy":
      face = (
        <>
          <path
            d="M215.37 256.81A15 15 0 0 1 188.63 256.81M291.37 256.81A15 15 0 0 1 264.63 256.81"
            {...stroke}
            strokeWidth="8"
          />
          <g fill="var(--m-paw, #B9A6FF)">
            <ellipse cx="196" cy="262" rx="26" ry="20" transform="rotate(-17 196 262)" />
            <ellipse cx="284" cy="262" rx="26" ry="20" transform="rotate(17 284 262)" />
          </g>
        </>
      );
      break;
    case "peek":
      face = (
        <>
          <path d="M187 262A15 10 0 0 0 217 262ZM263 262A15 10 0 0 0 293 262Z" fill={EYE} />
          <path d="M185 262H219M261 262H295" {...stroke} strokeWidth="6" />
        </>
      );
      break;
    case "thinking":
      face = (
        <g className="mascot-think">
          <ellipse cx="202" cy="254" rx="16" ry="25" fill={`url(#${id}r)`} />
          <ellipse cx="278" cy="254" rx="16" ry="25" fill={`url(#${id}r)`} />
          <ellipse cx="199" cy="247" rx="3.5" ry="7" fill="#fff" opacity="0.85" />
          <ellipse cx="275" cy="247" rx="3.5" ry="7" fill="#fff" opacity="0.85" />
        </g>
      );
      break;
    case "worried":
      face = (
        <>
          {openEyes}
          <path d="M182 222L212 212M298 222L268 212" {...stroke} strokeWidth="6" />
        </>
      );
      break;
    case "alert":
      face = (
        <>
          {openEyes}
          <path d="M182 220Q202 204 222 220M258 220Q278 204 298 220" {...stroke} strokeWidth="10" />
          <ellipse cx="240" cy="302" rx="13" ry="16" fill={EYE} />
        </>
      );
      break;
    case "sad":
      face = (
        <>
          {openEyes}
          <path d="M180 224L214 210M300 224L266 210" {...stroke} strokeWidth="10" />
          <path d="M226 304A20 20 0 0 1 254 304" {...stroke} strokeWidth="10" />
          <path d="M300 262C316 284 316 304 300 304C284 304 284 284 300 262Z" fill="#4C9BFF" />
        </>
      );
      break;
    case "focused":
      face = (
        <>
          <g transform="translate(0 9)">{openEyes}</g>
          <path
            d="M326 165C333.8 174.7 333.2 183.2 326 183.2C318.8 183.2 318.2 174.7 326 165Z"
            fill="#9CCBFF"
            className="mascot-drop"
          />
        </>
      );
      break;
    default:
      face = openEyes;
  }
  // Boca: some quando tapa os olhos ou pensa; vira para baixo no erro; apertada quando concentrada
  const mouth =
    weather === "hot"
      ? null // a língua de fora vem na roupa do calor
      : humor === "worried"
        ? "M230.29 298.95A12 12 0 0 1 249.71 298.95"
        : humor === "focused"
          ? "M236 291Q246 294 256 290"
          : humor === "shy" || humor === "thinking" || humor === "alert" || humor === "sad"
            ? null
            : SMILE;

  // Gorro, pompom e guarda-chuva passam do topo da cabeça: com roupa, o quadro ganha altura.
  // Os acessórios de data vão mais longe (chapéu, balão, confete): quadro maior dos lados também.
  // Nos outros mascotes a cabeça fica mais baixa: o enfeite desce junto (dy) e o quadro cresce embaixo.
  const dy = body?.dy ?? 0;
  const bodyTop = body ? body.top : 95;
  const [left, top, w] = season ? [40, 10, 400] : [70, weather ? Math.min(bodyTop, 60 + dy) : bodyTop, 340];
  const h = season ? 400 + dy : 400 - top;
  const shift = dy ? `translate(0 ${dy})` : undefined;
  // Chapéu da data ou touca do frio: atrás do cabelo (hatLayer "mid"), coque dentro (hatDy) e
  // quem já usa boné/lenço tira o dele (capOff)
  const hatNode = extra?.hat ?? (weather === "cold" ? COLD_HAT : null);
  const hatDy = body?.hatDy ?? dy;
  const hat = hatNode ? <g transform={hatDy ? `translate(0 ${hatDy})` : undefined}>{hatNode}</g> : null;
  const hatMid = body?.hatLayer === "mid";
  const bodyFront = hatNode && body?.capOff ? body.capOff : body?.front;

  return (
    <svg
      data-chapeu={hatNode ? "" : undefined}
      viewBox={`${left} ${top} ${w} ${h}`}
      width={size}
      height={(size * h) / w}
      className={`${idle ? "mascot-idle" : ""} ${className}`}
      overflow={noFilter ? undefined : "visible"}
      aria-hidden="true"
    >
      <defs>
        {/* userSpaceOnUse: um degradê só para o corpo todo, sem emenda entre os círculos */}
        <radialGradient id={`${id}b`} gradientUnits="userSpaceOnUse" cx="196" cy="158" r="270" fx="190" fy="150">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.38" stopColor="var(--m-body-0, #FDFCFF)" />
          <stop offset="0.78" stopColor="var(--m-body-1, #E6DEFF)" />
          <stop offset="1" style={{ stopColor: `color-mix(in srgb, var(--m-body-1, #E6DEFF) 70%, ${RIM[0]})` }} />
        </radialGradient>
        {/* Brilho especular macio (some na borda) e luz rebatida embaixo, como num objeto de vinil */}
        <radialGradient id={`${id}sp`}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="0.6" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}e`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${EYE} 55%, #000)` }} />
          <stop offset="0.55" stopColor={EYE} />
          <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${EYE} 62%, #fff)` }} />
        </linearGradient>
        {noFilter ? null : (
          <>
            {/* Sombra por dentro (luz em cima à esquerda) e brilho de borda, na cor do tema */}
            <filter id={`${id}i`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur in="SourceAlpha" stdDeviation="22" result="b" />
              <feOffset in="b" dx="-14" dy="-24" result="o1" />
              <feComposite in="SourceAlpha" in2="o1" operator="arithmetic" k2="1" k3="-1" result="r1" />
              <feFlood style={{ floodColor: RIM[0] }} floodOpacity="0.62" />
              <feComposite in2="r1" operator="in" result="sh" />
              <feOffset in="b" dx="7.2" dy="12.6" result="o2" />
              <feComposite in="SourceAlpha" in2="o2" operator="arithmetic" k2="1" k3="-1" result="r2" />
              <feFlood floodColor="#fff" floodOpacity="0.9" />
              <feComposite in2="r2" operator="in" result="hl" />
              <feGaussianBlur in="SourceAlpha" stdDeviation="6" result="b2" />
              <feOffset in="b2" dx="0" dy="-9" result="o3" />
              <feComposite in="SourceAlpha" in2="o3" operator="arithmetic" k2="1" k3="-1" result="r3" />
              <feFlood style={{ floodColor: RIM[2] }} floodOpacity="0.55" />
              <feComposite in2="r3" operator="in" result="bounce" />
              <feMerge>
                <feMergeNode in="SourceGraphic" />
                <feMergeNode in="sh" />
                <feMergeNode in="bounce" />
                <feMergeNode in="hl" />
              </feMerge>
            </filter>
            <filter id={`${id}d`} x="-30%" y="-30%" width="160%" height="170%">
              <feDropShadow dx="0" dy="22" stdDeviation="14" style={{ floodColor: RIM[0] }} floodOpacity="0.38" />
            </filter>
            <filter id={`${id}s`} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" />
            </filter>
          </>
        )}
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
          {RIM.map((c, i) => (
            <stop key={c} offset={i / (RIM.length - 1)} stopColor={c} />
          ))}
        </linearGradient>
        <radialGradient id={`${id}c`}>
          <stop offset="0" stopColor="var(--m-cheek, #FF8FB1)" stopOpacity="0.75" />
          <stop offset="1" stopColor="var(--m-cheek, #FF8FB1)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}o`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#17142B" />
          <stop offset="0.5" stopColor="#3B22B8" />
          <stop offset="1" stopColor="#17142B" />
        </linearGradient>
      </defs>
      {weather === "sun" ? SUN : null}
      {extra?.back ? <g transform={shift}>{extra.back}</g> : null}
      {body ? (
        <>
          {body.back}
          {/* Silhueta duas vezes: borda furta-cor (traço grosso) e o miolo de vidro por cima */}
          <g filter={fx("d")}>
            <g fill={`url(#${id}r)`} stroke={`url(#${id}r)`} strokeWidth="18" strokeLinejoin="round">
              {body.shapes}
            </g>
          </g>
          <g fill={`url(#${id}b)`} filter={fx("i")}>
            {body.shapes}
          </g>
          {hatMid ? hat : null}
          {body.detail}
          {body.gloss}
        </>
      ) : (
        <>
          <g filter={fx("d")}>
            <g fill={`url(#${id}r)`}>{circles(0)}</g>
          </g>
          <g fill={`url(#${id}b)`} filter={fx("i")}>
            {circles(-8)}
          </g>
          {noFilter ? null : (
            <>
              <ellipse cx="196" cy="172" rx="86" ry="54" transform="rotate(-30 196 172)" fill={`url(#${id}sp)`} opacity="0.7" />
              <ellipse
                cx="178"
                cy="150"
                rx="46"
                ry="17"
                transform="rotate(-34 178 150)"
                fill="#fff"
                opacity="0.85"
                filter={fx("s")}
              />
            </>
          )}
          <ellipse cx="180" cy="148" rx="30" ry="9" transform="rotate(-34 180 148)" fill="#fff" />
          <circle cx="230" cy="132" r="8" fill="#fff" opacity="0.95" />
          <ellipse cx="338" cy="230" rx="14" ry="6" transform="rotate(40 338 230)" fill="#fff" opacity="0.5" />
        </>
      )}
      {/* Bochecha rosada é coisa de Bolha, feminino e bichos: os masculinos ficam sem */}
      {blush ? (
        <>
          <circle cx="172" cy="296" r="24" fill={`url(#${id}c)`} />
          <circle cx="308" cy="296" r="24" fill={`url(#${id}c)`} />
        </>
      ) : null}
      {bodyFront}
      {/* Rosto em grupos: .mascot-look move o rosto todo, .mascot-blink fecha só os olhos */}
      <g
        className="mascot-look"
        style={
          look
            ? { transform: `translate(${look[0]}px, ${look[1]}px)`, transition: "transform 0.25s ease-out" }
            : undefined
        }
      >
        {proprio ?? face}
        {proprio ? null : mouth === SMILE && body?.mouth ? body.mouth : mouth ? <path d={mouth} {...stroke} strokeWidth="6" /> : null}
        {weather === "sun" ? (
          <g fill={`url(#${id}o)`}>
            <rect x="166" y="232" width="66" height="46" rx="16" />
            <rect x="248" y="232" width="66" height="46" rx="16" />
          </g>
        ) : null}
        {extra?.face}
      </g>
      {weather ? OUTFIT[weather] : null}
      {hatMid ? null : hat}
      {extra?.front ? <g transform={shift}>{extra.front}</g> : null}
      {objeto && receita && size >= 40 ? OBJETO[objeto] : null}
      {children}
    </svg>
  );
}
