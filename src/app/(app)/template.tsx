import { PaginaMovel } from "@/features/duet/PaginaMovel";

/** Remonta a cada troca de tela: é o que dá ao React a página que entra e a que sai. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <PaginaMovel>{children}</PaginaMovel>;
}
