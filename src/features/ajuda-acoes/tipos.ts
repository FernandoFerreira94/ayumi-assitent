import type { IconName, Tint } from "@/components/ui/Icon";

/** O que uma ação faz, mostrado ao segurar o botão dela. */
export type Ajuda = {
  id: string;
  icone: IconName;
  cor: Tint;
  titulo: string;
  /** 1 a 3 frases: o que acontece, se o cliente é avisado, se dá para desfazer. */
  texto: string;
  /** Nomes de botão que usam esta explicação; `*` no fim = começa com. Sem eles, só vale por `data-ajuda`. */
  rotulos?: readonly string[];
};
