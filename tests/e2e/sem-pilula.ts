import type { BrowserContext } from "@playwright/test";

/**
 * A pílula "Últimas ações" repete o nome do cliente ("Marcou Ana") e flutua sobre a tela: nos outros specs ela
 * quebraria os localizadores por nome. Só `ultimas-acoes.spec.ts` a deixa ligada.
 */
export const semPilula = (context: BrowserContext) =>
  context.addInitScript(() => {
    try {
      sessionStorage.setItem("bubbly:ultimas-acoes:pilula", "off");
    } catch {} // about:blank não tem armazenamento
  });
