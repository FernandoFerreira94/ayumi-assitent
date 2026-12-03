import { Mascot } from "@/components/brand/Mascot";
import { FEEDBACK_MOOD } from "@/components/brand/moods";

const RIM = ["#6D4AFF", "#B9A6FF", "#FF8FB1", "#E5547F", "#8E73FF"].map((c, i) => `var(--m-rim-${i}, ${c})`);

/**
 * Resultado com o mascote (agendar e pagamento do sinal). ok: o anel fecha, ele pula com brilhos e o ok verde
 * aparece · warn: anel e selo âmbar de aviso · review: flutua pensando com o relógio âmbar (em análise) ·
 * rejected: triste, treme e o X vermelho · error: só se preocupa (sem selo).
 */
export function ResultBubble({
  kind,
  still = false,
}: {
  kind: "ok" | "warn" | "review" | "rejected" | "error";
  /** Já no estado final, sem animar (ex.: abriu de novo um link já pago) */
  still?: boolean;
}) {
  const ring = kind === "ok" || kind === "warn";
  const mood =
    kind === "review"
      ? FEEDBACK_MOOD.loading
      : FEEDBACK_MOOD[kind === "error" || kind === "rejected" ? "error" : kind === "ok" ? "success" : "info"];
  return (
    <div className={`relative grid size-50 place-items-center ${still ? "result-still" : ""}`}>
      {ring ? (
        <svg viewBox="0 0 200 200" className="booking-ring absolute inset-0" aria-hidden="true">
          <defs>
            <linearGradient id="booking-ring" x1="0" y1="0" x2="1" y2="1">
              {RIM.map((c, i) => (
                <stop key={c} offset={i / (RIM.length - 1)} stopColor={c} />
              ))}
            </linearGradient>
          </defs>
          <circle
            cx="100"
            cy="100"
            r="95"
            pathLength="1"
            fill="none"
            stroke="url(#booking-ring)"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
      ) : null}
      {kind === "ok"
        ? Array.from({ length: 10 }, (_, i) => (
            <span
              key={i}
              className="booking-spark"
              style={{ "--a": `${i * 36 + 8}deg`, background: RIM[i % RIM.length] } as React.CSSProperties}
              aria-hidden="true"
            />
          ))
        : null}
      <span
        className={
          kind === "ok"
            ? "bolha-pula"
            : kind === "error" || kind === "rejected"
              ? "bolha-treme"
              : kind === "review"
                ? "mascot-float"
                : ""
        }
      >
        <Mascot mood={mood} size={126} />
      </span>
      {kind !== "error" ? (
        <svg
          viewBox="0 0 40 40"
          className="booking-badge absolute left-[138px] top-[134px] size-10"
          data-kind={kind}
          aria-hidden="true"
        >
          <circle cx="20" cy="20" r="20" />
          {kind === "ok" ? (
            <path d="M11 20.5l5.5 5.5 12-12" />
          ) : kind === "rejected" ? (
            <path d="M13.5 13.5l13 13M26.5 13.5l-13 13" />
          ) : kind === "review" ? (
            <path d="M20 11v10l6 4" />
          ) : (
            <path d="M20 11v11M20 29v.5" />
          )}
        </svg>
      ) : null}
    </div>
  );
}

/** Ícone de etapa (círculo que gira, vira ok verde, X ou !), pintado pelo data-s da linha. */
export function StepIcon() {
  return (
    <span className="step-ic" aria-hidden="true">
      <svg viewBox="0 0 12 12" className="ck">
        <path
          d="M2.5 6.2l2.3 2.3 4.7-4.9"
          fill="none"
          stroke="#fff"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <svg viewBox="0 0 12 12" className="x">
        <path d="M3 3l6 6M9 3l-6 6" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <svg viewBox="0 0 12 12" className="ex">
        <path d="M6 2.5v4.2" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        <circle cx="6" cy="9.3" r="1.1" fill="#fff" />
      </svg>
    </span>
  );
}
