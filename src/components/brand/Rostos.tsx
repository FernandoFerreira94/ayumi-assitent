import type { MascotMood } from "./Mascot";
import type { MascotKind } from "./mascots";

/*
 * Rosto próprio de 6 mascotes; "wink" é o gesto de marca registrada de cada um.
 * null = usar o rosto comum de Mascot.tsx. Capivara e Papagaio nunca usam o comum: o focinho e o bico
 * ficam onde ele desenha a boca.
 */
const E = "var(--m-eye, #3B22B8)";
const st = { fill: "none", stroke: E, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const L = "#FF7F9C";

export function rosto(kind: MascotKind, m: MascotMood, id: string): React.ReactNode | null {
  if (["sono","dormindo","estrela","amor","riso","tonto","orgulho","relax","curioso"].includes(m)) return null; // só na receita
  const desenhado = m === "neutral" || m === "happy" || m === "wink" || m === "sad";
  if (!desenhado && kind !== "capivara" && kind !== "papagaio") return null;
  const pele = `url(#${id}b)`;
  const olho = (cx: number, cy: number, rx: number, ry: number, dx = 0) => (
    <>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={`url(#${id}e)`} />
      <ellipse cx={cx - rx * 0.3 + dx} cy={cy - ry * 0.42} rx={rx * 0.42} ry={ry * 0.36} fill="#fff" />
      <circle cx={cx + rx * 0.38 + dx} cy={cy + ry * 0.46} r={rx * 0.21} fill="#fff" opacity="0.9" />
    </>
  );
  // Pálpebra: cobre o olho até y e risca a dobra
  const palp = (cx: number, y: number, w: number, topo: number, cor: string, tilt = 0) => (
    <>
      <path d={`M${cx - w} ${y - tilt}L${cx + w} ${y + tilt}V${topo}H${cx - w}Z`} fill={cor} />
      <path d={`M${cx - w} ${y - tilt}L${cx + w} ${y + tilt}`} {...st} strokeWidth="7" />
    </>
  );
  const pisca = (n: React.ReactNode) => <g className="mascot-blink">{n}</g>;
  const p = (d: string, w = 6, extra = {}) => <path d={d} {...st} strokeWidth={w} {...extra} />;
  const rindo = (d: string, lx: number, ly: number, rx = 13) => (
    <>
      <clipPath id={`${id}k`}><path d={d} /></clipPath>
      <path d={d} fill={E} />
      <ellipse cx={lx} cy={ly} rx={rx} ry="10" fill={L} clipPath={`url(#${id}k)`} />
    </>
  );
  const lagrima = <path d="M300 268C314 286 314 302 300 302C286 302 286 286 300 268Z" fill="#4C9BFF" />;

  switch (kind) {
    case "bolha":
      if (m === "happy") return <>{p("M184 258A19 19 0 0 1 220 258M260 258A19 19 0 0 1 296 258", 10)}{rindo("M216 284Q240 292 264 284Q262 318 240 318Q218 318 216 284Z", 240, 314)}</>;
      if (m === "wink") return <>{pisca(<>{olho(202, 252, 19, 27)}{olho(278, 252, 19, 27)}</>)}{p("M182 212Q198 202 212 208M298 212Q282 202 268 208", 5)}{p("M224 288Q240 304 256 288", 6)}
        <g className="mascot-g-coracao"><path d="M346 168C330 150 352 132 362 150C372 132 394 150 378 168L362 184Z" fill="#FF6F9A" /><path d="M118 196C108 185 122 174 128 185C134 174 148 185 138 196L128 206Z" fill="#FFA3BE" /></g></>;
      if (m === "sad") return <>{olho(202, 256, 18, 24)}{olho(278, 256, 18, 24)}{p("M180 226L212 212M300 226L268 212", 7)}{p("M228 302Q240 290 252 302", 7)}{lagrima}</>;
      return <>{pisca(<>{olho(202, 252, 19, 27)}{olho(278, 252, 19, 27)}</>)}{p("M182 214Q198 204 212 210M298 214Q282 204 268 210", 5)}{p("M222 288Q240 306 258 288", 6)}</>;
    case "gorila": {
      const cor = "var(--m-body-1)";
      const nar = <g fill={E}><ellipse cx="230" cy="280" rx="7" ry="5" /><ellipse cx="250" cy="280" rx="7" ry="5" /></g>;
      if (m === "happy") return <>{p("M184 252A18 18 0 0 1 218 252M262 252A18 18 0 0 1 296 252", 10)}{p("M172 216Q196 200 222 214M308 216Q284 200 258 214", 13)}{nar}
        <path d="M200 296H280Q276 334 240 334Q204 334 200 296Z" fill={E} /><path d="M206 299H274L271 311H209Z" fill="#fff" /></>;
      if (m === "wink") return <>{olho(204, 250, 14, 17)}{olho(276, 250, 14, 17)}{palp(204, 244, 19, 224, cor, 4)}{palp(276, 244, 19, 224, cor, -4)}{p("M170 214L224 226M310 214L256 226", 14)}{nar}
        <path d="M206 298H274Q270 322 240 322Q210 322 206 298Z" fill={E} /><path d="M211 301H269L266 312H214Z" fill="#fff" />
        {[-1, 1].map((s) => <g key={s} className={s < 0 ? "mascot-g-punho" : "mascot-g-punho mascot-g-atraso"}><g transform={`translate(${240 + s * 78} 358)`}><rect x="-32" y="-26" width="64" height="52" rx="24" fill="var(--m-x)" stroke="var(--m-rim-3)" strokeWidth="5" /><path d="M-14 -20V0M0 -22V2M14 -20V0" stroke="var(--m-rim-4)" strokeWidth="5" strokeLinecap="round" /></g></g>)}</>;
      if (m === "sad") return <>{olho(204, 252, 14, 18)}{olho(276, 252, 14, 18)}{p("M172 226L220 212M308 226L260 212", 13)}{nar}{p("M220 318Q240 302 260 318", 8)}</>;
      return <>{pisca(<>{olho(204, 252, 14, 18)}{olho(276, 252, 14, 18)}</>)}{palp(204, 243, 19, 224, cor)}{palp(276, 243, 19, 224, cor)}{p("M174 218L222 222M306 218L258 222", 13)}{nar}{p("M212 306Q242 324 272 300", 8)}</>;
    }
    case "mia": {
      const cil = "M176 244L164 236M304 244L316 236";
      const boca = "M224 290Q232 300 240 290Q248 300 256 290";
      if (m === "happy") return <>{p("M184 256Q202 236 220 256M260 256Q278 236 296 256", 9)}{p(cil.replace(/24[46]/g, "252").replace(/236/g, "244"), 6)}{rindo("M222 290Q240 300 258 290Q256 316 240 316Q224 316 222 290Z", 240, 313, 9)}</>;
      if (m === "wink") return <>{olho(202, 254, 18, 23, 8)}{olho(278, 254, 18, 23, 8)}{palp(202, 252, 23, 226, pele)}{palp(278, 252, 23, 226, pele)}{p("M176 252L164 246M304 252L316 246", 6)}{p("M186 218L218 222M262 210Q280 198 296 208", 6)}{p("M230 294Q244 298 256 288", 6)}</>;
      if (m === "sad") return <>{olho(202, 256, 18, 22)}{olho(278, 256, 18, 22)}{p("M182 224L212 214M298 224L268 214", 6)}{p("M226 300Q240 288 254 300", 6)}</>;
      return <>{pisca(<>{olho(202, 254, 18, 23)}{olho(278, 254, 18, 23)}</>)}{palp(202, 245, 23, 226, pele, 1)}{palp(278, 245, 23, 226, pele, -1)}{p(cil, 6)}{p("M264 214Q282 202 298 212", 6)}{p(boca, 6)}</>;
    }
    case "topete": {
      if (m === "happy") return <>{p("M186 256A18 18 0 0 1 218 256M262 256A18 18 0 0 1 294 256", 10)}{p("M180 222Q200 210 220 218M300 222Q280 210 260 218", 9)}
        <path d="M208 284H272Q270 320 240 320Q210 320 208 284Z" fill={E} /><path d="M213 287H267L264 299H216Z" fill="#fff" /></>;
      if (m === "wink") return <>{olho(202, 254, 16, 23)}{p("M262 258A18 18 0 0 1 294 258", 10)}{p("M180 212Q200 198 222 212M300 230Q280 224 260 230", 9)}{p("M218 292Q246 312 268 284", 8)}
        <g className="mascot-g-brilho"><path d="M348 92Q352 112 372 116Q352 120 348 140Q344 120 324 116Q344 112 348 92Z" fill="#FFD75E" /></g></>;
      if (m === "sad") return <>{olho(202, 256, 16, 22)}{olho(278, 256, 16, 22)}{p("M180 228L214 216M300 228L266 216", 9)}{p("M226 304Q240 290 254 304", 7)}</>;
      return <>{pisca(<>{olho(202, 256, 16, 22)}{olho(278, 256, 16, 22)}</>)}{p("M180 226Q200 220 220 226M260 218Q282 204 302 218", 9)}{p("M222 296Q246 308 262 288", 7)}</>;
    }
    case "capivara": {
      const boca = p("M240 300V316M218 322Q240 334 262 322", 6);
      if (m === "happy") return <>{p("M160 232Q176 248 192 232M288 232Q304 248 320 232", 9)}{p("M240 300V312", 6)}{p("M208 314Q240 346 272 314", 7)}</>;
      if (m === "wink") return <>{p("M160 234H192M288 234H320", 9)}{boca}
        <g className="mascot-g-agua"><path d="M62 342Q92 326 122 342T182 342T242 342T302 342T362 342T418 342Q412 398 240 398Q68 398 62 342Z" fill="#7CC7F2" opacity="0.82" /><path d="M62 342Q92 326 122 342T182 342T242 342T302 342T362 342T418 342" fill="none" stroke="#fff" strokeWidth="6" opacity="0.8" /></g>
        <g stroke="#fff" strokeWidth="6" strokeLinecap="round" fill="none" opacity="0.9" className="mascot-g-vapor"><path d="M104 226Q94 212 104 198T104 170" stroke="#A9D9F3" /><path d="M378 226Q368 212 378 198T378 170" stroke="#A9D9F3" /></g></>;
      if (m === "worried") return rosto(kind, "sad", id);
      if (m === "alert") return <>{olho(176, 234, 16, 18)}{olho(304, 234, 16, 18)}{p("M156 200L190 196M324 200L290 196", 7)}{p("M240 300V310", 6)}<ellipse cx="240" cy="328" rx="12" ry="14" fill={E} /></>;
      if (m === "thinking") return <>{olho(180, 230, 13, 14, 4)}{olho(308, 230, 13, 14, 4)}{palp(176, 218, 18, 208, pele)}{palp(304, 218, 18, 208, pele)}{boca}</>;
      if (m === "focused") return <>{olho(176, 238, 13, 14)}{olho(304, 238, 13, 14)}{palp(176, 234, 18, 214, pele)}{palp(304, 234, 18, 214, pele)}{p("M240 300V318M222 320H258", 6)}</>;
      if (m === "shy") return <>{p("M160 234H192M288 234H320", 9)}{boca}</>;
      if (m === "peek") return <>{p("M160 234H192", 9)}{olho(304, 234, 13, 14)}{boca}</>;
      if (m === "sad") return <>{olho(176, 234, 12, 14)}{olho(304, 234, 12, 14)}{p("M156 214L188 204M324 214L292 204", 7)}{p("M240 300V314M220 332Q240 318 260 332", 6)}</>;
      return <>{pisca(<>{olho(176, 234, 13, 14)}{olho(304, 234, 13, 14)}</>)}{palp(176, 230, 18, 214, pele)}{palp(304, 230, 18, 214, pele)}{boca}</>;
    }
    case "papagaio": {
      const cima = <><path d="M204 266Q240 236 276 266Q282 300 240 330Q198 300 204 266Z" fill="#FFB62E" stroke="#D9820A" strokeWidth="5" strokeLinejoin="round" /><ellipse cx="226" cy="266" rx="10" ry="5" transform="rotate(-24 226 266)" fill="#fff" opacity="0.7" /></>;
      const aberto = <><g className="mascot-g-bico"><path d="M212 306Q240 294 268 306Q266 346 240 350Q214 346 212 306Z" fill={E} /><path d="M218 330Q240 322 262 330Q258 352 240 354Q222 352 218 330Z" fill="#E8930F" /><ellipse cx="240" cy="326" rx="12" ry="7" fill={L} /></g>
        <path d="M204 262Q240 232 276 262Q282 292 240 314Q198 292 204 262Z" fill="#FFB62E" stroke="#D9820A" strokeWidth="5" strokeLinejoin="round" /></>;
      if (m === "happy") return <>{p("M172 254A18 18 0 0 1 206 254M274 254A18 18 0 0 1 308 254", 10)}{aberto}</>;
      if (m === "wink") return <>{olho(196, 248, 18, 22, 4)}{olho(284, 248, 18, 22, 4)}{p("M166 208Q184 194 204 202M314 200Q296 186 276 198", 8)}{aberto}
        <g className="mascot-g-som" fill="none" stroke="#FF6B4A" strokeWidth="8" strokeLinecap="round"><path d="M364 244Q376 262 364 280" /><path d="M384 230Q404 262 384 294" /></g>
        <path d="M92 378Q84 312 140 292Q188 282 206 304Q206 322 186 324Q198 338 172 346Q180 362 150 364Q128 380 92 378Z" fill="var(--m-x)" stroke="var(--m-rim-3)" strokeWidth="5" strokeLinejoin="round" className="mascot-g-asa" /></>;
      if (m === "worried") return rosto(kind, "sad", id);
      if (m === "alert") return <>{olho(194, 250, 23, 26)}{olho(286, 250, 23, 26)}{p("M168 198Q186 182 208 192M312 198Q294 182 272 192", 8)}{aberto}</>;
      if (m === "thinking") return <>{olho(200, 244, 18, 21, 4)}{olho(290, 244, 18, 21, 4)}{p("M168 210Q186 196 206 206M314 200Q296 186 276 198", 7)}{cima}</>;
      if (m === "focused") return <>{olho(194, 258, 18, 21)}{olho(286, 258, 18, 21)}{p("M168 218H206M312 218H274", 7)}{cima}</>;
      if (m === "shy") return <>{p("M174 252H214M266 252H306", 10)}{cima}</>;
      if (m === "peek") return <>{p("M174 252H214", 10)}{olho(286, 250, 18, 21)}{cima}</>;
      if (m === "sad") return <>{olho(194, 254, 16, 20)}{olho(286, 254, 16, 20)}{p("M168 220L200 208M312 220L280 208", 8)}{cima}</>;
      return <>{pisca(<>{olho(194, 250, 18, 21)}{olho(286, 250, 18, 21)}</>)}{p("M168 210Q186 196 206 206M312 210Q294 196 274 206", 7)}{cima}{p("M226 318Q240 326 254 318", 5, { stroke: "#D9820A" })}</>;
    }
  }
  return null;
}
