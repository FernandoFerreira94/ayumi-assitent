import { Mascot } from "@/components/brand/Mascot";
import { StepIcon } from "./ResultBubble";

/** Cada etapa só muda quando o servidor responde; nada fica verde antes. */
export type Step = "wait" | "run" | "done" | "fail" | "warn";

/**
 * Espera com a Bolha (agendar e volta do Mercado Pago): ela anota concentrada, com título, uma frase e as etapas.
 * Devolve as três peças soltas para o contêiner de quem chama centralizar. `visual` troca a Bolha pelo resultado
 * sem remontar o `role="status"`.
 */
export function MascotProgress({
  visual,
  title,
  text,
  steps,
  heading: Heading = "h2",
}: {
  visual?: React.ReactNode;
  title: string;
  text: string;
  steps: { label: string; state: Step }[];
  heading?: "h1" | "h2";
}) {
  return (
    <>
      {visual ?? (
        <Mascot mood="focused" size={210} className="overflow-visible">
          <NoteCard done={steps.filter((s) => s.state === "done").length} />
        </Mascot>
      )}

      <div role="status" aria-live="polite" className="grid gap-1">
        <Heading className="text-2xl font-bold">{title}</Heading>
        <p className="mx-auto min-h-5 max-w-[30ch] text-sm font-semibold text-muted">{text}</p>
      </div>

      <ul className="mt-1 grid w-full max-w-72 gap-2.5 text-left">
        {steps.map(({ label, state }) => (
          <li
            key={label}
            data-s={state}
            className="booking-step grid grid-cols-[24px_1fr] items-center gap-2.5 text-sm font-semibold"
          >
            <StepIcon />
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** A folhinha que a Bolha segura e marca: dois quadradinhos por etapa concluída, com o lápis correndo. */
function NoteCard({ done }: { done: number }) {
  return (
    <g transform="translate(240 352) rotate(-3.4)">
      <rect x="-84" y="-54" width="168" height="108" rx="16" fill="#fff" stroke="var(--line)" strokeWidth="3" />
      <path d="M-84 -28V-38A16 16 0 0 1 -68 -54H68A16 16 0 0 1 84 -38V-28Z" fill="var(--primary)" />
      <circle cx="-50" cy="-54" r="5" fill="#fff" />
      <circle cx="50" cy="-54" r="5" fill="#fff" />
      {Array.from({ length: 8 }, (_, n) => {
        const x = -68 + (n % 4) * 36;
        const y = -16 + Math.floor(n / 4) * 30;
        const on = n < done * 2;
        return (
          <g key={n}>
            <rect x={x} y={y} width="28" height="22" rx="6" fill={on ? "var(--soft)" : "var(--bg)"} />
            {on ? (
              <path
                d={`M${x + 8} ${y + 11}L${x + 12} ${y + 15}L${x + 20} ${y + 7}`}
                className="note-tick"
                fill="none"
                stroke="var(--primary-text)"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
          </g>
        );
      })}
      <g className="note-pencil">
        <g transform="rotate(-40)">
          <rect x="-6" y="-46" width="12" height="40" rx="3" fill="#E5547F" />
          <path d="M-6 -6H6L0 6Z" fill="#FFD9A8" />
        </g>
      </g>
      <g fill="var(--m-paw, #C9BBFF)">
        <ellipse cx="-86" cy="4" rx="22" ry="18" transform="rotate(17 -86 4)" />
        <ellipse cx="86" cy="4" rx="22" ry="18" transform="rotate(-17 86 4)" />
      </g>
    </g>
  );
}
