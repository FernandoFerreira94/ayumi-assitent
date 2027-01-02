/** Lembra, neste aparelho, que a conta que entrou usa a casca do Duet: a primeira pintura já vem certa. */
export const DUET_COOKIE = "bubbly-duet";

/** Abrir o app no celular cai na conversa, uma vez por sessão. Link, aviso e atalho trazem outro endereço e não são trocados; sem internet, a agenda guardada é mais útil. */
const ENTRADA = "bubbly-duet-entrada";

/** Roda no <head>, antes da primeira pintura. Quem decide de verdade é o servidor (DuetSync confirma ou desfaz). */
export const duetGate = `try{if(/(?:^|; )${DUET_COOKIE}=1/.test(document.cookie)){document.documentElement.setAttribute("data-duet","");if(!sessionStorage.getItem("${ENTRADA}")){sessionStorage.setItem("${ENTRADA}","1");if(location.pathname==="/agenda"&&!location.search&&!location.hash&&innerWidth<768&&navigator.onLine)location.replace("/conversa")}}}catch(e){}`;
