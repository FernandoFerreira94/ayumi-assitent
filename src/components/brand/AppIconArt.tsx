import { Mascot } from "./Mascot";
import { mascotBody } from "./MascotBodies";

/*
 * Arte dos ícones do app (PWA, iPhone, Android, lojas): fundo branco e o mascote no enquadramento
 * "Espiando" (grande, inclinado e cortado pela borda). Só é usada pelos scripts de ícone (`pnpm icons`).
 * Grade de 480; enquadramentos da prancha aprovada (B2 e T3).
 */
const FRAMES = {
  bolha: "translate(270 318) rotate(-16) scale(1.55) translate(-240 -262)",
  topete: "translate(262 300) rotate(-14) scale(1.7) translate(-240 -240)",
} as const;

export type AppIconKind = keyof typeof FRAMES;

/**
 * SVG quadrado de `size` px. `safe` (maskable do Android e frente do ícone adaptativo) encolhe o enquadramento
 * para 80% em volta do centro: o sistema recorta em círculo e os olhos precisam ficar dentro.
 */
export function AppIconArt({
  kind,
  size,
  safe = false,
  background = "#fff",
}: {
  kind: AppIconKind;
  size: number;
  safe?: boolean;
  /** Cor do fundo; `null` deixa transparente (frente do ícone adaptativo do Android). */
  background?: string | null;
}) {
  // O <svg> do mascote usa viewBox "70 <topo> 340 ...": posto em (70, topo), as coordenadas do desenho valem na grade
  const top = kind === "bolha" ? 95 : mascotBody(kind, "icon").top;
  return (
    <svg viewBox="0 0 480 480" width={size} height={size} xmlns="http://www.w3.org/2000/svg">
      {background ? <rect width="480" height="480" fill={background} /> : null}
      <g transform={safe ? "translate(240 240) scale(0.8) translate(-240 -240)" : undefined}>
        <g transform={FRAMES[kind]}>
          <g transform={`translate(70 ${top})`}>
            <Mascot kind={kind} size={340} season={null} />
          </g>
        </g>
      </g>
    </svg>
  );
}
