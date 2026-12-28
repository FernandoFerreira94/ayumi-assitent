import type { MascotKind } from "./mascots";

/*
 * Corpos dos mascotes além da Bolha (prancha "Temas do Mimo"), no mesmo sistema de coordenadas de Mascot.tsx.
 * O rosto fica sempre na mesma área (170–310 × 220–310), por isso todos os humores servem para todos.
 * Cores pelas variáveis --m-* de mascot-themes.css.
 *  - shapes: silhueta, pintada duas vezes (borda furta-cor e miolo de vidro)
 *  - back: atrás da silhueta · detail: por cima do miolo · front: por cima, antes do rosto
 *  - top: onde o quadro começa (orelhas altas pedem mais espaço) · dy: quanto o alto da cabeça
 *    fica abaixo do da Bolha, para os chapéus das datas comemorativas assentarem
 *  - chapéu (gorro, chapéu de palha, cone, bruxa, touca do frio), regras da prancha de 02/12:
 *    hatLayer "mid" = o chapéu fica atrás do cabelo/crista/barbatana (entre o vidro e o detail);
 *    hatDy = altura própria do chapéu (coque: o coque fica dentro do gorro);
 *    capOff = troca o front enquanto usa chapéu (Boné e Lenço tiram o deles e põem o da data)
 *  - mouth: boca própria no lugar do sorriso (dentinhos do Tubarão e do Dino)
 */
export type Body = {
  top: number;
  dy: number;
  shapes: React.ReactNode;
  back?: React.ReactNode;
  detail?: React.ReactNode;
  front?: React.ReactNode;
  gloss: React.ReactNode;
  hatLayer?: "mid";
  hatDy?: number;
  capOff?: React.ReactNode;
  mouth?: React.ReactNode;
};

const v = (name: string) => `var(--m-${name})`;

// Cabelo da parte de cima da cabeça, igual em várias pessoas (franja curta que desce dos lados)
const HAIR_TOP = "M126 232A120 120 0 0 1 354 232Q330 196 290 190Q262 186 240 196Q218 186 190 190Q150 196 126 232Z";
const HAIR_CAP = "M126 232A120 120 0 0 1 354 232Q330 200 290 196Q262 192 240 204Q218 192 190 196Q150 200 126 232Z";
const QUIFF = "M172 168Q176 108 244 100Q286 74 330 94Q306 104 310 120Q334 140 322 172Z";
const SPIKES = "M168 172L182 126L206 154ZM214 150L240 100L266 150ZM274 154L298 126L312 172Z";
const FIN = "M214 156Q246 78 296 66Q276 108 284 162Z";

const ring = (cx: number, cy: number, r: number, n: number, from: number, step: number, size: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((from + i * step) * Math.PI) / 180;
    return <circle key={i} cx={+(cx + Math.cos(a) * r).toFixed(1)} cy={+(cy + Math.sin(a) * r).toFixed(1)} r={size} />;
  });

const braid = (x: number) => [244, 276, 308, 340, 372].map((y) => <ellipse key={y} cx={x} cy={y} rx="17" ry="19" />);

function earPair(id: string) {
  return [
    [194, -12],
    [286, 12],
  ].map(([x, r]) => (
    <g key={x} transform={`rotate(${r} ${x} 104)`}>
      <ellipse cx={x} cy="104" rx="28" ry="74" fill={`url(#${id}r)`} />
      <ellipse cx={x} cy="106" rx="18" ry="62" fill={v("body-0")} />
      <ellipse cx={x} cy="110" rx="9" ry="46" fill={v("cheek")} opacity="0.6" />
    </g>
  ));
}

const gloss = (x: number, y: number, rot: number, dx: number, dy: number, opacity = 0.85) => (
  <>
    <ellipse cx={x} cy={y} rx="30" ry="12" transform={`rotate(${rot} ${x} ${y})`} fill="#fff" opacity={opacity} />
    <circle cx={x + dx} cy={y + dy} r="6" fill="#fff" opacity={opacity} />
  </>
);

export function mascotBody(kind: Exclude<MascotKind, "bolha">, id: string): Body {
  switch (kind) {
    case "capivara":
      return {
        top: 78, dy: 30,
        shapes: (<>
          <circle cx="152" cy="172" r="24" /><circle cx="328" cy="172" r="24" />
          <path d="M240 142C306 142 344 176 354 236C364 306 340 388 240 388C140 388 116 306 126 236C136 176 174 142 240 142Z" />
        </>),
        detail: (<>
          <circle cx="152" cy="170" r="12" fill={v("x")} opacity="0.75" /><circle cx="328" cy="170" r="12" fill={v("x")} opacity="0.75" />
          <path d="M240 254C292 254 316 276 316 314C316 354 286 374 240 374C194 374 164 354 164 314C164 276 188 254 240 254Z" fill={v("x")} opacity="0.55" />
          <ellipse cx="216" cy="288" rx="9" ry="7" fill={v("eye")} /><ellipse cx="264" cy="288" rx="9" ry="7" fill={v("eye")} />
          <circle cx="144" cy="284" r="20" fill={v("cheek")} opacity="0.45" /><circle cx="336" cy="284" r="20" fill={v("cheek")} opacity="0.45" />
          <g className="g-fruta">
            <ellipse cx="240" cy="142" rx="30" ry="7" fill={v("rim-3")} opacity="0.35" />
            <circle cx="240" cy="116" r="28" fill="#FF9F2E" /><path d="M262 100A28 28 0 0 1 222 137A34 34 0 0 0 262 100Z" fill="#E77A0C" opacity="0.6" />
            <ellipse cx="229" cy="106" rx="9" ry="5" transform="rotate(-35 229 106)" fill="#fff" opacity="0.75" />
            <path d="M240 90Q250 72 274 80Q264 98 240 90Z" fill="#4E9A2B" />
          </g>
        </>),
        gloss: <ellipse cx="184" cy="180" rx="26" ry="9" transform="rotate(-30 184 180)" fill="#fff" opacity="0.6" />,
      };
    case "papagaio":
      return {
        top: 78, dy: 40,
        back: (<g className="g-crista">
          <path d="M228 168Q176 134 178 92Q222 100 246 158Z" fill={v("rim-2")} /><path d="M234 164Q222 110 250 76Q276 116 256 164Z" fill="#FF6B4A" /><path d="M248 166Q268 118 312 104Q312 146 268 176Z" fill={v("rim-2")} />
        </g>),
        shapes: <circle cx="240" cy="268" r="120" />,
        detail: (<>
          <path d="M240 160C196 160 180 178 160 188Q196 170 240 206Q284 170 320 188C300 178 284 160 240 160Z" fill="#FF6B4A" opacity="0.9" />
          <ellipse cx="190" cy="250" rx="42" ry="46" fill="#fff" opacity="0.92" /><ellipse cx="290" cy="250" rx="42" ry="46" fill="#fff" opacity="0.92" />
          <path d="M132 296Q150 350 196 372Q150 356 132 296Z" fill={v("x")} opacity="0.7" /><path d="M348 296Q330 350 284 372Q330 356 348 296Z" fill={v("x")} opacity="0.7" />
        </>),
        gloss: gloss(172, 184, -40, 36, -14, 0.7),
      };
    case "abobora":
      return {
        top: 100,
        dy: 46,
        back: (
          <>
            <path d="M240 168Q236 138 252 116" stroke={v("x")} strokeWidth="14" strokeLinecap="round" fill="none" />
            <path d="M252 132Q290 110 312 132Q284 150 252 132Z" fill="#7FA34B" />
            <path d="M256 132Q284 128 304 132" stroke={v("x")} strokeWidth="3" fill="none" />
          </>
        ),
        shapes: (
          <>
            <ellipse cx="160" cy="276" rx="86" ry="106" />
            <ellipse cx="320" cy="276" rx="86" ry="106" />
            <ellipse cx="240" cy="270" rx="104" ry="114" />
          </>
        ),
        detail: (
          <g fill="none" stroke={v("rim-0")} strokeOpacity="0.28" strokeWidth="5" strokeLinecap="round">
            <path d="M196 172Q176 270 196 372" />
            <path d="M284 172Q304 270 284 372" />
          </g>
        ),
        gloss: gloss(150, 210, -50, 26, -24),
      };
    case "mia":
      return {
        top: 85,
        dy: 36,
        shapes: (
          <>
            <path d="M136 214L142 104Q146 92 156 98L224 152Z" />
            <path d="M344 214L338 104Q334 92 324 98L256 152Z" />
            <circle cx="240" cy="264" r="124" />
          </>
        ),
        detail: (
          <>
            <path d="M150 196L154 124L198 160Z" fill={v("cheek")} opacity="0.55" />
            <path d="M330 196L326 124L282 160Z" fill={v("cheek")} opacity="0.55" />
            <path d="M232 274Q240 268 248 274L240 283Z" fill={v("cheek")} />
            <path
              d="M150 282L98 272M152 296L100 300M330 282L382 272M328 296L380 300"
              stroke={v("eye")}
              strokeOpacity="0.55"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </>
        ),
        gloss: gloss(176, 186, -40, 34, -20),
      };
    case "caramelo":
      return {
        top: 95,
        dy: 36,
        shapes: (
          <>
            <circle cx="240" cy="258" r="118" />
            <ellipse cx="240" cy="318" rx="70" ry="54" />
          </>
        ),
        front: (
          <>
            <ellipse cx="124" cy="252" rx="40" ry="78" transform="rotate(16 124 252)" fill={v("x")} opacity="0.9" />
            <ellipse cx="356" cy="252" rx="40" ry="78" transform="rotate(-16 356 252)" fill={v("x")} opacity="0.9" />
            <ellipse cx="240" cy="282" rx="13" ry="9" fill={v("eye")} />
            <ellipse cx="236" cy="279" rx="4" ry="2.5" fill="#fff" opacity="0.6" />
            <path d="M156 358Q240 390 324 358L328 374Q240 406 152 374Z" fill={v("rim-2")} />
            <circle cx="240" cy="388" r="10" fill="#FFD08A" stroke="#E0A64E" strokeWidth="3" />
          </>
        ),
        gloss: gloss(190, 172, -34, 38, -16),
      };
    case "lulu":
      return {
        top: 25,
        dy: 46,
        back: earPair(id),
        shapes: <circle cx="240" cy="270" r="120" />,
        detail: <path d="M234 278Q240 272 246 278L240 285Z" fill={v("cheek")} />,
        gloss: gloss(172, 200, -42, 32, -22),
      };
    case "pingo":
      return {
        top: 130,
        dy: 36,
        shapes: <ellipse cx="240" cy="270" rx="126" ry="126" />,
        detail: (
          <>
            <path
              d="M124 236Q122 148 240 144Q358 148 356 236Q330 196 292 202Q262 206 240 226Q218 206 188 202Q150 196 124 236Z"
              fill={v("x")}
            />
            <ellipse cx="112" cy="300" rx="22" ry="50" transform="rotate(18 112 300)" fill={v("x")} />
            <ellipse cx="368" cy="300" rx="22" ry="50" transform="rotate(-18 368 300)" fill={v("x")} />
            <ellipse cx="204" cy="394" rx="24" ry="8" fill={v("rim-2")} />
            <ellipse cx="276" cy="394" rx="24" ry="8" fill={v("rim-2")} />
          </>
        ),
        front: <path d="M226 276Q240 268 254 276L240 290Z" fill={v("rim-2")} />,
        gloss: <ellipse cx="170" cy="176" rx="28" ry="10" transform="rotate(-30 170 176)" fill="#fff" opacity="0.35" />,
      };
    case "mel":
      return {
        top: 120,
        dy: 40,
        shapes: (
          <>
            <circle cx="148" cy="164" r="36" />
            <circle cx="332" cy="164" r="36" />
            <circle cx="240" cy="266" r="120" />
          </>
        ),
        detail: (
          <>
            <circle cx="148" cy="164" r="18" fill={v("rim-2")} opacity="0.45" />
            <circle cx="332" cy="164" r="18" fill={v("rim-2")} opacity="0.45" />
            <ellipse cx="240" cy="290" rx="44" ry="30" fill={v("x")} />
            <path d="M230 276Q240 270 250 276Q246 284 240 285Q234 284 230 276Z" fill={v("eye")} />
          </>
        ),
        gloss: gloss(176, 200, -42, 32, -20),
      };
    case "bambu":
      return {
        top: 120,
        dy: 40,
        back: (
          <>
            <circle cx="146" cy="166" r="38" fill={v("rim-0")} />
            <circle cx="334" cy="166" r="38" fill={v("rim-0")} />
          </>
        ),
        shapes: <circle cx="240" cy="266" r="122" />,
        detail: (
          <>
            <ellipse cx="200" cy="258" rx="30" ry="38" transform="rotate(20 200 258)" fill={v("x")} />
            <ellipse cx="280" cy="258" rx="30" ry="38" transform="rotate(-20 280 258)" fill={v("x")} />
            <ellipse cx="240" cy="281" rx="11" ry="7" fill={v("eye")} />
          </>
        ),
        gloss: gloss(170, 196, -42, 32, -20, 0.9),
      };
    // Pessoas (prancha "Mascotes masculinos", 02/12): cabeça redonda, cabelo por cima do vidro
    case "topete":
      return {
        top: 70,
        dy: 40,
        // Chapéu atrás do topete, mais alto que o normal: aparece por cima do cabelo sem cobrir o topete
        hatLayer: "mid",
        hatDy: 6,
        shapes: (
          <>
            <circle cx="240" cy="268" r="120" />
            <path d={QUIFF} />
          </>
        ),
        // Cabelo sem filtro (dá halo): volume por degradê de gel, traço de brilho e o fio dourado da barbearia
        detail: (
          <>
            <defs>
              <linearGradient id={`${id}h`} gradientUnits="userSpaceOnUse" x1="200" y1="80" x2="300" y2="240">
                <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${v("x")} 70%, #6F8CF0)` }} />
                <stop offset="0.45" stopColor={v("x")} />
                <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${v("x")} 50%, #000)` }} />
              </linearGradient>
              <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FFF1B8" />
                <stop offset="0.5" stopColor="#E8B931" />
                <stop offset="1" stopColor="#A87A0A" />
              </linearGradient>
            </defs>
            <g fill={`url(#${id}h)`}>
              <path d="M126 232A120 120 0 0 1 354 232Q330 204 296 202Q264 200 240 214Q214 198 182 202Q148 208 126 232Z" />
              <path d={QUIFF} />
            </g>
            <path
              d="M126 230Q122 258 134 276L144 272Q138 252 142 232Z M354 230Q358 258 346 276L336 272Q342 252 338 232Z"
              style={{ fill: `color-mix(in srgb, ${v("x")} 80%, #000)` }}
            />
            <path d="M180 166Q184 120 244 108" fill="none" stroke="#5B78D8" strokeWidth="10" strokeLinecap="round" opacity="0.45" />
            <path
              d="M190 160Q198 122 246 112Q284 92 314 98"
              fill="none"
              stroke={`url(#${id}g)`}
              strokeWidth="7"
              strokeLinecap="round"
            />
            <path
              d="M214 150Q226 128 262 122"
              fill="none"
              stroke={`url(#${id}g)`}
              strokeWidth="4"
              strokeLinecap="round"
              opacity="0.9"
            />
          </>
        ),
        gloss: (
          <>
            <ellipse cx="258" cy="104" rx="22" ry="7" transform="rotate(-18 258 104)" fill="#fff" opacity="0.45" />
            {gloss(158, 238, -60, 6, 30, 0.5)}
          </>
        ),
      };
    case "barba":
      return {
        top: 120,
        dy: 40,
        shapes: (
          <>
            <circle cx="240" cy="262" r="120" />
            <ellipse cx="240" cy="326" rx="94" ry="70" />
          </>
        ),
        detail: (
          <path
            d="M150 190Q200 160 240 168Q280 160 330 190Q300 174 240 178Q180 174 150 190Z"
            fill={v("x")}
            opacity="0.5"
          />
        ),
        front: (
          <g fill={v("x")}>
            <path d="M124 270Q126 386 240 398Q354 386 356 270Q336 314 300 318Q268 320 240 328Q212 320 180 318Q144 314 124 270Z" />
            <path d="M202 287Q218 268 240 280Q262 268 278 287Q262 283 252 289Q246 282 240 287Q234 282 228 289Q218 283 202 287Z" />
          </g>
        ),
        gloss: gloss(180, 236, -48, 30, -14, 0.8),
      };
    case "bone":
      return {
        top: 110,
        dy: 40,
        shapes: <circle cx="240" cy="268" r="120" />,
        front: (
          <>
            <path d="M126 212Q126 128 240 124Q354 128 354 212Z" fill={v("rim-0")} />
            <path
              d="M240 126V206M182 136Q170 170 172 208M298 136Q310 170 308 208"
              stroke={v("x")}
              strokeOpacity="0.45"
              strokeWidth="4"
              fill="none"
            />
            <circle cx="240" cy="126" r="9" fill={v("x")} />
            <path
              d="M116 214Q180 194 240 194Q300 194 364 214Q370 228 352 228Q300 214 240 214Q180 214 128 228Q110 228 116 214Z"
              fill={v("x")}
            />
            <ellipse cx="180" cy="150" rx="22" ry="7" transform="rotate(-24 180 150)" fill="#fff" opacity="0.4" />
          </>
        ),
        capOff: <path d={HAIR_CAP} fill={v("eye")} />,
        gloss: gloss(150, 262, -70, 4, 32, 0.55),
      };
    case "coque":
      return {
        top: 78,
        dy: 40,
        hatDy: 0,
        shapes: (
          <>
            <circle cx="240" cy="268" r="120" />
            <circle cx="240" cy="124" r="34" />
          </>
        ),
        detail: (
          <>
            <path d={HAIR_TOP} fill={v("x")} />
            <circle cx="240" cy="124" r="34" fill={v("x")} />
            <rect x="214" y="150" width="52" height="12" rx="6" fill={v("rim-0")} />
            <path d="M150 330Q240 392 330 330Q312 372 240 384Q168 372 150 330Z" fill={v("x")} opacity="0.28" />
          </>
        ),
        gloss: (
          <>
            <ellipse cx="226" cy="110" rx="12" ry="6" transform="rotate(-30 226 110)" fill="#fff" opacity="0.4" />
            {gloss(158, 240, -60, 6, 30, 0.5)}
          </>
        ),
      };
    case "fone":
      return {
        top: 112,
        dy: 40,
        shapes: <circle cx="240" cy="268" r="120" />,
        detail: (
          <path d="M134 214A120 120 0 0 1 346 214Q310 192 270 196Q250 184 226 196Q176 186 134 214Z" fill={v("x")} />
        ),
        front: (
          <>
            <path
              d="M116 262Q108 132 240 128Q372 132 364 262"
              fill="none"
              stroke={v("x")}
              strokeWidth="16"
              strokeLinecap="round"
            />
            <rect x="92" y="226" width="42" height="74" rx="20" fill={v("rim-0")} />
            <rect x="346" y="226" width="42" height="74" rx="20" fill={v("rim-0")} />
            <rect x="122" y="238" width="16" height="50" rx="8" fill={v("x")} />
            <rect x="342" y="238" width="16" height="50" rx="8" fill={v("x")} />
            <circle cx="113" cy="250" r="5" fill={v("rim-2")} />
          </>
        ),
        gloss: gloss(176, 200, -42, 32, -20, 0.6),
      };
    case "oculos":
      return {
        top: 118,
        dy: 40,
        shapes: <circle cx="240" cy="268" r="120" />,
        detail: (
          <>
            <path
              d="M126 232A120 120 0 0 1 354 232Q344 196 300 186Q250 178 206 190L196 204Q170 198 126 232Z"
              fill={v("x")}
            />
            <path
              d="M206 190Q212 170 232 158"
              stroke="#fff"
              strokeOpacity="0.35"
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
            />
          </>
        ),
        front: (
          <>
            <g fill="#fff" fillOpacity="0.18" stroke={v("rim-2")} strokeWidth="7">
              <rect x="166" y="222" width="72" height="62" rx="20" />
              <rect x="242" y="222" width="72" height="62" rx="20" />
            </g>
            <path
              d="M232 240Q240 234 248 240M166 242L126 236M314 242L354 236"
              stroke={v("rim-2")}
              strokeWidth="6"
              fill="none"
              strokeLinecap="round"
            />
          </>
        ),
        gloss: gloss(160, 260, -70, 6, 30, 0.45),
      };
    case "cachos":
      return {
        top: 100,
        dy: 40,
        hatLayer: "mid",
        back: <g fill={v("x")}>{ring(240, 262, 116, 13, 150, 20, 34)}</g>,
        shapes: <circle cx="240" cy="268" r="112" />,
        detail: (
          <g fill={v("x")}>
            {[
              [170, 186],
              [204, 170],
              [240, 164],
              [276, 170],
              [310, 186],
            ].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="22" />
            ))}
          </g>
        ),
        gloss: gloss(160, 250, -70, 4, 30, 0.5),
      };
    case "franja":
      return {
        top: 118,
        dy: 40,
        hatLayer: "mid",
        back: (
          <path
            d="M104 300Q94 134 240 128Q386 134 376 300Q374 338 340 338Q354 300 352 262L128 262Q126 300 140 338Q106 338 104 300Z"
            fill={v("x")}
          />
        ),
        shapes: <circle cx="240" cy="268" r="120" />,
        detail: (
          <>
            <path
              d="M124 236Q124 150 240 146Q356 150 356 236Q342 220 324 224Q306 212 288 224Q270 212 252 224Q240 214 228 224Q210 212 192 224Q174 212 156 224Q138 220 124 236Z"
              fill={v("x")}
            />
            <path
              d="M170 168Q200 154 232 152"
              stroke="#fff"
              strokeOpacity="0.3"
              strokeWidth="5"
              fill="none"
              strokeLinecap="round"
            />
          </>
        ),
        gloss: gloss(150, 270, -80, 2, 30, 0.45),
      };
    case "rabo":
      return {
        top: 118,
        dy: 40,
        hatLayer: "mid",
        back: <path d="M300 168Q394 146 400 236Q404 312 356 352Q378 284 334 226Z" fill={v("x")} />,
        shapes: <circle cx="240" cy="268" r="120" />,
        detail: (
          <>
            <path d="M126 232A120 120 0 0 1 354 232Q332 190 282 186Q222 184 178 206Q148 218 126 232Z" fill={v("x")} />
            <circle cx="318" cy="174" r="11" fill={v("rim-0")} />
            <path
              d="M196 176Q236 160 276 162"
              stroke="#fff"
              strokeOpacity="0.3"
              strokeWidth="5"
              fill="none"
              strokeLinecap="round"
            />
          </>
        ),
        gloss: gloss(152, 262, -70, 4, 30, 0.5),
      };
    case "trancas":
      return {
        top: 128,
        dy: 40,
        hatLayer: "mid",
        shapes: <circle cx="240" cy="268" r="120" />,
        detail: (
          <>
            <path
              d="M126 238A120 120 0 0 1 354 238Q330 200 290 196Q262 192 240 204Q218 192 190 196Q150 200 126 238Z"
              fill={v("x")}
            />
            <path d="M240 150V202" stroke={v("body-1")} strokeWidth="4" strokeLinecap="round" />
          </>
        ),
        front: (
          <>
            <g fill={v("x")}>
              {braid(124)}
              {braid(356)}
            </g>
            <circle cx="124" cy="398" r="9" fill={v("rim-2")} />
            <circle cx="356" cy="398" r="9" fill={v("rim-2")} />
          </>
        ),
        gloss: gloss(180, 228, -40, 30, -12, 0.5),
      };
    case "gatinho":
      return {
        top: 84,
        dy: 40,
        hatDy: 0,
        shapes: (
          <>
            <circle cx="240" cy="268" r="120" />
            <circle cx="240" cy="128" r="32" />
          </>
        ),
        detail: (
          <>
            <path d={HAIR_TOP} fill={v("x")} />
            <circle cx="240" cy="128" r="32" fill={v("x")} />
            <rect x="212" y="152" width="56" height="10" rx="5" fill={v("rim-2")} />
          </>
        ),
        front: (
          <>
            <g fill="#fff" fillOpacity="0.18" stroke={v("rim-0")} strokeWidth="7" strokeLinejoin="round">
              <path d="M164 236Q200 220 234 236Q234 282 202 286Q170 282 166 254L152 224Z" />
              <path d="M316 236Q280 220 246 236Q246 282 278 286Q310 282 314 254L328 224Z" />
            </g>
            <path d="M234 244Q240 238 246 244" stroke={v("rim-0")} strokeWidth="6" fill="none" strokeLinecap="round" />
          </>
        ),
        gloss: gloss(156, 262, -70, 4, 30, 0.45),
      };
    case "lenco": {
      const hoops = (
        <g fill="none" stroke={v("rim-2")} strokeWidth="5">
          <circle cx="126" cy="314" r="13" />
          <circle cx="354" cy="314" r="13" />
        </g>
      );
      return {
        top: 92,
        dy: 40,
        shapes: <circle cx="240" cy="268" r="120" />,
        front: (
          <>
            <path d="M122 238Q118 128 240 122Q362 128 358 238Q300 206 240 210Q180 206 122 238Z" fill={v("rim-0")} />
            <g fill={v("rim-2")} opacity="0.8">
              {[
                [170, 176, 6],
                [206, 152, 6],
                [250, 146, 6],
                [292, 160, 6],
                [322, 194, 6],
                [226, 184, 6],
                [274, 190, 6],
                [152, 214, 5],
              ].map(([x, y, r]) => (
                <circle key={x} cx={x} cy={y} r={r} />
              ))}
            </g>
            <ellipse cx="212" cy="116" rx="30" ry="18" transform="rotate(-25 212 116)" fill={v("rim-3")} />
            <ellipse cx="268" cy="116" rx="30" ry="18" transform="rotate(25 268 116)" fill={v("rim-3")} />
            <circle cx="240" cy="124" r="13" fill={v("rim-0")} />
            {hoops}
          </>
        ),
        capOff: (
          <>
            <path d={HAIR_CAP} fill={v("eye")} />
            {hoops}
          </>
        ),
        gloss: gloss(156, 270, -70, 4, 30, 0.45),
      };
    }
    // Pessoas novas (prancha de 28/12)
    case "careca":
      return {
        top: 130, dy: 40,
        shapes: <circle cx="240" cy="268" r="120" />,
        detail: <path d="M126 246Q122 222 134 200L146 206Q138 226 140 246ZM354 246Q358 222 346 200L334 206Q342 226 340 246Z" fill={v("x")} opacity="0.28" />,
        front: (<g fill={v("x")}>
          <path d="M240 276Q216 268 200 284Q190 300 194 332Q202 366 240 372Q278 366 286 332Q290 300 280 284Q264 268 240 276ZM240 288Q256 284 266 292Q274 306 270 322Q256 332 240 332Q224 332 210 322Q206 306 214 292Q224 284 240 288Z" fillRule="evenodd" />
        </g>),
        gloss: gloss(182, 184, -40, 40, -18, 0.95),
      };
    case "bigode":
      return {
        top: 112, dy: 40,
        shapes: (<><circle cx="240" cy="268" r="120" /></>),
        detail: (<>
          <path d="M122 250Q112 140 236 134Q352 130 358 250Q348 214 322 200Q262 196 214 170Q196 204 150 208Q130 222 122 250Z" fill={v("x")} />
          <path d="M150 190Q168 158 206 150M236 160Q282 178 326 180" fill="none" stroke="#fff" strokeOpacity="0.5" strokeWidth="7" strokeLinecap="round" />
        </>),
        front: <path d="M240 284Q222 268 200 280Q180 292 164 284Q170 314 204 314Q228 314 240 300Q252 314 276 314Q310 314 316 284Q300 292 280 280Q258 268 240 284Z" fill={v("x")} />,
        gloss: gloss(152, 262, -70, 4, 30, 0.5),
      };
    case "dreads": {
      const cor = (d: string, k: string) => (<g key={k}><path d={d} fill="none" stroke={v("eye")} strokeWidth="31" strokeLinecap="round" /><path d={d} fill="none" stroke={v("x")} strokeWidth="25" strokeLinecap="round" /></g>);
      const lado = (d: string) => [cor(d, d), <g key={`${d}e`} transform="matrix(-1 0 0 1 480 0)">{cor(d, d)}</g>];
      return {
        top: 96, dy: 40, hatLayer: "mid",
        back: <>{lado("M196 150Q92 176 92 330")}{lado("M190 160Q112 200 116 368")}</>,
        shapes: <circle cx="240" cy="268" r="118" />,
        detail: (<>
          <path d="M124 240Q128 150 240 144Q352 150 356 240Q330 206 290 202Q240 196 190 202Q150 206 124 240Z" fill={v("x")} />
          {lado("M232 146Q160 150 138 236")}{lado("M236 142Q196 152 180 206")}
          {cor("M240 138V196", "m")}
          <path d="M156 166Q240 112 324 166" fill="none" stroke={v("rim-2")} strokeWidth="18" strokeLinecap="round" />
        </>),
        front: <g fill={v("rim-2")}><rect x="78" y="296" width="28" height="13" rx="6" /><rect x="374" y="296" width="28" height="13" rx="6" /><rect x="102" y="340" width="28" height="13" rx="6" /><rect x="350" y="340" width="28" height="13" rx="6" /></g>,
        gloss: gloss(160, 268, -70, 4, 28, 0.45),
      };
    }
    case "black":
      return {
        top: 62, dy: 34, hatLayer: "mid",
        back: (<>
          <g fill={v("x")}>{ring(240, 208, 92, 14, 170, 15.4, 40)}<circle cx="240" cy="200" r="104" /></g>
          <g transform="translate(322 104) rotate(34)"><path d="M-16 -30H16V-16H-16Z" fill={v("rim-2")} /><path d="M-13 -18V24M-4 -18V28M5 -18V28M13 -18V24" stroke={v("rim-2")} strokeWidth="5" strokeLinecap="round" /></g>
          <path d="M150 132Q176 96 218 86" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="10" strokeLinecap="round" />
        </>),
        shapes: <circle cx="240" cy="276" r="112" />,
        detail: <path d="M120 250Q110 144 240 140Q370 144 360 250Q334 206 290 206Q240 196 190 206Q146 206 120 250Z" fill={v("x")} />,
        gloss: gloss(156, 272, -70, 4, 30, 0.5),
      };
    case "ondas":
      return {
        top: 118, dy: 40, hatLayer: "mid",
        back: (<path d="M240 126Q100 126 100 256Q84 280 100 306Q82 332 102 356Q96 384 132 392Q176 396 170 356L172 260H308L310 356Q304 396 348 392Q384 384 378 356Q398 332 380 306Q396 280 380 256Q380 126 240 126Z" fill={v("x")} />),
        shapes: <circle cx="240" cy="268" r="116" />,
        detail: (<>
          <path d="M124 252Q124 150 240 146Q356 150 356 252Q348 214 306 200Q262 188 214 160Q206 206 160 212Q132 222 124 252Z" fill={v("x")} />
          <path d="M150 196Q166 170 198 162M240 164Q284 178 318 188" fill="none" stroke="#fff" strokeOpacity="0.32" strokeWidth="7" strokeLinecap="round" />
        </>),
        front: (<g fill={v("x")}><path d="M124 236Q104 262 122 290Q104 316 122 340Q108 366 134 384Q160 372 146 344Q158 318 140 296Q154 266 134 236Z" /><path d="M356 236Q376 262 358 290Q376 316 358 340Q372 366 346 384Q320 372 334 344Q322 318 340 296Q326 266 346 236Z" /></g>),
        gloss: gloss(166, 238, -60, 4, 26, 0.45),
      };
    case "flor":
      return {
        top: 66, dy: 34, hatLayer: "mid",
        back: (<g fill={v("x")}>{ring(240, 226, 106, 18, 150, 14, 36)}<circle cx="240" cy="206" r="108" /></g>),
        shapes: <circle cx="240" cy="276" r="112" />,
        detail: (<>
          <path d="M120 254Q110 144 240 140Q370 144 360 254Q330 214 290 212Q240 204 190 212Q150 214 120 254Z" fill={v("x")} />
          <g transform="translate(330 148)">{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-23" rx="17" ry="21" transform={`rotate(${a})`} fill="#FFC36B" />)}<circle r="12" fill="#F2603C" /></g>
          <path d="M150 140Q176 108 216 100" fill="none" stroke="#fff" strokeOpacity="0.25" strokeWidth="10" strokeLinecap="round" />
        </>),
        front: <g fill="none" stroke="#FFC36B" strokeWidth="6"><circle cx="128" cy="326" r="15" /><circle cx="352" cy="326" r="15" /></g>,
        gloss: gloss(156, 276, -70, 4, 30, 0.5),
      };
    case "perola":
      return {
        top: 108, dy: 40, hatLayer: "mid",
        back: <path d="M240 118Q98 118 98 260Q98 316 142 326L150 250H330L338 326Q382 316 382 260Q382 118 240 118Z" fill={v("x")} />,
        shapes: <circle cx="240" cy="270" r="118" />,
        detail: (<>
          <path d="M120 262Q112 152 232 138Q364 142 360 262Q354 222 326 204Q274 208 226 176Q196 214 150 214Q128 230 120 262Z" fill={v("x")} />
          <path d="M146 200Q164 166 206 154M244 160Q290 182 330 182M232 152Q286 154 322 164" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="6" strokeLinecap="round" />
        </>),
        front: (<>{[122, 358].map((x) => <g key={x}><circle cx={x} cy="322" r="14" fill="#FFFDF5" stroke="#D9CDB4" strokeWidth="4" /><circle cx={x - 4} cy="317" r="4" fill="#fff" /></g>)}</>),
        gloss: gloss(156, 260, -70, 4, 30, 0.5),
      };
    case "pompom":
      return {
        top: 88, dy: 40, hatLayer: "mid",
        back: (<g fill={v("x")}><circle cx="140" cy="154" r="46" /><circle cx="340" cy="154" r="46" /></g>),
        shapes: <circle cx="240" cy="268" r="120" />,
        detail: (<>
          <path d="M124 240Q126 152 240 146Q354 152 356 240Q340 208 304 206Q270 204 240 180Q210 204 176 206Q140 208 124 240Z" fill={v("x")} />
          <path d="M240 148V182" stroke={v("body-1")} strokeWidth="4" strokeLinecap="round" />
          <path d="M116 140Q124 122 144 120M316 140Q324 122 344 120M168 184Q186 168 210 164" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="7" strokeLinecap="round" />
          <g fill={v("rim-2")}><circle cx="168" cy="186" r="11" /><circle cx="312" cy="186" r="11" /></g>
        </>),
        gloss: gloss(152, 262, -70, 4, 30, 0.5),
      };
    // Bichos de 02/12
    case "dino":
      return {
        top: 90,
        dy: 40,
        hatLayer: "mid",
        shapes: (
          <>
            <circle cx="240" cy="268" r="120" />
            <path d={SPIKES} />
          </>
        ),
        detail: (
          <>
            <path d={SPIKES} fill={v("x")} />
            <path d="M160 340Q240 392 320 340Q300 380 240 386Q180 380 160 340Z" fill={v("rim-2")} opacity="0.35" />
            <circle cx="228" cy="279" r="3.5" fill={v("eye")} />
            <circle cx="252" cy="279" r="3.5" fill={v("eye")} />
          </>
        ),
        mouth: (
          <>
            <path d="M212 285Q240 322 268 285Z" fill={v("eye")} />
            <path
              d="M216 285L221 297L226 286ZM230 286L234 293L238 286ZM242 286L246 293L250 286ZM254 286L259 297L264 285ZM234 309L240 300L246 309Z"
              fill="#fff"
            />
          </>
        ),
        gloss: gloss(176, 204, -42, 32, -20, 0.85),
      };
    case "tubarao":
      return {
        top: 58,
        dy: 40,
        hatLayer: "mid",
        shapes: (
          <>
            <circle cx="240" cy="268" r="120" />
            <path d={FIN} />
          </>
        ),
        detail: (
          <>
            <path d={FIN} fill={v("x")} opacity="0.85" />
            <path d="M126 292Q240 252 354 292Q336 380 240 388Q144 380 126 292Z" fill="#fff" opacity="0.7" />
            <path
              d="M334 236Q342 250 336 264M322 240Q330 254 324 268M146 236Q138 250 144 264"
              stroke={v("x")}
              strokeOpacity="0.45"
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
            />
          </>
        ),
        mouth: (
          <>
            <path d="M210 285Q240 326 270 285Z" fill={v("eye")} />
            <path
              d="M213 285L218 295L223 285ZM223 285L228 296L233 285ZM233 285L238 297L243 285ZM243 285L248 296L253 285ZM253 285L258 295L263 285ZM263 285L265.5 291L268 285ZM229 309L234 300L239 308ZM241 308L246 300L251 309Z"
              fill="#fff"
            />
          </>
        ),
        gloss: gloss(176, 200, -42, 32, -20, 0.85),
      };
    case "polvo":
      return {
        top: 112,
        dy: 40,
        hatLayer: "mid",
        shapes: (
          <>
            <ellipse cx="156" cy="352" rx="30" ry="46" />
            <ellipse cx="212" cy="364" rx="28" ry="42" />
            <ellipse cx="268" cy="364" rx="28" ry="42" />
            <ellipse cx="324" cy="352" rx="30" ry="46" />
            <circle cx="240" cy="252" r="118" />
          </>
        ),
        detail: (
          <>
            <g fill={v("x")} opacity="0.3">
              {[
                [150, 372, 6],
                [162, 386, 5],
                [208, 384, 6],
                [272, 384, 6],
                [318, 386, 5],
                [330, 372, 6],
              ].map(([x, y, r]) => (
                <circle key={x} cx={x} cy={y} r={r} />
              ))}
            </g>
            <circle cx="292" cy="170" r="10" fill={v("x")} opacity="0.18" />
            <circle cx="312" cy="196" r="6" fill={v("x")} opacity="0.18" />
          </>
        ),
        gloss: gloss(178, 186, -42, 32, -20, 0.85),
      };
    case "gorila":
      return {
        top: 140,
        dy: 40,
        shapes: (
          <>
            <circle cx="120" cy="262" r="24" />
            <circle cx="360" cy="262" r="24" />
            <circle cx="240" cy="268" r="120" />
          </>
        ),
        detail: (
          <>
            <circle cx="240" cy="268" r="108" fill={v("x")} opacity="0.9" />
            <circle cx="120" cy="262" r="12" fill={v("x")} opacity="0.6" />
            <circle cx="360" cy="262" r="12" fill={v("x")} opacity="0.6" />
            <g fill={v("body-1")}>
              <circle cx="204" cy="250" r="40" />
              <circle cx="276" cy="250" r="40" />
              <ellipse cx="240" cy="300" rx="62" ry="44" />
            </g>
            <ellipse cx="232" cy="278" rx="5" ry="4" fill={v("eye")} />
            <ellipse cx="248" cy="278" rx="5" ry="4" fill={v("eye")} />
          </>
        ),
        gloss: <ellipse cx="176" cy="186" rx="26" ry="9" transform="rotate(-36 176 186)" fill="#fff" opacity="0.4" />,
      };
  }
}
