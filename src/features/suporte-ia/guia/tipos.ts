/** Endereço do app: o guia, os links permitidos e as mensagens de envio partem daqui. */
export const APP_URL = "https://app.bubbly.app.br";

/**
 * Uma ficha por função do app. O texto é conferido na tela (componente em src), não só em docs/modulos.
 * Regras do texto: pt-BR simples, nome de botão igual ao da tela, sem preço, sem nome de pessoa.
 */
export type Ficha = {
  /** kebab-case, único. */
  id: string;
  /** Até 60 caracteres. */
  titulo: string;
  /** Até 110 caracteres; é a linha do índice que o modelo lê. */
  resumo: string;
  quem: "todos" | "dono";
  plano: "todos" | "empresa" | "agenda-automatica";
  /** Rota do app, com ?aba ou #ancora quando a função mora numa aba ou seção. */
  link?: `/${string}`;
  /** Rotas cobertas por esta ficha (o teste liga cada tela do app a uma ficha). */
  telas: readonly string[];
  /** Ids do catálogo da busca interna cobertos por esta ficha. */
  busca: readonly string[];
  /** Até 7. */
  passos: readonly string[];
  /** Até 6. */
  duvidas?: readonly { p: string; r: string }[];
  naoFaz?: string;
  /** Caminho em docs/modulos, de onde o texto partiu. */
  fonte: string;
};

/** Endereço completo de uma ficha. */
export function fichaUrl(link: `/${string}`): string {
  return APP_URL + link;
}
