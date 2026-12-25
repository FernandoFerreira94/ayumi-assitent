/** Setas andam entre os botões de um grupo; `colunas` é quanto as setas para cima e para baixo pulam. */
export const setasNosBotoes = (colunas: number) => (e: React.KeyboardEvent<HTMLElement>) => {
  const passo = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: colunas, ArrowUp: -colunas }[e.key];
  if (!passo) return;
  e.preventDefault();
  const botoes = Array.from(e.currentTarget.querySelectorAll("button"));
  botoes[botoes.indexOf(document.activeElement as HTMLButtonElement) + passo]?.focus();
};
