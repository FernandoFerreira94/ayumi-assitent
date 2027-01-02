/** Lembra, neste aparelho, que a conta que entrou usa a casca do Duet: a primeira pintura já vem certa. */
export const DUET_COOKIE = "bubbly-duet";

/** Roda no <head>, antes da primeira pintura. Quem decide de verdade é o servidor (DuetSync confirma ou desfaz). */
export const duetGate = `try{if(/(?:^|; )${DUET_COOKIE}=1/.test(document.cookie))document.documentElement.setAttribute("data-duet","")}catch(e){}`;
