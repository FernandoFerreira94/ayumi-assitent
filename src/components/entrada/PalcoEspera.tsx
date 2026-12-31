import { Mascot } from "@/components/brand/Mascot";
import { LoadingRegion } from "@/components/ui/Skeleton";
import { PALCO_ID, PassagemEntrada } from "./PassagemEntrada";
import "./palco.css";

/**
 * O palco enquanto a página não chega: o mesmo fundo, a folha vazia e o mascote já no lugar da primeira cena, para a
 * passagem entre o login e o primeiro acesso não mostrar uma tela clara no meio.
 * `mascote={false}` no login: só o servidor sabe se o aparelho é de barbearia, e trocar de mascote piscaria.
 */
export function PalcoEspera({ rotulo, mascote = true }: { rotulo: string; mascote?: boolean }) {
  return (
    <LoadingRegion label={rotulo}>
      <PassagemEntrada />
      <div id={PALCO_ID} className="pal" data-pose={mascote ? "espia" : "cena"}>
        <div className="pal-fundo" data-glass-skip="" />
        {mascote ? (
          <>
            <div className="pal-boneco">
              <div className="pal-mascote">
                <span className="pal-respira">
                  <Mascot size={236} />
                </span>
              </div>
            </div>
            <div className="pal-folha pal-folha-espera" />
          </>
        ) : null}
      </div>
    </LoadingRegion>
  );
}
