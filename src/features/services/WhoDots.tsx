import { Dot } from "@/features/team/Dot";
import type { ProLite } from "./by-professional";

/** Quem faz, em bolinhas com as iniciais; os nomes vão para o leitor de tela. */
export function WhoDots({ pros }: { pros: ProLite[] }) {
  return (
    <span className="inline-flex align-middle -space-x-1.5">
      {pros.map((p) => (
        <span key={p.id} className="inline-flex">
          <Dot name={p.name} color={p.color} size="sm" />
          <span className="sr-only">{p.name} </span>
        </span>
      ))}
    </span>
  );
}
